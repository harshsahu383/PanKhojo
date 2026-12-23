import "dotenv/config";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import bcrypt from "bcrypt";
import mysql from "mysql2/promise";

if (process.env.NODE_ENV === "production" || process.env.DB_HOST !== "127.0.0.1" || process.env.DB_NAME !== "pankhojo_db") {
  throw new Error("Use the local pankhojo_db schema on loopback to create a preview.");
}
const dir = path.resolve(".env.local-preview");
await mkdir(dir, { recursive: true, mode: 0o700 });
const accessFile = path.join(dir, "access.txt");
const keyFile = path.join(dir, "storage.key");
async function createOnce(file, contents) {
  try { await writeFile(file, contents, { flag: "wx", mode: 0o600 }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  return readFile(file, "utf8");
}
const secret = () => randomBytes(18).toString("base64url");
const access = await createOnce(accessFile, `Admin email = demo@example.test\nAdmin password = ${secret()}\nExcel password = ${secret()}\n`);
const [email, adminPassword, workbookPassword] = access.trim().split(/\r?\n/).map(line => line.split(" = ")[1]);
const key = await createOnce(keyFile, randomBytes(32).toString("hex"));
const db = await mysql.createConnection({
  host: "127.0.0.1", port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  serverPublicKey: process.env.DB_SERVER_PUBLIC_KEY_FILE && await readFile(process.env.DB_SERVER_PUBLIC_KEY_FILE, "utf8")
});
try {
  await db.query("CREATE DATABASE IF NOT EXISTS pankhojo_local_preview CHARACTER SET utf8mb4");
  await db.query("USE pankhojo_local_preview");
  // Copy column definitions and indexes only, never copy customers or existing administrator accounts.
  for (const table of ["admins", "service_requests", "customer_leads", "payment_orders", "request_logs", "request_status_history"]) {
    await db.query("CREATE TABLE IF NOT EXISTS " + table + " LIKE pankhojo_db." + table);
  }
  for (const file of ["003_sessions.sql", "004_customer_records.sql"]) {
    const sql = await readFile(new URL("../migrations/" + file, import.meta.url), "utf8");
    for (const statement of sql.split(";")) if (statement.trim()) await db.query(statement);
  }
  await db.execute("INSERT IGNORE INTO admins (name, email, password_hash, role) VALUES ('Local demo', ?, ?, 'admin')",
    [email, await bcrypt.hash(adminPassword, 12)]);
} finally { await db.end(); }

const site = "http://localhost:5180";
Object.assign(process.env, {
  PK_LOCAL_PREVIEW: "1", NODE_ENV: "development", DB_NAME: "pankhojo_local_preview",
  PORT: "4010", FRONTEND_URL: site, BACKEND_PUBLIC_URL: "http://localhost:4010",
  ADMIN_ALLOWED_ORIGINS: site, CORS_ALLOWED_ORIGINS: site, TRUST_PROXY_HOPS: "",
  RESEND_API_KEY: "", EMAIL_FROM: "", ADMIN_NOTIFICATION_EMAIL: "",
  CASHFREE_CLIENT_ID: "", CASHFREE_CLIENT_SECRET: "", CASHFREE_ENV: "local", CUSTOMER_INTAKE_ENABLED: "true",
  PANKHOJO_SERVICE_FEE_PAISE: process.env.PANKHOJO_SERVICE_FEE_PAISE || "9900",
  AADHAAR_ENCRYPTION_KEY: key, WORKBOOK_DIRECTORY: path.join(dir, "workbooks"), WORKBOOK_PASSWORD: workbookPassword
});
console.log("Local preview only. Sign-in and workbook passwords are in backend/.env.local-preview/access.txt");
await import("../server.js");
