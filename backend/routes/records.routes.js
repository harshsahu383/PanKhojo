import { Router } from "express";
import rateLimit from "express-rate-limit";
import pool from "../config/db.js";
import { preview, archiveEnabled, password, validPassword } from "../config/records.js";
import { authenticateAdmin } from "../middleware/auth.middleware.js";
import { syncWorkbook, snapshotWorkbook, reportCounts } from "../services/records.service.js";
import { contactSchema, registerReminder, feedbackSchema, saveFeedback, runReminders } from "../services/followup.service.js";
import { mailPreview } from "../services/email.service.js";
import { CHECKOUT_COOKIE, sessionHash } from "../utils/session.js";
import { getCashfreePublicStatus, finalizeCashfreePayment } from "../models/payment.model.js";

const router = Router();
const limited = limit => rateLimit({
    windowMs: 15 * 60 * 1000, limit, standardHeaders: "draft-8", legacyHeaders: false,
    message: { success: false, message: "Please wait before trying again." }
});

router.post("/reminder", limited(8), async (req, res) => {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Check your contact details and reminder choice." });
    try {
        await registerReminder(parsed.data);
        res.json({ success: true });
    } catch (error) {
        // Keep customer fields, SQL and driver messages out of application logs.
        const code = /^ER_[A-Z0-9_]+$/.test(error.code) ? error.code : "unavailable";
        console.error("Payment reminder registration failed.", code);
        res.status(503).json({ success: false, message: "Reminder unavailable. You can still continue to payment." });
    }
});

router.get("/reviews", async (_req, res) => {
    const [reviews] = await pool.query(`SELECT display_name AS name, feedback AS message FROM customer_feedback
        WHERE consent=1 AND submitted_at IS NOT NULL AND published_at IS NOT NULL ORDER BY published_at DESC, id DESC LIMIT 12`);
    res.json({ success: true, reviews });
});

router.post("/feedback", limited(12), async (req, res) => {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: "Check your name and feedback. Remove links, contact details and identity numbers." });
    if (!await saveFeedback(parsed.data)) return res.status(410).json({ success: false, message: "This invitation has expired or was already used." });
    res.json({ success: true });
});

// Only the isolated local preview can simulate a successful payment.
if (preview) router.post("/preview/pay", async (req, res) => {
    const hash = sessionHash(req, CHECKOUT_COOKIE);
    const ref = req.body?.reference;
    if (!hash || typeof ref !== "string") return res.sendStatus(400);
    const order = await getCashfreePublicStatus(ref, null, hash);
    if (!order || order.status !== "created") return res.sendStatus(409);
    await finalizeCashfreePayment({
        paymentReference: ref, paymentId: "local-" + ref, paymentStatus: "SUCCESS",
        paidAmount: order.amount / 100, paidCurrency: "INR", eventId: "local-" + ref
    });
    res.json({ success: true });
});

router.use("/admin", authenticateAdmin);

router.get("/admin", async (_req, res) => {
    const [feedback] = await pool.query(`SELECT id, display_name AS name, feedback AS message, consent, submitted_at, published_at
        FROM customer_feedback WHERE submitted_at IS NOT NULL ORDER BY submitted_at DESC, id DESC LIMIT 100`);
    res.json({ success: true, counts: await reportCounts(), feedback, preview, archiveEnabled, passwordRequired: !password, ...(preview && { mail: mailPreview }) });
});

router.post("/admin/download/:type", limited(12), async (req, res) => {
    const type = req.params.type;
    if (!["leads", "completed"].includes(type)) return res.sendStatus(404);
    try {
        if (!archiveEnabled && !password && !validPassword(req.body?.password)) {
            return res.status(400).json({ success: false, message: "Enter an Excel password of 9 to 128 characters." });
        }
        const file = archiveEnabled ? await syncWorkbook(type, req.admin.id)
            : await snapshotWorkbook(type, req.admin.id, req.body?.password);
        res.attachment("PANKhojo-" + type + ".xlsx").send(file);
    } catch {
        res.status(503).json({ success: false, message: "Workbook unavailable. Check the archive and password before retrying." });
    }
});

router.patch("/admin/feedback/:id", async (req, res) => {
    if (!/^[1-9]\d*$/.test(req.params.id) || typeof req.body?.publish !== "boolean") return res.sendStatus(400);
    const [result] = await pool.execute(`UPDATE customer_feedback SET published_at=IF(?, UTC_TIMESTAMP(3), NULL), reviewed_by=?
        WHERE id=? AND submitted_at IS NOT NULL AND consent=1`, [req.body.publish, req.admin.id, req.params.id]);
    if (!result.affectedRows) return res.status(409).json({ success: false, message: "Publication permission required." });
    res.json({ success: true });
});

if (preview) router.post("/admin/preview/reminders", async (_req, res) => {
    await pool.query("UPDATE checkout_reminders SET due_at=UTC_TIMESTAMP(3) WHERE state='waiting'");
    await runReminders();
    res.json({ success: true });
});
export default router;
