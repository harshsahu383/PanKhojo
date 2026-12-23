import pool from "../config/db.js";
import { ADMIN_COOKIE, sessionHash } from "../utils/session.js";

// Forms cannot set this header. Cross-origin browser scripts must pass preflight.
// Same-origin GET requests may omit Origin. Check the configured admin host too.
export function requireAdminClient(req, res, next) {
    const origin = req.get("Origin") || (req.method === "GET" && req.get("Sec-Fetch-Site") === "same-origin"
        ? req.protocol + "://" + req.get("Host") : null);
    if (req.get("X-PK-Admin") !== "1" || !req.app.locals.adminOrigins.includes(origin)) {
        return res.status(403).json({ success: false, message: "Administrator origin required." });
    }
    next();
}

async function checkSession(req, res, next) {
    const hash = sessionHash(req, ADMIN_COOKIE);
    if (hash) {
        const [rows] = await pool.execute(
            `SELECT a.id, a.name, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(3), s.expires_at) AS remaining
             FROM admin_sessions s JOIN admins a ON a.id = s.admin_id
             WHERE s.session_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)
               AND a.is_active = 1 AND a.role = 'admin'
               AND s.credential_hash = UNHEX(SHA2(a.password_hash, 256)) LIMIT 1`,
            [hash]
        );
        if (rows.length) {
            req.admin = rows[0];
            return next();
        }
    }
    return res.status(401).json({ success: false, message: "Sign in to continue." });
}

export const authenticateAdmin = [requireAdminClient, checkSession];
