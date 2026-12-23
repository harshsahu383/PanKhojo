import bcrypt from "bcrypt";
import { z } from "zod";
import { findAdminByEmail, updateAdminLastLogin } from "../models/admin.model.js";
import pool from "../config/db.js";
import { ADMIN_COOKIE, newSession, digest, sessionHash, setSession, clearSession } from "../utils/session.js";

const loginSchema = z.object({
    email: z.string().trim().email().max(255),
    password: z.string().min(1).max(200)
}).strict();

// Run the password comparison even for unknown accounts.
const dummyHash = bcrypt.hash("unused password for timing only", 12);

async function revokeSession(req) {
    const hash = sessionHash(req, ADMIN_COOKIE);
    if (hash) await pool.execute("DELETE FROM admin_sessions WHERE session_hash = ?", [hash]);
}

export async function adminLogin(req, res) {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ success: false, message: "Please enter a valid email and password." });
    }
    const { email, password } = parsed.data;
    const admin = await findAdminByEmail(email.toLowerCase());
    const matches = await bcrypt.compare(password, admin?.password_hash || await dummyHash);
    if (!matches || !admin?.is_active || admin.role !== "admin") {
        return res.status(401).json({ success: false, message: "Invalid email or password." });
    }
    await revokeSession(req);
    await updateAdminLastLogin(admin.id);
    const session = newSession();
    await pool.execute(
        `INSERT INTO admin_sessions (session_hash, admin_id, credential_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 30 MINUTE))`,
        [session.hash, admin.id, digest(admin.password_hash)]
    );
    setSession(res, ADMIN_COOKIE, session.value);
    res.json({ success: true });
}

export async function adminLogout(req, res) {
    await revokeSession(req);
    clearSession(res, ADMIN_COOKIE);
    res.json({ success: true });
}
