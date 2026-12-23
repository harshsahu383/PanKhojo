import pool from "../config/db.js";
import { ADMIN_COOKIE, sessionHash } from "../utils/session.js";

// Forms cannot set this header. Cross-origin browser scripts must pass preflight.
// Browsers omit Origin on same-origin GETs. Behind Netlify, Host is Render's host.
// The admin fetch sends an origin-only Referer, which must also match the allowlist.
function clientOrigin(req) {
    const origin = req.get("Origin");
    if (origin !== undefined || req.method !== "GET") return origin;
    const referer = req.get("Referer");
    if (referer) {
        try { return new URL(referer).origin; } catch { return null; }
    }
    return req.get("Sec-Fetch-Site") === "same-origin" ? req.protocol + "://" + req.get("Host") : null;
}

export function requireAdminClient(req, res, next) {
    if (req.get("X-PK-Admin") !== "1" || !req.app.locals.adminOrigins.includes(clientOrigin(req))) {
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
