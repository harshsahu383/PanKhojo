import app from "./app.js";
import pool from "./config/db.js";
import { ensureSessionSchema } from "./config/session-schema.js";
import { expirePendingPayments } from "./models/payment.model.js";

const port = Number(process.env.PORT || 4000);
const host = process.env.NODE_ENV === "production" ? "0.0.0.0" : "localhost";

try {
  await ensureSessionSchema(pool);
} catch (error) {
  // Keep existing payment callbacks available while an operator fixes DB permissions.
  console.error("Session storage unavailable. Check MySQL and apply migrations/003_sessions.sql.", error.code);
}

async function sweep() {
  await expirePendingPayments();
  await pool.execute("DELETE FROM admin_sessions WHERE expires_at <= UTC_TIMESTAMP(3)");
  await pool.execute("DELETE FROM checkout_sessions WHERE expires_at <= UTC_TIMESTAMP(3)");
}

function runSweep() {
  sweep().catch(() => console.error("Payment or session expiry failed. Check database migrations."));
}

setInterval(runSweep, 15000).unref();
runSweep();
app.listen(port, host, () => console.log("PANKhojo API listening on port", port));
