import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { Worker } from "node:worker_threads";
import XlsxPopulate from "xlsx-populate";

const directory = await mkdtemp(join(tmpdir(), "pk-records-"));
const password = randomBytes(24).toString("hex");
const origin = "http://localhost:5173";
Object.assign(process.env, {
    NODE_ENV: "test", PK_LOCAL_PREVIEW: "0", DB_HOST: "127.0.0.1", DB_SERVER_PUBLIC_KEY_FILE: "",
    ADMIN_ALLOWED_ORIGINS: origin, CORS_ALLOWED_ORIGINS: origin, CUSTOMER_RECORDS_ENABLED: "true",
    WORKBOOK_DIRECTORY: directory, WORKBOOK_PASSWORD: password, RESEND_API_KEY: "",
    CASHFREE_CLIENT_ID: "", CASHFREE_CLIENT_SECRET: ""
});
const { default: app } = await import("../app.js");
const { default: pool } = await import("../config/db.js");
const { feedbackSchema, contactSchema } = await import("../services/followup.service.js");
let server;
before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
});
after(async () => {
    server.close();
    await pool.end();
    await rm(directory, { recursive: true, force: true });
});

test("record endpoints require an admin session and simulation is disabled", async () => {
    const root = "http://127.0.0.1:" + server.address().port + "/api/records/";
    for (const [path, method, status] of [
        ["admin", "GET", 401], ["admin/download/leads", "POST", 401],
        ["admin/download/completed", "POST", 401], ["admin/feedback/1", "PATCH", 401],
        ["preview/pay", "POST", 404]
    ]) {
        const response = await fetch(root + path, {
            method, headers: { Origin: origin, "X-PK-Admin": "1", "Content-Type": "application/json" },
            body: method === "GET" ? undefined : "{}"
        });
        assert.equal(response.status, status);
        assert.match(response.headers.get("Cache-Control"), /no-store/);
    }
});

test("only opted-in contacts and feedback without identity or contact numbers are accepted", () => {
    const contact = { fullName: "Demo Name", phone: "9000000000", email: "test@example.test" };
    assert.equal(contactSchema.safeParse(contact).success, false);
    assert.equal(contactSchema.safeParse({ ...contact, reminder: true }).success, true);
    const review = { token: randomBytes(32).toString("base64url"), consent: false, name: "Demo", message: "Good service" };
    assert.ok(feedbackSchema.safeParse(review).success);
    for (const message of ["AAAAA0000A", "0000 0000 0000", contact.email, contact.phone, "https://example.test"]) {
        assert.equal(feedbackSchema.safeParse({ ...review, message }).success, false);
    }
});

function write(options) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL("../services/workbook.worker.js", import.meta.url), {
            workerData: { directory, password, type: "completed", rows: [], known: [], ...options }
        });
        worker.once("message", resolve);
        worker.once("error", reject);
    });
}

test("archive verifies numeric strings, refuses missing or mismatched history and supports crash recovery", async () => {
    const row = ["PK-DEMO", "=1+2", "9000000000", "demo@example.test", "AAAAA0000A", "000000000000"];
    const next = ["PK-SECOND", "Demo", "9000000001", "second@example.test", "BBBBB0000B", "123456789012"];
    const known = [row[0]];
    assert.deepEqual(await write({ known }), { failed: true });
    assert.deepEqual(await write({ rows: [row] }), { count: 1 });
    // Same pending row after a DB rollback must not duplicate or erase the saved record.
    assert.deepEqual(await write({ rows: [row] }), { count: 1 });
    const file = join(directory, "completed.xlsx");
    const original = await readFile(file);
    assert.equal(original.includes(row[3]), false);
    await assert.rejects(XlsxPopulate.fromDataAsync(original, { password: password + "wrong" }));
    assert.deepEqual(await write({ rows: [[row[0], ...next.slice(1)]] }), { failed: true });
    assert.deepEqual(await write({ known: ["PK-UNKNOWN"] }), { failed: true });
    assert.deepEqual(await readFile(file), original);
    assert.deepEqual(await write({ known, rows: [next] }), { count: 2 });
    const sheet = (await XlsxPopulate.fromDataAsync(await readFile(file), { password })).sheet(0);
    assert.equal(sheet.cell("B2").formula(), undefined);
    assert.deepEqual(sheet.usedRange().value().slice(1).map(values => values.map(String)), [row, next]);
    assert.deepEqual(await write({ type: "leads", rows: [row.slice(1, 4)] }), { count: 1 });
    const leads = await readFile(join(directory, "leads.xlsx"));
    await assert.rejects(XlsxPopulate.fromDataAsync(leads, { password: password + "wrong" }));
    const book = await XlsxPopulate.fromDataAsync(leads, { password });
    assert.deepEqual(book.sheet(0).usedRange().value()[1].map(String), row.slice(1, 4));
});

test("production setup creates only missing records tables without touching admins", async () => {
    const { ensureRecordsSchema } = await import("../config/records-schema.js");
    const tables = new Set();
    let creates = 0;
    const db = { async query(sql) {
        const create = sql.match(/^CREATE TABLE IF NOT EXISTS (\w+)/);
        if (create) { tables.add(create[1]); creates++; return; }
        const check = sql.match(/^SELECT 1 FROM (\w+) LIMIT 0$/);
        assert.ok(check);
        if (!tables.has(check[1])) throw Object.assign(new Error(), { code: "ER_NO_SUCH_TABLE" });
    } };
    await ensureRecordsSchema(db);
    await ensureRecordsSchema(db);
    assert.deepEqual([...tables], ["completed_exports", "export_downloads", "customer_feedback", "checkout_reminders"]);
    assert.equal(creates, 4);
});

test("in-memory downloads verify the password and never write an archive", async () => {
    const row = ["PK-SNAPSHOT", "Demo", "9000000000", "demo@example.test", "AAAAA0000A", "000000000000"];
    const original = await readFile(join(directory, "completed.xlsx")).catch(() => null);
    const result = await write({ rows: [row], snapshot: true });
    assert.ok(!result.failed);
    const data = Buffer.from(result.file);
    const wb = await XlsxPopulate.fromDataAsync(data, { password });
    assert.deepEqual(wb.sheet(0).usedRange().value()[1].map(String), row);
    assert.deepEqual(await readFile(join(directory, "completed.xlsx")).catch(() => null), original);
});

test("reminder scheduling uses a fixed 24-hour SQL interval and keeps the original deadline", async t => {
    const contact = { fullName: "Checkout Test", phone: "9000000000", email: "sample@example.test", reminder: true };
    const send = () => fetch("http://127.0.0.1:" + server.address().port + "/api/records/reminder", {
        method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(contact)
    });
    const writes = [];
    t.mock.method(pool, "execute", async (sql, params) => { writes.push({sql, params}); });
    for (let attempt = 0; attempt < 2; attempt++) assert.equal((await send()).status, 200);
    assert.equal(writes.length, 2);
    for (const {sql, params} of writes) {
        assert.match(sql, /DATE_ADD\(UTC_TIMESTAMP\(3\), INTERVAL 24 HOUR\)/);
        assert.match(sql, /ON DUPLICATE KEY UPDATE email=VALUES\(email\)$/);
        assert.deepEqual(params, [contact.email, contact.fullName, contact.phone]);
    }
});

test("a failed reminder reports its own error without disclosing contact or SQL data", async t => {
    const contact = { fullName: "Checkout Test", phone: "9000000000", email: "sample@example.test", reminder: true };
    const log = t.mock.method(console, "error", () => {});
    t.mock.method(pool, "execute", async () => { throw Object.assign(new Error(contact.email), { code: "ER_DATA_TOO_LONG" }); });
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/records/reminder", {
        method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(contact)
    });
    assert.equal(response.status, 503);
    assert.ok(!(await response.text()).includes(contact.email));
    assert.deepEqual(log.mock.calls[0].arguments, ["Payment reminder registration failed.", "ER_DATA_TOO_LONG"]);
});
