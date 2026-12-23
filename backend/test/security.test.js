import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";

// No real database, customer, gateway or email calls in this suite.
const admin = "https://admin.example.test";
const shop = "https://example.test";
Object.assign(process.env, {
    NODE_ENV: "production", DB_HOST: "127.0.0.1", DB_SSL: "false", DB_SERVER_PUBLIC_KEY_FILE: "",
    AADHAAR_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    CORS_ALLOWED_ORIGINS: shop, ADMIN_ALLOWED_ORIGINS: admin, TRUST_PROXY_HOPS: "1",
    CASHFREE_CLIENT_ID: "", CASHFREE_CLIENT_SECRET: "", RESEND_API_KEY: ""
});
const { default: app } = await import("../app.js");
const { default: pool } = await import("../config/db.js");
const { digest } = await import("../utils/session.js");
const password = "example test only";
const account = { id: 1, name: "Test", email: "test@example.test", password_hash: await bcrypt.hash(password, 4), is_active: 1, role: "admin" };
let stored, server, base;
before(async () => {
    pool.execute = async (sql, args) => {
        if (sql.includes("FROM admins")) return [[account]];
        if (sql.startsWith("UPDATE admins")) return [{}];
        if (sql.startsWith("INSERT INTO admin_sessions")) {
            stored = args[0];
            return [{}];
        }
        if (sql.includes("FROM admin_sessions s")) {
            return [stored?.equals(args[0]) ? [{ ...account, remaining: 1799 }] : []];
        }
        if (sql.startsWith("DELETE FROM admin_sessions")) {
            if (stored?.equals(args[0])) stored = null;
            return [{}];
        }
        throw new Error("Unexpected database operation");
    };
    pool.getConnection = () => { throw new Error("Unexpected transaction"); };
    server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    base = "http://127.0.0.1:" + server.address().port + "/api";
});
after(async () => {
    server.close();
    await pool.end();
});

const call = (path, method = "GET", body, headers = {}) => fetch(base + path, {
    method, headers: {
        Origin: admin, "X-Forwarded-Proto": "https", "X-PK-Admin": "1",
        "Content-Type": "application/json", ...headers
    }, body: typeof body === "string" ? body : JSON.stringify(body)
});
const credentials = { email: account.email, password };

test("production transport, origin, request type and admin header are enforced", async () => {
    for (const headers of [{ Origin: shop }, { Origin: "null" }, { "X-PK-Admin": "" }, { "X-Forwarded-Proto": "http" }]) {
        assert.equal((await call("/auth/login", "POST", credentials, headers)).status, 403);
    }
    assert.equal((await call("/auth/login", "POST", "{}", { "Content-Type": "text/plain" })).status, 415);
    const malformed = await call("/auth/login", "POST", "{");
    assert.equal(malformed.status, 400);
    assert.match(malformed.headers.get("cache-control"), /no-store/);
    const preflight = await call("/auth/login", "OPTIONS", undefined, { "Access-Control-Request-Method": "POST" });
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
    assert.equal(preflight.headers.get("access-control-allow-origin"), admin);
});

test("only active administrators can log in", async () => {
    for (const [isActive, role] of [[0, "admin"], [1, "staff"]]) {
        account.is_active = isActive;
        account.role = role;
        const result = await call("/auth/login", "POST", credentials);
        assert.equal(result.status, 401);
        assert.equal(result.headers.get("set-cookie"), null);
    }
    account.role = "admin";
});

test("a proxied admin GET can use the admin referrer without trusting the proxy host", async () => {
    const get = (referer, origin) => fetch(base + "/admin/profile", {
        headers: { "X-Forwarded-Proto": "https", "X-PK-Admin": "1", Referer: referer,
            ...(origin && { Origin: origin }) }
    });
    assert.equal((await get(admin + "/")).status, 401);
    assert.equal((await get(shop + "/")).status, 403);
    assert.equal((await get(admin + "/", shop)).status, 403);
    assert.equal((await get(admin + "/", "null")).status, 403);
    assert.equal((await get("invalid")).status, 403);
    const missingOrigin = await fetch(base + "/auth/login", {
        method: "POST", body: "{}", headers: { "Content-Type": "application/json",
            "X-PK-Admin": "1", "X-Forwarded-Proto": "https", Referer: admin + "/" }
    });
    assert.equal(missingOrigin.status, 403);
});

test("session setup creates missing tables only and surfaces permission errors", async () => {
    const { ensureSessionSchema } = await import("../config/session-schema.js");
    const created = [];
    const db = { async query(sql) {
        if (sql.startsWith("SELECT")) {
            if (created.length < 2) throw Object.assign(new Error(), { code: "ER_NO_SUCH_TABLE" });
            return;
        }
        const match = /^CREATE TABLE IF NOT EXISTS (\w+)/.exec(sql);
        assert.ok(match);
        created.push(match[1]);
    } };
    await ensureSessionSchema(db);
    await ensureSessionSchema(db);
    assert.deepEqual(created, ["admin_sessions", "checkout_sessions"]);
    await assert.rejects(ensureSessionSchema({ async query() {
        throw Object.assign(new Error(), { code: "ER_TABLEACCESS_DENIED_ERROR" });
    } }), { code: "ER_TABLEACCESS_DENIED_ERROR" });
});

test("opaque session, rotation, restricted profile, logout and invalidation", async () => {
    const login = await call("/auth/login", "POST", credentials);
    assert.deepEqual(await login.json(), { success: true });
    const header = login.headers.get("set-cookie");
    for (const part of ["__Host-pk_admin=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=1800"]) {
        assert.ok(header.includes(part));
    }
    assert.ok(!header.includes("Domain="));
    const Cookie = header.split(";")[0];
    assert.deepEqual(digest(Cookie.split("=")[1]), stored);
    const profile = headers => call("/admin/profile", "GET", undefined, headers);
    assert.deepEqual(await (await profile({ Cookie })).json(), { success: true, admin: { name: "Test" }, expiresIn: 1799 });
    assert.equal((await profile({ Cookie, Origin: shop })).status, 403);
    const second = await call("/auth/login", "POST", credentials, { Cookie });
    const rotated = second.headers.get("set-cookie").split(";")[0];
    assert.notEqual(rotated, Cookie);
    assert.equal((await profile({ Cookie })).status, 401);
    assert.equal((await call("/auth/logout", "POST", {}, { Cookie: rotated })).status, 200);
    assert.equal((await profile({ Cookie: rotated })).status, 401);
});

test("admin routes require a session and webhook requires a signature", async () => {
    for (const [path, method] of [["/requests", "GET"], ["/requests/search", "POST"], ["/requests/1", "GET"],
        ["/requests/1/reveal-aadhaar", "POST"], ["/requests/1/status", "PATCH"],
        ["/payments/admin", "GET"], ["/payments/admin/test", "PATCH"]]) {
        const result = await call(path, method, method === "GET" ? undefined : {});
        assert.equal(result.status, 401);
    }
    assert.equal((await call("/payments/cashfree/webhook", "POST", {})).status, 400);
    assert.equal((await call("/payments/cashfree/status/PKC-TEST0001", "POST", {})).status, 400);
});

test("free-text notes exclude identity numbers and consent versions match the form", async () => {
    const { note, customerSchema } = await import("../utils/validation.js");
    assert.ok(note.safeParse("Please check your email.").success);
    assert.ok(!note.safeParse("ID 0000 0000 0000").success);
    assert.ok(!note.safeParse("PAN AAAAA0000A").success);
    const request = {
        fullName: "Test Customer", phone: "9000000000", email: "test@example.test",
        aadhaarNumber: "000000000000", consent: true, dateOfBirth: "",
        consentDetails: { privacyAccepted: true, termsAccepted: true, privacyVersion: "1.0", termsVersion: "1.0" }
    };
    assert.ok(customerSchema.safeParse(request).success);
    request.consentDetails.termsVersion = "unknown";
    assert.ok(!customerSchema.safeParse(request).success);
});

test("existing payment reference formats still work for Cashfree status lookups", async t => {
    const { getCashfreePaymentStatus } = await import("../controllers/cashfree.controller.js");
    const email = "customer@example.test";
    t.mock.method(pool, "execute", async (_sql, [reference, registered]) => {
        assert.equal(registered, email);
        return [[{ payment_reference: reference, status: "paid" }]];
    });
    for (const reference of ["PKC-1700000000000-1234ABCD", "PKC-" + "1234ABCD".repeat(4)]) {
        const result = await getCashfreePaymentStatus(
            { params: { reference }, body: { email }, get: () => undefined },
            { json: data => data }
        );
        assert.equal(result.payment.paymentReference, reference);
    }
});

test("checkout uses a short Cashfree reference, sets an HttpOnly cookie and returns no identity fields on status", async t => {
    const { createCashfreeOrder, getCashfreePaymentStatus } = await import("../controllers/cashfree.controller.js");
    Object.assign(process.env, {
        CASHFREE_CLIENT_ID: "test", CASHFREE_CLIENT_SECRET: "test", CASHFREE_ENV: "sandbox",
        FRONTEND_URL: shop, BACKEND_PUBLIC_URL: "https://api.example.test",
        CUSTOMER_INTAKE_ENABLED: "true", PANKHOJO_SERVICE_FEE_PAISE: "100"
    });
    const customer = {
        fullName: "Test Customer", phone: "9000000000", email: "customer@example.test",
        aadhaarNumber: "000000000000", consent: true,
        consentDetails: { privacyAccepted: true, termsAccepted: true, privacyVersion: "1.0", termsVersion: "1.0" }
    };
    let reference, sessionDigest;
    t.mock.method(globalThis, "fetch", async (_url, { body }) => {
        const order = JSON.parse(body);
        assert.ok(!body.includes("aadhaar"));
        reference = order.order_id;
        return Response.json({ order_id: reference, payment_session_id: "test-checkout" });
    });
    const connection = {
        async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
        async execute(sql, values) {
            if (sql.includes("INSERT INTO checkout_sessions")) sessionDigest = values[0];
            if (sql.includes("INSERT INTO payment_orders")) {
                const payload = JSON.parse(values[2]);
                assert.ok(payload.aadhaarEncrypted && !payload.aadhaarNumber);
                assert.ok(!values.includes("test-checkout"));
            }
        }
    };
    t.mock.method(pool, "getConnection", async () => connection);
    let cookie;
    const res = {
        cookie(name, value, options) {
            assert.ok(options.httpOnly && options.secure);
            cookie = name + "=" + value;
        },
        status(status) { this.code = status; return this; },
        json(data) { return data; }
    };
    const result = await createCashfreeOrder({ body: customer }, res);
    assert.equal(res.code, 201);
    assert.match(reference, /^PKC-[A-HJ-NP-Z2-9]{16}$/);
    assert.equal(result.paymentReference, reference);
    assert.deepEqual(digest(cookie.split("=")[1]), sessionDigest);
    t.mock.method(pool, "execute", async (_sql, values) => {
        assert.deepEqual(values, [reference, null, sessionDigest]);
        return [[{ payment_reference: reference, status: "paid", customer_name: customer.fullName,
            customer_email: customer.email, customer_phone: customer.phone }]];
    });
    const { payment } = await getCashfreePaymentStatus({ params: { reference }, body: {}, get: () => cookie }, res);
    assert.equal(payment.status, "paid");
    for (const field of ["customerName", "customerEmail", "customerPhone"]) assert.ok(!(field in payment));
});
