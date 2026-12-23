import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const preview = process.env.PK_LOCAL_PREVIEW === "1";
if (preview && (process.env.NODE_ENV !== "development" || process.env.DB_HOST !== "127.0.0.1" ||
    process.env.DB_NAME !== "pankhojo_local_preview" || process.env.PORT !== "4010")) {
    throw new Error("Preview requires an isolated loopback database and server.");
}
export const recordsEnabled = preview || process.env.CUSTOMER_RECORDS_ENABLED !== "false";
export const directory = process.env.WORKBOOK_DIRECTORY && path.resolve(process.env.WORKBOOK_DIRECTORY);
export const password = process.env.WORKBOOK_PASSWORD;
export const reminderHours = 24;
export const validPassword = value => typeof value === "string" && value.length >= 9 && value.length <= 128 && !!value.trim();

function hasPrivateArchive() {
    if (preview) return Boolean(directory && validPassword(password));
    if (process.env.WORKBOOK_ARCHIVE_ENABLED !== "true" || !validPassword(password) ||
        !directory || !path.isAbsolute(process.env.WORKBOOK_DIRECTORY)) return false;
    const project = fileURLToPath(new URL("../../", import.meta.url));
    const relative = path.relative(project, directory);
    if (!(relative.startsWith(".." + path.sep) || path.isAbsolute(relative))) return false;
    // Render's root filesystem is ephemeral. Require the actual, dedicated mount.
    if (process.env.RENDER === "true") {
        try {
            return directory.startsWith("/var/data/") && readFileSync("/proc/self/mountinfo", "utf8")
                .split("\n").some(line => line.split(" ")[4] === "/var/data");
        } catch { return false; }
    }
    return true;
}
export const archiveEnabled = recordsEnabled && hasPrivateArchive();
export let recordsReady = recordsEnabled;
export function disableRecords() { recordsReady = false; }
