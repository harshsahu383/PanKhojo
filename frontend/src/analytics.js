import { read } from "./cookies.js";

const id = "G-B9KJY3ZS67";
const live = import.meta.env?.PROD && import.meta.env.MODE !== "local-preview";
const paths = [
  "/", "/how-pankhojo-works", "/pan-number-guide", "/about-us", "/contact-us",
  "/privacy-policy", "/terms-and-conditions", "/refund-policy", "/feedback", "/payment-return",
];
const virtualPaths = ["/request", "/request/review", "/request/payment", "/request/complete", "/track-request", "/track-payment"];
let publicSite = false;
let analyticsFrame;
let target;
let page;
let previous = "";
let depth = 0;
const seen = new Set();

function tag() {
  try { target?.dataLayer.push(arguments); } catch { /* Analytics must never block checkout. */ }
}

function pageData() {
  return {
    page_location: location.origin + page,
    page_title: page === "/" ? "Home" : page.slice(1).replaceAll(/[-/]/g, " "),
    page_referrer: previous,
  };
}

export function track(event, params = {}) {
  if (!target || read("pk_analytics") !== "yes") return;
  tag("event", event, { ...params, ...pageData(), site_language: document.documentElement.lang === "hi" ? "hi" : "en" });
}

export function viewPage(path) {
  if (!publicSite || page === path || !(paths.includes(path) || virtualPaths.includes(path))) return;
  previous = target && page ? location.origin + page : "";
  page = path;
  depth = 0;
  if (target) {
    tag("set", pageData());
    track("page_view");
  }
}

function enable() {
  if (!publicSite || target || read("pk_analytics") !== "yes") return;
  if (live) {
    // Keep GA's automatic DOM listeners off the document containing identity fields,
    // feedback tokens and Cashfree return parameters. Only send curated events.
    analyticsFrame = document.createElement("iframe");
    analyticsFrame.inert = true;
    analyticsFrame.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;border:0";
    analyticsFrame.title = "Analytics";
    analyticsFrame.referrerPolicy = "no-referrer";
    document.body.append(analyticsFrame);
    target = analyticsFrame.contentWindow;
    // Give the empty document an HTTPS URL and strip its inherited referrer
    // before the tag can observe either, even on payment and feedback links.
    target.document.open();
    target.document.close();
    target.history.replaceState(null, "", page);
    Object.defineProperty(target.document, "referrer", { value: "" });
    // Prevent enhanced measurement from counting the empty frame as fully read.
    target.document.body.style.minHeight = "100px";
  } else {
    // DevTools can inspect the queue locally without sending test traffic to GA.
    target = window;
  }
  if (!target) return;
  target.dataLayer = [];
  target.gtag = tag;
  tag("consent", "default", {
    analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
  });
  const config = {
    ...pageData(), send_page_view: false, cookie_domain: "none",
    cookie_expires: 180 * 86400, cookie_update: false,
    allow_google_signals: false, allow_ad_personalization_signals: false,
  };
  // The stream may auto-configure on the js command, before config is read.
  tag("set", config);
  tag("js", new Date());
  tag("config", id, config);
  track("page_view");
  if (live) {
    const script = target.document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
    target.document.head.append(script);
  }
}

export function syncAnalytics() {
  if (!publicSite) return;
  try {
    if (read("pk_analytics") === "yes") return enable();
    if (target) target["ga-disable-" + id] = true;
    analyticsFrame?.remove();
    target = null;
    previous = "";
    seen.clear();
    for (const cookie of document.cookie.split("; ")) {
      const name = cookie.split("=")[0];
      if (name === "_ga" || name === "_ga_" + id.slice(2)) {
        document.cookie = name + "=; Path=/; Max-Age=0; SameSite=Lax";
      }
    }
  } catch {
    // Fail closed when the browser blocks access to the empty document.
    analyticsFrame?.remove();
    target = null;
  }
}

// Never forward DOM text, hrefs, query strings, field names/values or error messages.
function click(event) {
  const el = event.target.closest?.("a,button,summary");
  if (!el || el.closest("[data-cookie-settings]")) return;
  const section = el.closest("header,footer,section[id]");
  const placement = section?.id || section?.localName || "content";
  let action = el.dataset.action;
  if (el.closest("figure")?.querySelector("video")) {
    if (el.lang === "en" || el.lang === "hi") {
      action = "video_audio_" + el.lang;
      if (el.getAttribute("aria-pressed") !== "true") track("video_language_change", { audio_language: el.lang });
    } else action = "play_video";
  }
  if (el.localName === "a") {
    if (el.protocol === "mailto:") action = "support_email";
    else if (el.protocol === "tel:") action = "support_phone";
    else if (el.origin !== location.origin) action = "external_link";
    else if (el.pathname === "/" && el.search === "?payment=1") action = "track_payment";
    else if (paths.includes(el.pathname)) action = el.pathname.slice(1).replaceAll("-", "_") || "home";
  }
  if (!action && el.type === "submit") action = "submit_" + (el.form?.dataset.form || "form");
  track("site_click", { action_name: action || "button", placement });
}

const players = new WeakMap();
function videoEvent({ type, target: video }) {
  if (!target || video.tagName !== "VIDEO") return;
  const params = {
    video_title: "How PANKhojo works",
    audio_language: video.src.endsWith(".hi.mp4") ? "hi" : "en",
    video_current_time: Math.floor(video.currentTime),
  };
  const state = players.get(video);
  if (type === "error") return track("video_error", params);
  if (type === "play" && !state) {
    players.set(video, { progress: 0 });
    return track("video_start", params);
  }
  if (!state) return;
  if (type === "pause" && !video.ended && video.readyState) track("video_pause", params);
  if (type === "play") track("video_resume", params);
  if (type === "seeked") track("video_seek", params);
  if (type === "timeupdate" && !video.seeking && video.duration) {
    const percent = 100 * video.currentTime / video.duration;
    // A seek to 80% must not report the skipped milestones as watched.
    for (const mark of [10, 25, 50, 75, 90]) {
      if (state.progress < mark && percent >= mark) {
        state.progress = mark;
        if (percent < mark + 3) track("video_progress", { ...params, video_percent: mark });
      }
    }
  }
  if (type === "ended") {
    track("video_complete", { ...params, video_percent: 100 });
    players.delete(video);
  }
}

function scrollDepth() {
  if (!target) return;
  const height = document.documentElement.scrollHeight;
  if (height <= innerHeight) return;
  const percent = (scrollY + innerHeight) * 100 / height;
  for (const mark of [25, 50, 75, 90]) {
    if (depth < mark && percent >= mark) {
      depth = mark;
      track("scroll_depth", { percent_scrolled: mark });
    }
  }
}

const started = new WeakSet();
const completed = new WeakSet();
const invalid = new WeakSet();
function formInteraction({ type, target: field }) {
  const form = field.closest("form[data-form]");
  if (!form || !target) return;
  const context = { form_name: form.dataset.form };
  if (type === "submit") return track("form_attempt", context);
  if (type === "invalid") {
    if (!invalid.has(form)) track("form_validation_error", context);
    invalid.add(form);
    setTimeout(() => invalid.delete(form), 0);
    return;
  }
  if (!started.has(form)) {
    started.add(form);
    track("form_start", context);
  }
  if (type === "change" && !completed.has(field) && field.validity?.valid && field.value && field.type !== "checkbox") {
    completed.add(field);
    const index = [...form.querySelectorAll("input:not([type=checkbox]),textarea,select")].indexOf(field);
    if (index >= 0) track("form_field_complete", { ...context, field_number: index + 1 });
  }
}

export function initAnalytics(path) {
  if (!paths.includes(path) || publicSite) return;
  if (live && !["pankhojo.in", "www.pankhojo.in"].includes(location.hostname)) return;
  publicSite = true;
  const query = new URLSearchParams(location.search);
  page = path;
  if (path === "/") {
    if (query.get("start") === "1") page = "/request";
    else if (query.get("track") === "1") page = "/track-request";
    else if (query.get("payment") === "1") page = "/track-payment";
  }
  syncAnalytics();
  document.addEventListener("click", click, true);
  for (const type of ["play", "pause", "timeupdate", "seeked", "ended", "error"]) {
    document.addEventListener(type, videoEvent, true);
  }
  window.addEventListener("scroll", scrollDepth, { passive: true });
  for (const type of ["input", "change", "invalid", "submit"]) {
    document.addEventListener(type, formInteraction, true);
  }
  window.addEventListener("pageshow", syncAnalytics);
  window.addEventListener("focus", syncAnalytics);
}

function commerce(amount) {
  const value = Number(amount) / 100;
  if (!Number.isFinite(value) || value <= 0) return null;
  return { currency: "INR", value, items: [{ item_id: "service", item_name: "Request assistance", price: value, quantity: 1 }] };
}

export function beginCheckout(amount) {
  const params = commerce(amount);
  if (params) track("begin_checkout", params);
}

// Only call with a server-confirmed result. Use a stable opaque transaction ID
// for GA deduplication across tabs without sending a usable payment reference.
export async function purchase(reference, amount) {
  const params = commerce(amount);
  if (!target || !reference || !params) return;
  try {
    const bytes = new TextEncoder().encode("pankhojo:analytics:" + reference);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const transaction_id = Array.from(new Uint8Array(digest).slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
    if (!target || read("pk_analytics") !== "yes" || seen.has(transaction_id)) return;
    const key = "pk_sale_" + transaction_id;
    try { if (sessionStorage.getItem(key)) return; } catch { /* Use in-memory deduplication. */ }
    seen.add(transaction_id);
    track("purchase", { ...params, transaction_id });
    try { sessionStorage.setItem(key, "1"); } catch { /* Optional storage. */ }
  } catch { /* No raw reference fallback. */ }
}
