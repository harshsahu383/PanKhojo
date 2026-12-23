import { randomBytes } from "node:crypto";
import { z } from "zod";
import pool from "../config/db.js";
import { digest } from "../utils/session.js";
import { note } from "../utils/validation.js";
import { preview } from "../config/records.js";
import { refreshLeads, withLock } from "./records.service.js";
import { sendTransactionalEmail } from "./email.service.js";
import { checkoutUnpaid } from "../controllers/cashfree.controller.js";

const website = () => (process.env.FRONTEND_URL || "https://pankhojo.in").replace(/\/+$/, "");
export const contactSchema = z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(255).toLowerCase(),
    phone: z.string().regex(/^[6-9]\d{9}$/),
    reminder: z.literal(true)
}).strict();

export async function registerReminder(contact) {
    // TiDB rejected the bound TIMESTAMPADD result for this DATETIME(3) column.
    // Keep the original deadline and delivery state on repeated opt-ins.
    await pool.execute(`INSERT INTO checkout_reminders (email, full_name, phone, consented_at, due_at)
        VALUES (?, ?, ?, UTC_TIMESTAMP(3), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR))
        ON DUPLICATE KEY UPDATE email=VALUES(email)`,
        [contact.email, contact.fullName, contact.phone]);
    refreshLeads();
}

async function ordersSinceConsent(email) {
    const [orders] = await pool.execute(`SELECT p.payment_reference, p.status, p.gateway, p.gateway_order_id,
        p.gateway_payment_status, p.request_id FROM checkout_reminders r
        JOIN customer_leads l ON l.email=r.email COLLATE utf8mb4_unicode_ci
        JOIN payment_orders p ON p.payment_reference=l.payment_reference
        WHERE r.email=? AND (p.created_at>=DATE_SUB(r.consented_at, INTERVAL 5 MINUTE)
            OR p.verified_at>=r.consented_at)`, [email]);
    return orders;
}

const paidOrPending = order => Boolean(order.request_id) ||
    ["paid","verified","submitted"].includes(order.status) ||
    ["SUCCESS","PENDING","INCOMPLETE"].includes(order.gateway_payment_status);

async function processReminder({ email, consented_at }) {
    const orders = await ordersSinceConsent(email);
    let suppress = orders.some(paidOrPending);
    if (!preview && !suppress) {
        for (const order of orders.filter(item => item.gateway === "cashfree")) {
            if (!await checkoutUnpaid(order.gateway_order_id)) { suppress = true; break; }
        }
    }
    const latest = await ordersSinceConsent(email);
    if (latest.some(paidOrPending)) suppress = true;
    if (!suppress && latest.length !== orders.length) return;
    const [claim] = await pool.execute(`UPDATE checkout_reminders SET state=?
        WHERE email=? AND state='waiting' AND due_at<=UTC_TIMESTAMP(3)`, [suppress ? "suppressed" : "sending", email]);
    if (!claim.affectedRows || suppress) return;
    const resume = website() + "/?start=1";
    const track = website() + "/?payment=1";
    const message = "You asked us to remind you about your unfinished PANKhojo request. If you still need help, return to the secure form. If money was debited, check your payment first and do not pay again.";
    const delivery = await sendTransactionalEmail({
        to: email, subject: "A reminder about your PANKhojo request",
        text: message + "\nContinue your request " + resume + "\nCheck payment " + track,
        html: `<p>${message}</p><p><a href="${resume}">Continue your request</a></p><p><a href="${track}">Check payment</a></p>`,
        idempotencyKey: "reminder-" + digest(email + String(consented_at)).toString("hex")
    });
    // Ambiguous network failures stay claimed, so a restart cannot duplicate an email.
    if (delivery.sent) await pool.execute("UPDATE checkout_reminders SET state='sent',sent_at=UTC_TIMESTAMP(3) WHERE email=?", [email]);
    else if (delivery.reason === "not_configured") {
        await pool.execute("UPDATE checkout_reminders SET state='waiting',due_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 1 HOUR) WHERE email=?", [email]);
    }
}

export async function runReminders() {
    return withLock("reminders", async db => {
        const [due] = await db.query(`SELECT email, consented_at FROM checkout_reminders
            WHERE state='waiting' AND due_at<=UTC_TIMESTAMP(3) ORDER BY due_at LIMIT 20`);
        for (const row of due) {
            try { await processReminder(row); }
            catch {
                console.error("Payment reminder held. Check gateway and mail delivery.");
                await db.execute("UPDATE checkout_reminders SET due_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 1 HOUR) WHERE email=? AND state='waiting'", [row.email]);
            }
        }
    });
}

export async function feedbackInvite(id) {
    const token = randomBytes(32).toString("base64url");
    await pool.execute(`INSERT INTO customer_feedback (request_id,token_hash,expires_at)
        VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 30 DAY))
        ON DUPLICATE KEY UPDATE token_hash=VALUES(token_hash), expires_at=VALUES(expires_at)`,
        [id, digest(token)]);
    return website() + "/feedback#" + token;
}

const publicText = value => !/(?:@|https?:|www\.|(?:\d[ .()+-]*){8}|\bPK[C]?-[A-Z0-9])/i.test(value);
export const feedbackSchema = z.object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    name: z.string().trim().min(1).max(60).regex(/^[\p{L}\p{M} .’'-]+$/u),
    message: note.refine(value => value.length >= 5 && publicText(value)),
    consent: z.boolean()
}).strict();

export async function saveFeedback({ token, name, message, consent }) {
    const [result] = await pool.execute(`UPDATE customer_feedback f JOIN service_requests sr ON sr.id=f.request_id
        SET f.display_name=?, f.feedback=?, f.consent=?, f.token_hash=NULL, f.submitted_at=UTC_TIMESTAMP(3)
        WHERE f.token_hash=? AND f.submitted_at IS NULL AND f.expires_at>UTC_TIMESTAMP(3)
          AND sr.status='completed' AND sr.pan_delivery_sent_at IS NOT NULL`, [name,message,consent,digest(token)]);
    return result.affectedRows === 1;
}
