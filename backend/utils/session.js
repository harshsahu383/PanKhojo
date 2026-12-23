import { createHash, randomBytes } from "node:crypto";
import "dotenv/config";

const secure = process.env.NODE_ENV === "production";
const prefix = secure ? "__Host-" : "";
const options = { httpOnly: true, secure, sameSite: "strict", path: "/" };

export const ADMIN_COOKIE = prefix + "pk_admin";
export const CHECKOUT_COOKIE = prefix + "pk_checkout";
export const digest = value => createHash("sha256").update(value).digest();

export function newSession() {
    const value = randomBytes(32).toString("base64url");
    return { value, hash: digest(value) };
}

export function sessionHash(req, name) {
    const matches = (req.get("Cookie") || "").split(";")
        .map(part => part.trim()).filter(part => part.startsWith(name + "="));
    if (matches.length !== 1) return null;
    const value = matches[0].slice(name.length + 1);
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? digest(value) : null;
}

export function setSession(res, name, value) {
    res.cookie(name, value, { ...options, maxAge: 30 * 60 * 1000 });
}

export function clearSession(res, name) {
    res.clearCookie(name, options);
}
