import { ensureRecordsSchema } from "./config/records-schema.js";
import { archiveEnabled, disableRecords, recordsReady } from "./config/records.js";
import { syncWorkbook, refreshLeads } from "./services/records.service.js";
import { runReminders } from "./services/followup.service.js";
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

if (recordsReady) {
  try { await ensureRecordsSchema(pool); }
  catch (error) {
    disableRecords();
    console.error("Records unavailable. Apply migrations/004_customer_records.sql.", error.code);
  }
}
if (recordsReady) {
  if (archiveEnabled) {
    refreshLeads();
    syncWorkbook("completed").catch(() => console.error("Completed workbook unavailable. Check private storage."));
  } else if (process.env.WORKBOOK_ARCHIVE_ENABLED === "true") {
    console.error("Archive disabled. Verify the persistent mount and private configuration.");
  }
  const checkReminders = () => runReminders().catch(() => console.error("Reminder check failed."));
  checkReminders();
  setInterval(checkReminders, 60000).unref();
}
setInterval(runSweep, 15000).unref();
runSweep();
app.listen(port, host, () => console.log("PANKhojo API listening on port", port));
