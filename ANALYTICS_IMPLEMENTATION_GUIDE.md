# Protect Gummies — Analytics & Consumer Behaviour Tracking Guide

**Website:** `https://www.protectgummies.com`  
**Stack:** React.js (Vite) + Express/Vercel Serverless + Firebase Firestore + Bigship Logistics  
**Tracking Platforms:** Google Analytics 4 (GA4), Google Tag Manager (GTM `dataLayer`), Meta Pixel (`1904288587683945`), Meta Conversions API (CAPI with `event_id` deduplication), First-Party Firestore Sessions, Looker Studio.

---

## 1. Environment Variables to Activate External Platforms

Add these keys in **Vercel → Project Settings → Environment Variables** (Production & Preview) and local `.env`:

| Variable | Scope | Example / Purpose |
| :--- | :--- | :--- |
| `VITE_GA4_MEASUREMENT_ID` | Client (Public) | `G-XXXXXXXXXX` — Enables GA4 direct `gtag.js` event streaming |
| `VITE_GTM_ID` | Client (Public) | `GTM-XXXXXXX` — Loads Google Tag Manager container (all events push to `window.dataLayer`) |
| `VITE_META_PIXEL_ID` | Client (Public) | `1904288587683945` — Already configured as default |
| `META_PIXEL_ID` | Server | `1904288587683945` — Pixel ID for server-side Conversions API |
| `META_CAPI_ACCESS_TOKEN` | **Server Secret** | Meta Events Manager → Settings → Conversions API → Generate Access Token |
| `META_TEST_EVENT_CODE` | Server (QA only) | `TEST12345` — Remove after verifying live events in Meta Events Manager → Test Events |

> **Security Note:** Never prefix `META_CAPI_ACCESS_TOKEN` with `VITE_`. All PII (`email`, `phone`, `first_name`, `external_id`) is **SHA-256 hashed server-side** before leaving Vercel.

---

## 2. Canonical Product ID Structure (All 9 Protect Gummies Products)

One consistent `slug` identifier is emitted across GA4 `item_id`, Meta `content_ids` / `contents[].id`, and Firebase:

| Canonical Product ID (`item_id` / `content_id`) | Product Name |
| :--- | :--- |
| `glutathione` | Glutathione Gummies |
| `vitamin-c` | Vitamin C + Zinc Gummies |
| `magnesium` | Magnesium Gummies |
| `melatonin` | Melatonin Sleep Gummies |
| `garcinia-cambogia` | Garcinia Cambogia Gummies |
| `kids-multivitamin` | Kids Multivitamin Gummies |
| `apple-cider-vinegar` | Apple Cider Vinegar Gummies |
| `biotin` | Biotin Hair, Skin & Nails Gummies |
| `shilajit` | Shilajit Stamina Gummies |

---

## 3. Complete Event Taxonomy (GA4, GTM `dataLayer` & Meta Pixel/CAPI)

Every event automatically includes: `visitor_id` (pseudonymous UUID), `session_id`, `visitor_type` (`new` / `returning`), `user_status` (`anonymous` / `logged_in`), `internal_user_id` (Firebase UID when signed in — zero raw email/phone in GA4), `device_type`, `browser`, `os`, `page_url`, `event_timestamp`, and preserved 7-day UTM/Meta attribution (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid`, `gclid`).

| Category | GA4 / GTM Event | Meta Pixel + CAPI Event | Key Parameters & Guarantees |
| :--- | :--- | :--- | :--- |
| **Visitor** | `page_view` | `PageView` (deduped `event_id`) | `page_path`, `page_title`, `landing_page` — zero duplicate landing fire |
| **Visitor** | `scroll_milestone` | — | `percent_scrolled` (`25`, `50`, `75`, `90`), once per route |
| **Visitor** | `page_exit` | — | `exit_page`, `engagement_time_sec` (sent on `pagehide`) |
| **Visitor** | `search`, `cta_click`, `generate_lead` | `Search`, `Lead` | Debounced search term + count; Early Access leads |
| **Auth** | `sign_up_cta_click`, `sign_up_view`, `sign_up_start` | — | Separates button clicks from form starts |
| **Auth** | `sign_up` | `CompleteRegistration` (deduped) | Fires **only after** Firebase account creation succeeds |
| **Auth** | `sign_up_error`, `login_click`, `login`, `login_error`, `password_reset_request` | — | Error category code only (never passwords/emails) |
| **Product** | `view_item_list`, `select_item`, `view_item` | `ViewContent` (deduped) | Canonical `item_id`, `item_name`, `item_category`, `price`, `INR` |
| **Product** | `product_image_click`, `product_section_expand`, `product_reviews_view`, `product_quantity_select`, `add_to_wishlist` | — | Tabs (`overview`, `ingredients`, `howto`, `nutrition`, `reviews`); reviews via IntersectionObserver |
| **Video** | `video_impression` | — | Fires via `IntersectionObserver` (`>= 50%` visible), never on simple load |
| **Video** | `video_start`, `video_progress` (`25`/`50`/`75`), `video_complete` (`100`), `video_pause`, `video_mute_toggle` | — | `video_id`, `video_title`, `associated_product`, `player_type` (`html5`/`youtube`/`vimeo`/`interactive_reel`), `play_mode`, `percent_watched` |
| **Checkout** | `add_to_cart`, `remove_from_cart`, `view_cart`, `begin_checkout`, `checkout_form_start`, `add_shipping_info`, `delivery_details_completed`, `add_payment_info` | `AddToCart`, `InitiateCheckout`, `AddPaymentInfo` (deduped) | Full GA4 ecommerce `items[]`, `currency: 'INR'`, `value`, `coupon` |
| **Checkout** | `checkout_validation_error`, `payment_failed` | — | Error category & gateway only |
| **Purchase** | `purchase` + `cod_order_placed` (for COD) | `Purchase` (deduped `event_id`) | **Fires ONLY after Firestore confirms order creation.** Includes `payment_type` (`prepaid` vs `cod`) & `revenue_status` (`prepaid_collected` vs `cod_pending_delivery`) |
| **Post-Order** | `order_cancelled`, `refund` | — | Tracks customer/admin cancellations and returned/refunded orders |

---

## 4. Abandoned Cart/Checkout & Order Lifecycle Architecture

- **Firestore `cartSessions/{sessionId}`** (strictly locked in `firestore.rules` — zero public read/list; staff-only analytics read):
  - Tracks `stage` (`cart` → `checkout_started` → `delivery_completed` → `payment_failed` → `order_placed`) and `marketingConsent` (`boolean`).
- **Backend Classification API (`POST /api/analytics/abandoned-check`)**:
  - **Cart Abandonment:** Inactive `>= 60 minutes` without a matching order.
  - **Checkout Abandonment:** Inactive `>= 30 minutes` without a matching order (tracks delivery-completed and payment-error drop-offs separately).
  - **Always rechecks the `orders` database** before classifying any session as abandoned.
  - **Consent Filter:** Only marks `followUpEligible: true` when `marketingConsent === true`.
- **Separate Order, Payment, Delivery & COD Remittance Statuses (`POST /api/analytics/order-lifecycle` + `OrdersManager.jsx`):**
  - `status` (Order Status): `Pending`, `Processing`, `Shipped`, `Delivered`, `Cancelled`, `Return Requested`, `Returned`
  - `paymentStatus`: `paid`, `cod_pending`, `cod_collected`, `cod_not_collected`, `refunded`
  - `deliveryStatus`: `unshipped`, `shipment_created`, `awb_generated`, `pickup_scheduled`, `dispatched`, `in_transit`, `out_for_delivery`, `delivered`, `rto_initiated`, `rto_completed`, `cancelled`
  - `codRemittanceStatus`: `not_applicable` (Prepaid), `pending_delivery`, `collected_pending_remittance`, `remitted`, `not_collected_cancelled_rto`
  - **Rule:** Pending COD orders contribute `₹0` to `collectedRevenue` until delivered/remitted.

---

## 5. Looker Studio Dashboard Blueprint (7 Required Sections)

Connect **Looker Studio** → **Add Data → Google Analytics 4** (and optionally BigQuery/Firestore export for COD remittance):
1. **Global Filter Bar:** Date Range, `item_name` (Product), `session_source_medium`, `session_campaign_name`, `device_category`.
2. **Section A — Traffic:** Total Users, New vs Returning Users, Sessions, Traffic Source/Medium table, Campaign table, Device pie, Landing & Exit Page (`page_exit`) table.
3. **Section B — Account Activity:** Scorecard & Funnel of `sign_up_view` → `sign_up_start` → `sign_up`, Registration Failure Rate (`sign_up_error / (sign_up + sign_up_error)`), `login` vs `login_error`.
4. **Section C — Product Performance:** Table by `item_id` / `item_name`: `view_item`, `add_to_cart`, Product-to-Cart Rate (`add_to_cart / view_item`), `item_revenue`.
5. **Section D — Video Performance:** Table by `video_title` & `associated_product`: `video_impression`, `video_start`, `25%`, `50%`, `75%`, `video_complete` (100%), Completion Rate (`video_complete / video_start`).
6. **Section E — Shopping Funnel:** Step funnel: `view_item` → `add_to_cart` → `view_cart` → `begin_checkout` → `add_shipping_info` → `add_payment_info` → `purchase`.
7. **Section F — Sales & Fulfilment:** Prepaid vs COD split (`payment_type`), Orders Placed, Delivered, Collected Revenue (`revenue_status = prepaid_collected` + remitted COD), Cancellations (`order_cancelled`), RTO, Refunds (`refund`).
8. **Section G — Marketing & ROAS:** Campaign Visitors, Registrations by Campaign, Add-to-Cart Rate, Orders by Campaign, Cost per Registration, CAC, and ROAS (blended with Meta Ads connector using Collected Revenue).

---

## 6. Pre-Launch 10-Point QA Verification Script

Enable GA4 DebugView instantly by visiting `https://www.protectgummies.com/?ga_debug=1&utm_source=instagram&utm_medium=paid_social&utm_campaign=launch_test`:

1. **Instagram Campaign Arrival:** Open URL above → verify `page_view` (GA4 DebugView) & `PageView` (Meta Events Manager) carry `utm_source=instagram`, `utm_campaign=launch_test`, and **1 deduplicated event** (Browser + Server matching `event_id`).
2. **Product View:** Visit `/shop` (`view_item_list`) → click Glutathione (`select_item`) → verify `view_item` & `ViewContent` with `item_id: "glutathione"`, `currency: "INR"`, exact price.
3. **50% Video Watch:** Scroll to Watch & Discover (`video_impression`) → click play (`video_start`) → watch past 50% (`video_progress`, `percent_watched: 50`).
4. **Account Registration:** Open `/login`, click **Create Account** (`sign_up_cta_click` + `sign_up_view`), type (`sign_up_start`), complete registration (`sign_up` + `CompleteRegistration`) — verify UTM saved on `customers/{uid}`.
5. **Add to Cart:** Click Add to Cart → verify `add_to_cart` + `AddToCart` with matching `event_id` and exact INR value.
6. **Checkout Abandonment:** Open `/checkout` (`begin_checkout`), fill delivery details (`add_shipping_info`), leave tab → confirm `cartSessions/{sessionId}` records `stage: "delivery_completed"` and `POST /api/analytics/abandoned-check` classifies as `abandoned_checkout` after 30 min.
7. **Successful Test Order:** Place order → verify `purchase` fires **only after** Firestore returns Order ID, never on button click.
8. **COD Separate Statuses:** Confirm COD order saves `paymentStatus: "cod_pending"`, `deliveryStatus: "unshipped"`, `codRemittanceStatus: "pending_delivery"`, and emits `cod_order_placed`.
9. **Bigship Update:** Book AWB in Admin → Orders → verify `deliveryStatus: "pickup_scheduled"`, and delivery/cancel/return updates lifecycle statuses cleanly.
10. **Zero Duplicates & Accurate Totals:** Confirm GA4 DebugView and Meta Events Manager show **Deduplicated** badges on Browser + Server pairs with matching INR totals and canonical product IDs.
