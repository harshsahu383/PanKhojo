import { randomBytes } from "node:crypto";

export const requestNumber = () => "PK-" + randomBytes(12).toString("hex").toUpperCase();
export const paymentReference = prefix => prefix + "-" + randomBytes(16).toString("hex").toUpperCase();
