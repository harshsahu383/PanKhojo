import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./index.css";
import { FeedbackForm } from "./components/CustomerFeedback.jsx";
import { localPreview } from "./api.js";
import { initAnalytics } from "./analytics.js";
import CookiePreferences from "./components/CookiePreferences.jsx";
import App from "./App.jsx";
import AdminDashboard from "./AdminDashboard.jsx";
import CashfreeReturn from "./CashfreeReturn.jsx";
import {
    AboutPage, ContactPage, HowItWorksPage, NotFoundPage, PanGuidePage,
    PrivacyPage, RefundPage, TermsPage
} from "./InfoPages.jsx";

const path = window.location.pathname.replace(/\/+$/, "") || "/";
// The admin Netlify site sets VITE_APP_MODE=admin. The custom hostname is
// also recognised so the same build works once admin.pankhojo.in is connected.
const isAdminApp =
    import.meta.env.MODE === "admin" ||
    import.meta.env.VITE_APP_MODE === "admin" ||
    window.location.hostname.toLowerCase() === "admin.pankhojo.in";
// Remove old credentials and checkout email on upgrade, even when landing outside /admin.
try {
    sessionStorage.removeItem("pk_admin_token");
    sessionStorage.removeItem("pankhojo_cashfree_payment");
} catch { /* Storage may be disabled. */ }

if (isAdminApp || path.startsWith("/admin") || path === "/payment-return" || path === "/feedback" ||
    /[?&](cashfree_order_id=|track=1|payment=1)/.test(location.search)) {
    document.querySelector('meta[name="robots"]')?.setAttribute("content", "noindex,nofollow");
}
const pages = {
    "/how-pankhojo-works": HowItWorksPage,
    "/pan-number-guide": PanGuidePage,
    "/about-us": AboutPage,
    "/contact-us": ContactPage,
    "/privacy-policy": PrivacyPage,
    "/terms-and-conditions": TermsPage,
    "/refund-policy": RefundPage,
};

let Root = App;
if (isAdminApp || path.startsWith("/admin")) Root = AdminDashboard;
else if (path === "/feedback") Root = FeedbackForm;
else if (path === "/payment-return") Root = CashfreeReturn;
else if (pages[path]) Root = pages[path];
else if (path !== "/") Root = NotFoundPage;

const prerenderedPaths = new Set(["/", ...Object.keys(pages)]);
if (Root !== AdminDashboard) initAnalytics(path);
const appTree = <StrictMode>
    {localPreview && <div className="bg-amber-100 px-4 py-2 text-center text-xs font-bold text-amber-950">Local preview · Use fictional details only · Payments and email are simulated</div>}
    <Root />
    {(Root === FeedbackForm || Root === CashfreeReturn) && <CookiePreferences standalone />}
</StrictMode>;

if (import.meta.env.PROD && prerenderedPaths.has(path) && !path.startsWith("/admin") && !isAdminApp) {
    hydrateRoot(document.getElementById("root"), appTree);
} else {
    createRoot(document.getElementById("root")).render(appTree);
}
