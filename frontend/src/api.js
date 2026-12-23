// Production defaults to the same origin. A configured API must use HTTPS.
const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");
export const API = base || (import.meta.env.DEV ? "http://localhost:4000" : "");
if (import.meta.env.PROD && API && !API.startsWith("https://")) {
    throw new Error("The production API must use HTTPS.");
}
