import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import "dotenv/config";
import { recordsEnabled, recordsReady } from "./config/records.js";
import recordsRoutes from "./routes/records.routes.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import { authenticateAdmin } from "./middleware/auth.middleware.js";
import requestRoutes from "./routes/request.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import trackingRoutes from "./routes/tracking.routes.js";
import { cashfreeWebhook } from "./controllers/cashfree.controller.js";


const app = express();
export default app;
const BACKEND_DIR = path.dirname(fileURLToPath(import.meta.url));
const isProduction = process.env.NODE_ENV === "production";

if (isProduction && !/^[a-f0-9]{64}$/i.test(process.env.AADHAAR_ENCRYPTION_KEY || "")) {
  throw new Error("Production requires a 32-byte hexadecimal AADHAAR_ENCRYPTION_KEY.");
}

// Trust only the explicitly configured reverse-proxy hop count. Do not blindly trust all proxies.
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1 || hops > 3) throw new Error("TRUST_PROXY_HOPS must be an integer from 1 to 3.");
  app.set("trust proxy", hops);
}

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://sdk.cashfree.com", "https://*.cashfree.com"],
      frameSrc: ["'self'", "https://*.cashfree.com"],
      connectSrc: ["'self'", "https://sandbox.cashfree.com", "https://api.cashfree.com", "https://sdk.cashfree.com", "https://*.cashfree.com"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: isProduction ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  hsts: isProduction ? { maxAge: 15552000, includeSubDomains: true, preload: false } : false,
  referrerPolicy: { policy: "no-referrer" },
}));

function origins(value) {
  const list = value.split(",").map(origin => origin.trim()).filter(Boolean);
  if (!list.length || list.some(origin => {
    const url = new URL(origin);
    return url.origin !== origin || origin.includes("*") || !["https:", "http:"].includes(url.protocol)
      || (isProduction && (url.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
  })) throw new Error("Configure exact website origins. Production requires HTTPS.");
  return list;
}
app.locals.adminOrigins = origins(process.env.ADMIN_ALLOWED_ORIGINS || (isProduction ? "https://admin.pankhojo.in" : "http://localhost:5173"));
const allowedOrigins = [
  ...origins(process.env.CORS_ALLOWED_ORIGINS || process.env.FRONTEND_URL || "http://localhost:5173"),
  ...app.locals.adminOrigins
];
app.get("/health", (_req, res) => res.send("OK"));
app.use("/api", (req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache", Expires: "0" });
  if (isProduction && !req.secure) return res.status(403).json({ success: false, message: "HTTPS required." });
  next();
});
app.use(cors({
  origin(origin, callback) {
    // Non-browser clients may omit Origin; browser origins must match the explicit allowlist.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS."));
  },
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-PK-Admin"],
  credentials: true,
  maxAge: 600,
}));
// Put the merchant QR image in backend/public and configure PANKHOJO_UPI_QR_IMAGE=/public/upi-qr.png.
app.use("/public", express.static(path.join(BACKEND_DIR, "public"), {
  dotfiles: "deny",
  index: false,
  maxAge: "1h",
  setHeaders(response) { response.setHeader("Cross-Origin-Resource-Policy", "cross-origin"); },
}));
// Cashfree signature verification requires the exact raw webhook bytes.
app.post("/api/payments/cashfree/webhook", express.raw({ type: "application/json", limit: "1mb" }), cashfreeWebhook);
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 240,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please wait and try again." },
});
app.use("/api", apiLimiter, (req, res, next) => {
  if (["POST", "PATCH"].includes(req.method) && !req.is("application/json")) {
    return res.status(415).json({ success: false, message: "Expected a JSON request." });
  }
  next();
}, express.json({ limit: "12kb", strict: true, inflate: false }));

app.get("/", (_req, res) => res.json({ success: true, message: "Welcome to PANKhojo API", version: "1.0.0" }));
app.use("/api/health", healthRoutes);
if (recordsEnabled) app.use("/api/records", (_req, res, next) =>
  recordsReady ? next() : res.status(503).json({ success: false, message: "Records are temporarily unavailable." }), recordsRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/tracking", trackingRoutes);
app.get("/api/admin/profile", authenticateAdmin, (req, res) => res.json({ success: true, admin: { name: req.admin.name }, expiresIn: req.admin.remaining }));
app.use((_req, res) => res.status(404).json({ success: false, message: "API endpoint not found." }));
app.use((error, _req, res, _next) => {
  if (error.message === "Origin is not allowed by CORS.") return res.status(403).json({ success: false, message: "Request origin is not allowed." });
  if (error.type === "entity.too.large") return res.status(413).json({ success: false, message: "Request payload is too large." });
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ success: false, message: "Invalid request." });
  }
  console.error("API request failed.");
  return res.status(500).json({ success: false, message: "Internal server error." });
});
