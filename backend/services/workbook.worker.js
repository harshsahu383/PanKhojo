// Office encryption is CPU intensive. Keep it off the HTTP event loop.
import { parentPort, workerData } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import XlsxPopulate from "xlsx-populate";

const { directory, password, type, rows, known } = workerData;
const completed = type === "completed";
const file = directory && join(directory, type + ".xlsx");
const header = completed
    ? ["Request reference", "Name", "Mobile", "Email", "PAN", "Aadhaar"]
    : ["Name", "Mobile", "Email"];

async function readRows(path) {
    const bytes = Buffer.isBuffer(path) ? path : await readFile(path);
    // Password-encrypted Office files use an OLE container. Reject plain ZIP workbooks.
    if (bytes.subarray(0, 8).toString("hex") !== "d0cf11e0a1b11ae1") throw new Error("Expected encrypted workbook");
    const workbook = await XlsxPopulate.fromDataAsync(bytes, { password });
    const [first, ...values] = workbook.sheet(0).usedRange().value();
    if (!isDeepStrictEqual(first, header)) throw new Error("Unexpected workbook columns");
    // xlsx-populate parses canonical numeric strings in sharedStrings.xml as numbers.
    // Restore their original text before comparing or appending. Leading zeros stay strings.
    return values.map(row => row.map(value => typeof value === "number" ? String(value) : value));
}

async function save(values) {
    const workbook = await XlsxPopulate.fromBlankAsync();
    const sheet = workbook.sheet(0).name(completed ? "Completed applications" : "Leads");
    sheet.cell("A1").value([header, ...values]);
    sheet.freezePanes(0, 1);
    sheet.row(1).height(27);
    sheet.range(1, 1, 1, header.length).style({
        fill: "17365D", fontColor: "FFFFFF", bold: true, verticalAlignment: "center"
    });
    const widths = completed ? [34, 30, 18, 40, 18, 20] : [30, 18, 40];
    widths.forEach((width, index) => sheet.column(index + 1).width(width));
    if (values.length) {
        // All customer values are strings. Never interpret a value as an Excel formula.
        sheet.range(2, 1, values.length + 1, header.length).style({ numberFormat: "@", verticalAlignment: "center" });
        sheet.range(1, 1, values.length + 1, header.length).autoFilter();
    }
    const encrypted = await workbook.outputAsync({ password });
    if (workerData.snapshot) {
        if (!isDeepStrictEqual(await readRows(encrypted), values)) throw new Error("Workbook verification failed");
        return encrypted;
    }
    const temporary = file + "." + randomUUID() + ".tmp";
    try {
        const handle = await open(temporary, "wx", 0o600);
        try { await handle.writeFile(encrypted); await handle.sync(); } finally { await handle.close(); }
        if (!isDeepStrictEqual(await readRows(temporary), values)) throw new Error("Workbook verification failed");
        await rename(temporary, file);
        if (process.platform !== "win32") {
            const dir = await open(directory, "r");
            try { await dir.sync(); } finally { await dir.close(); }
        }
        if (!(await readFile(file)).equals(encrypted)) throw new Error("Archive changed during save");
    } finally {
        await unlink(temporary).catch(() => {});
    }
}

async function run() {
    if (workerData.snapshot) return save(rows);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    if (!completed) {
        await save(rows);
        return rows.length;
    }
    let previous = [];
    try { previous = await readRows(file); }
    catch (error) { if (error.code !== "ENOENT" || known.length) throw error; }
    if (previous.some(row => row.length !== header.length || !row.every(value => typeof value === "string" && value) ||
        !/^[A-Z]{5}\d{4}[A-Z]$/.test(row[4]) || !/^\d{12}$/.test(row[5]))) {
        throw new Error("Incomplete archive");
    }
    const byReference = new Map(previous.map(row => [row[0], row]));
    if (byReference.size !== previous.length || known.some(ref => !byReference.has(ref))) {
        throw new Error("An archived record is missing");
    }
    for (const row of rows) {
        if (byReference.has(row[0]) && !isDeepStrictEqual(byReference.get(row[0]), row)) {
            throw new Error("Existing archived details differ");
        }
        byReference.set(row[0], row);
    }
    // A previous write may have succeeded just before a database rollback.
    if (byReference.size !== known.length + rows.length) throw new Error("Unexpected archive entries");
    if (rows.length || !previous.length) await save([...byReference.values()]);
    return byReference.size;
}

run().then(result => parentPort.postMessage(workerData.snapshot ? { file: result } : { count: result })).catch(() => parentPort.postMessage({ failed: true }));
