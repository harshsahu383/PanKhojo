import { readFile } from "node:fs/promises";

const checks = [
    "SELECT session_hash, admin_id, credential_hash, expires_at FROM admin_sessions LIMIT 0",
    "SELECT session_hash, payment_reference, expires_at FROM checkout_sessions LIMIT 0",
];

export async function checkSessionSchema(db) {
    for (const sql of checks) await db.query(sql);
}

export async function ensureSessionSchema(db) {
    try {
        // Existing deployments can run with no DDL privileges.
        await checkSessionSchema(db);
    } catch (error) {
        if (error.code !== "ER_NO_SUCH_TABLE") throw error;
        const file = new URL("../migrations/003_sessions.sql", import.meta.url);
        const migration = await readFile(file, "utf8");
        for (const statement of migration.split(";").map(sql => sql.trim()).filter(Boolean)) {
            await db.query(statement);
        }
        await checkSessionSchema(db);
    }
}
