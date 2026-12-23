import { randomBytes } from "node:crypto";

export const requestNumber = () => "PK-" + randomBytes(12).toString("hex").toUpperCase();
// 16 characters from a 32-symbol alphabet retain 80 random bits. Avoid I, O, 0 and 1.
const orderAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function paymentReference(prefix) {
    const bytes = randomBytes(16);
    if (prefix !== "PKC") return prefix + "-" + bytes.toString("hex").toUpperCase();
    return "PKC-" + Array.from(bytes, byte => orderAlphabet[byte & 31]).join("");
}
