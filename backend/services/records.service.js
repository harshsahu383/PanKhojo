import { Worker } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pool from "../config/db.js";
import { archiveEnabled, directory, password, recordsReady, validPassword } from "../config/records.js";
import { decryptAadhaar } from "../utils/aadhaar.crypto.js";

function writeWorkbook(type, rows, known = [], snapshotPassword) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL("./workbook.worker.js", import.meta.url), {
            workerData: { directory, password: snapshotPassword || password, snapshot: !!snapshotPassword, type, rows, known }, execArgv: []
        });
        const fail = () => reject(new Error("Private workbook unavailable or inconsistent."));
        worker.once("error", fail);
        worker.once("message", result => result.failed ? fail() : resolve(result.file ?? result.count));
        worker.once("exit", code => { if (code !== 0) fail(); });
    });
}

// Only one operation of each kind should wait on a database lock per process.
// Delivery and reminders also use the pool inside the lock. Leave connections
// free for that work even when several admins act at once.
const queues = new Map();
export function withLock(name, callback) {
    const queue = name.startsWith("delivery-") ? "delivery" : name;
    const previous = queues.get(queue) || Promise.resolve();
    const current = previous.then(() => withDatabaseLock(name, callback));
    queues.set(queue, current.catch(() => {}));
    return current;
}

async function withDatabaseLock(name, callback) {
    const db = await pool.getConnection();
    const lock = "pk:" + process.env.DB_NAME + ":" + name;
    let acquired = false;
    try {
        const [[row]] = await db.execute("SELECT GET_LOCK(?, 20) AS acquired", [lock]);
        acquired = row.acquired === 1;
        if (!acquired) throw new Error("Operation in progress");
        return await callback(db);
    } finally {
        if (acquired) {
            try { await db.execute("SELECT RELEASE_LOCK(?)", [lock]); }
            catch { db.destroy(); }
        }
        db.release();
    }
}

// One lead per email and mobile combination, taking the latest supplied name.
// Include consented review-page contacts who never made it to order creation.
const leadsQuery = `SELECT full_name, phone, email FROM (
  SELECT contacts.*, ROW_NUMBER() OVER (PARTITION BY LOWER(email), phone ORDER BY seen DESC, full_name) AS position_in_group
  FROM (
    SELECT cl.full_name COLLATE utf8mb4_unicode_ci AS full_name, cl.phone COLLATE utf8mb4_unicode_ci AS phone,
      cl.email COLLATE utf8mb4_unicode_ci AS email, cl.created_at AS seen
    FROM customer_leads cl JOIN payment_orders po ON po.payment_reference=cl.payment_reference
    UNION ALL
    SELECT full_name COLLATE utf8mb4_unicode_ci, phone COLLATE utf8mb4_unicode_ci,
      email COLLATE utf8mb4_unicode_ci, consented_at FROM checkout_reminders
  ) contacts
) ranked WHERE position_in_group=1 ORDER BY seen DESC, email, phone`;

function completedRows(pending, allowMissing = false) {
    return pending.map(record => {
        const aadhaar = record.aadhaar_encrypted ? decryptAadhaar(record.aadhaar_encrypted) : "";
        const pan = record.pan_encrypted ? decryptAadhaar(record.pan_encrypted) : "";
        if ((!allowMissing || aadhaar) && !/^\d{12}$/.test(aadhaar)) throw new Error("Missing Aadhaar");
        if ((!allowMissing || pan) && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) throw new Error("Missing PAN");
        return [record.request_number, record.full_name, record.phone, record.email, pan || "Unavailable", aadhaar || "Unavailable"];
    });
}

// With no durable archive, generate a verified, encrypted download in memory.
// Never delete database records or create a partial copy of an existing archive.
export function snapshotWorkbook(type, adminId, suppliedPassword) {
    const secret = password || suppliedPassword;
    if (archiveEnabled || !recordsReady || !validPassword(secret) || !["completed", "leads"].includes(type)) {
        throw new Error("Snapshot unavailable");
    }
    return withLock("workbook-" + type, async db => {
        let values;
        if (type === "completed") {
            const [known] = await db.query("SELECT 1 FROM completed_exports LIMIT 1");
            if (known.length) throw new Error("Reconnect the archive first");
            const [requests] = await db.query(`SELECT request_number, full_name, phone, email, pan_encrypted,
                aadhaar_encrypted FROM service_requests WHERE status='completed' ORDER BY id`);
            values = completedRows(requests, true);
        } else {
            const [rows] = await db.query(leadsQuery);
            values = rows.map(r => [r.full_name, r.phone, r.email]);
        }
        const file = await writeWorkbook(type, values, [], secret);
        await db.execute("INSERT INTO export_downloads (admin_id, report) VALUES (?, ?)", [adminId, type]);
        return Buffer.from(file);
    });
}

async function archiveCompleted(db) {
    await db.beginTransaction();
    try {
        const [known] = await db.query("SELECT request_number FROM completed_exports");
        const [pending] = await db.query(`SELECT sr.id, sr.request_number, sr.full_name, sr.email, sr.phone,
            sr.aadhaar_encrypted, sr.pan_encrypted FROM service_requests sr
            WHERE sr.status='completed' AND NOT EXISTS
            (SELECT 1 FROM completed_exports e WHERE e.request_id=sr.id) ORDER BY sr.id FOR UPDATE`);
        const values = completedRows(pending);
        const count = await writeWorkbook("completed", values, known.map(row => row.request_number));
        for (const {id, request_number} of pending) {
            await db.execute("INSERT INTO completed_exports (request_id,request_number) VALUES (?,?)", [id, request_number]);
            await db.execute(`UPDATE payment_orders SET customer_payload=JSON_REMOVE(customer_payload,
              '$.aadhaarEncrypted', '$.aadhaarLast4', '$.aadhaarNumber', '$.aadhaar', '$.aadhaar_encrypted', '$.aadhaar_last4')
              WHERE request_id=?`, [id]);
            await db.execute(`UPDATE service_requests SET aadhaar_encrypted=NULL, aadhaar_last4=NULL, updated_at=updated_at WHERE id=?`, [id]);
        }
        await db.commit();
        return count;
    } catch (error) {
        await db.rollback();
        throw error;
    }
}

export function syncWorkbook(type, downloadBy = null) {
    if (!recordsReady || !archiveEnabled || !["leads", "completed"].includes(type)) throw new Error("Records disabled");
    return withLock("workbook-" + type, async db => {
        if (type === "completed") await archiveCompleted(db);
        else {
            const [rows] = await db.query(leadsQuery);
            await writeWorkbook("leads", rows.map(r => [r.full_name, r.phone, r.email]));
        }
        if (!downloadBy) return;
        const file = await readFile(join(directory, type + ".xlsx"));
        await db.execute("INSERT INTO export_downloads (admin_id, report) VALUES (?, ?)", [downloadBy, type]);
        return file;
    });
}

let refresh;
export function refreshLeads() {
    if (!recordsReady || !archiveEnabled) return;
    clearTimeout(refresh);
    refresh = setTimeout(() => {
        syncWorkbook("leads").catch(() => console.error("Lead workbook refresh failed."));
    }, 350);
}

export async function reportCounts() {
    const [[counts]] = await pool.query(`SELECT
        (SELECT COUNT(*) FROM service_requests WHERE status='completed') AS completed,
        (SELECT COUNT(*) FROM completed_exports) AS archived,
        (SELECT COUNT(*) FROM (${leadsQuery}) AS leads) AS leads,
        (SELECT COUNT(*) FROM checkout_reminders WHERE state='waiting') AS waiting,
        (SELECT COUNT(*) FROM checkout_reminders WHERE state='sent') AS sent`);
    return counts;
}
