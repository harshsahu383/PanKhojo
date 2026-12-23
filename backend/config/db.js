import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";
import dotenv from "dotenv";
dotenv.config();

const useSsl = process.env.DB_SSL === "true";
const host = process.env.DB_HOST || "localhost";
const local = ["localhost", "127.0.0.1", "::1"].includes(host);
if (process.env.NODE_ENV === "production" && !local && !useSsl) {
    throw new Error("Remote production MySQL requires DB_SSL=true.");
}
const pool = mysql.createPool({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 8,
    queueLimit: 50,
    connectTimeout: 10000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    charset: "utf8mb4",
    multipleStatements: false,
    ...(useSsl ? {
        ssl: {
            rejectUnauthorized: true, verifyIdentity: true,
            ...(process.env.DB_CA_FILE && { ca: readFileSync(process.env.DB_CA_FILE) }),
        }
    } : process.env.DB_SERVER_PUBLIC_KEY_FILE ? {
        serverPublicKey: readFileSync(process.env.DB_SERVER_PUBLIC_KEY_FILE, "utf8")
    } : {}),
});

export default pool;
