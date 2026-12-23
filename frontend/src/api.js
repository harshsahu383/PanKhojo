import { deployment } from "./deployment.js";

const { api, proxy } = deployment(import.meta.env, import.meta.env.MODE);
export const API = import.meta.env.DEV
    ? (import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") || "http://localhost:4000")
    : api;
if (import.meta.env.PROD && (api || proxy) && !(api || proxy).startsWith("https://")) {
    throw new Error("The production API must use HTTPS.");
}
