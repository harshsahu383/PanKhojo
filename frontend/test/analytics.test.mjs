import test from "node:test";
import assert from "node:assert/strict";
import { initAnalytics, syncAnalytics, viewPage, beginCheckout, purchase, track } from "../src/analytics.js";

test("only consented public events reach the local queue", async () => {
  const callbacks = {};
  const storage = new Map();
  globalThis.window = { addEventListener() {} };
  globalThis.location = new URL("https://pankhojo.in/?start=1&order_id=PRIVATE#PRIVATE");
  globalThis.document = {
    cookie: "pk_choice=language",
    documentElement: { lang: "en-IN" },
    addEventListener(type, handler) { callbacks[type] = handler; },
  };
  globalThis.sessionStorage = {
    getItem: key => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  };

  initAnalytics("/admin");
  assert.deepEqual(callbacks, {});
  initAnalytics("/");
  track("site_click");
  assert.equal(window.dataLayer, undefined);

  document.cookie += "; pk_analytics=yes";
  syncAnalytics();
  syncAnalytics();
  viewPage("/request");
  viewPage("/PRIVATE");
  const events = name => window.dataLayer.filter(row => row[0] === "event" && row[1] === name).map(row => row[2]);
  assert.deepEqual(events("page_view").map(e => e.page_location), ["https://pankhojo.in/request"]);

  const form = { dataset: { form: "request" }, querySelectorAll: () => [field] };
  const field = { closest: () => form, value: "PRIVATE", name: "PRIVATE", validity: { valid: true } };
  for (const type of ["input", "input", "change", "change"]) callbacks[type]({ type, target: field });
  assert.equal(events("form_start").length, 1);
  assert.deepEqual(events("form_field_complete").map(e => e.field_number), [1]);

  viewPage("/request/review");
  beginCheckout(24900);
  assert.equal(events("begin_checkout")[0].value, 249);
  assert.equal(events("purchase").length, 0);
  viewPage("/payment-return");
  await Promise.all([purchase("PRIVATE", 24900), purchase("PRIVATE", 24900)]);
  await purchase("PRIVATE", 24900);
  await purchase("invalid", 0);
  const sales = events("purchase");
  assert.equal(sales.length, 1);
  assert.equal(sales[0].currency, "INR");
  assert.equal(sales[0].value, 249);
  assert.match(sales[0].transaction_id, /^[a-f0-9]{32}$/);
  assert.doesNotMatch(JSON.stringify(window.dataLayer), /PRIVATE/);

  document.cookie = "pk_analytics=no";
  syncAnalytics();
  const length = window.dataLayer.length;
  viewPage("/");
  track("site_click");
  await purchase("OTHER", 24900);
  assert.equal(window.dataLayer.length, length);
});
