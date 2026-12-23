import { readFile } from "node:fs/promises";

export async function ensureRecordsSchema(db) {
    const check = async () => {
        for (const table of ["completed_exports", "export_downloads", "customer_feedback", "checkout_reminders"]) {
            await db.query("SELECT 1 FROM " + table + " LIMIT 0");
        }
    };
    try { await check(); }
    catch (error) {
        if (error.code !== "ER_NO_SUCH_TABLE") throw error;
        const file = new URL("../migrations/004_customer_records.sql", import.meta.url);
        const sql = await readFile(file, "utf8");
        for (const statement of sql.split(";")) if (statement.trim()) await db.query(statement.trim());
        await check();
    }
}
