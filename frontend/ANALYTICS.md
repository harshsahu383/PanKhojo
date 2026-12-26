# PANKhojo website analytics

The production customer site uses GA4 stream `G-B9KJY3ZS67` on pankhojo.in and www.pankhojo.in. The admin build, admin hostname, admin paths and unknown URLs skip initialization. Visitors can opt in or withdraw under **Cookie settings**. A previous language choice alone leaves Analytics off.

## Reading the funnel

| Question | Events and details |
| --- | --- |
| Which pages and steps do people reach? | `page_view` tracks public pages and virtual views such as `/request`, `/request/review`, `/track-request` and `/track-payment`. `scroll_depth` measures 25, 50, 75 and 90 percent. |
| What do visitors select? | `site_click` gives the action and placement for navigation, support, language, FAQ, review and payment controls. |
| Where do forms lose people? | `form_start`, `form_field_complete`, `form_validation_error`, `form_attempt`, `form_submit`, `form_error`. Completion is counted once per field position. Submit means the form passed review validation or the server accepted the submission. |
| Do visitors watch the demonstration? | `video_start`, `video_progress` at 10, 25, 50, 75 and 90 percent, `video_pause`, `video_resume`, `video_seek`, `video_complete`, `video_error` and `video_language_change` when the audio picker is used. |
| Where does checkout stop? | `payment_click` measures intent. `begin_checkout` marks the handoff to Cashfree. `checkout_error` records failures. `payment_status` describes the return screen. `purchase` carries a verified amount in INR and an opaque transaction ID. |

For a conversion funnel, use the request form submission, `payment_click`, `begin_checkout` and `purchase` in that order. The same pay button also appears in `site_click`. Count it only once. Cashfree hosts the payment entry screen. The website observes the handoff and return. Customers who close the gateway without returning, decline analytics or block the tag can be missing from reports. Use payment records to reconcile revenue.

After publication, check [Realtime](https://support.google.com/analytics/answer/9271392?hl=en) during an opted-in visit. To break down events in standard reports, register the parameters you need as [event-scoped custom dimensions](https://support.google.com/analytics/answer/14239696?hl=en). Start with `action_name`, `placement`, `form_name`, `payment_status`, `site_language` and `audio_language`.

## Verification and privacy

Run `node --test test/analytics.test.mjs` from the frontend directory. For local inspection, use `npm run preview:local`, opt in and inspect `window.dataLayer` in the console. Local preview queues events in memory only.

Keep event labels fixed. Never pass form values, customer identifiers, full URLs, feedback tokens, payment references or error text to the tag. The production tag runs in an empty same-origin frame to keep its automatic measurement listeners off customer forms. The frame shares the site's origin and provides no security isolation. On updates, test the actual tag with intercepted collection requests. Check for one page view per view, no raw query or hash, no repeated purchases after reload, and no collection after opt-out.
