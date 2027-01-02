# ROGUEON Admin

Admin panel for the ROGUEON store: catalogue, stock, Website orders, payment
QR, POS sales, customers and membership, and staff. Only `admin` accounts can
sign in.

Part of the ROGUEON system. The API, database and full documentation live in
the backend repository (`rougeon-backend-`, see its `README.md` and `docs/`).
The other apps are the POS (`rougeon-pos`) and the storefront
(`rougeon-website-`).

## Stack

React 19, TypeScript, Vite, React Router, TanStack Query, Better Auth client,
Sonner toasts, lucide-react icons, Oxlint. Package manager: pnpm.

## Setup

```bash
cp .env.example .env      # VITE_API_URL=http://localhost:3000
pnpm install
pnpm dev
```

The backend must be running, and this app's origin must be listed in the
backend's `CORS_ORIGINS` (requests send cookies). Create the first Admin with
`npm run bootstrap:admin` in the backend.

## Commands

```bash
pnpm dev        # dev server
pnpm build      # type-check and build to dist/
pnpm lint       # oxlint
pnpm preview    # serve the build
```

Deployed on Vercel; `vercel.json` rewrites every path to `index.html`.

## Pages

| Path | Page |
|---|---|
| `/login` | sign in |
| `/` | dashboard: Website vs POS sales (cash on delivery orders in full, with what is received and what is still to collect), cash with the courier, low stock |
| `/reports` | business reports for any period (today, yesterday, 7 or 30 days, this or last month, this year, 12 months, custom): sales, profit, discounts, payments, best sellers, categories, buying and stock, cashiers, customers, what is running out or not selling, compared with the period before; Download Excel gives the full detail |
| `/dm-visits` | the same figures for people who opened the links in our Instagram messages |
| `/ad-visits` | website visits per day and how many came from Meta ads, how far ad visitors got (viewed, bag, checkout, ordered), products they viewed, their orders |
| `/products`, `/products/:id` | products as boxes with variants grouped by colour (sizes show stock), filters by category and status, sort by name, warning when products share a name; detail: variants with price and cost (cost feeds profit in Reports), photos by colour, member-discount switch |
| `/products/order` | drag live products into the order the Website shows them (all, or within a category); new products start on top, sold-out ones show last |
| `/products/import` | bulk import from the Excel template plus photo folders (PNG only), with a step-by-step guide |
| `/offers`, `/offers/new`, `/offers/:id` | sales: one percentage for all / category / chosen products, or a different one per product with a limit ("up to 70%"), also per colour or size in a popup; stock and status in the list; schedule (Nepal time), ready-made or own colours, moving products or a photo as banner, switch for biggest discounts first, live preview, pause and end |
| `/categories` | category tree and category photos |
| `/stock` | search all variants by name, category, colour, size or SKU; restock, recount from a shelf count; searchable inventory audit log |
| `/purchasing` | warehouse purchasing: overview, purchase orders, suppliers, returns to factory, supplier payments |
| `/purchasing/orders/new`, `/purchasing/orders/:id`, `/purchasing/orders/:id/edit` | raise an order with a colour × size grid (unit cost optional, new products can be added as drafts from the picker); receive deliveries (good and faulty units), return to factory, record payments, close short, void a delivery |
| `/orders/new` | new social order: an order agreed on Instagram, Facebook, WhatsApp, TikTok or by phone; type what the customer paid and the rest goes to the courier; give a discount in % or rupees with a reason; or choose self pickup / own rider for no courier and no delivery fee; it counts towards the customer's membership by phone number, and an optional date of birth is saved |
| `/orders`, `/orders/:id` | Website and social orders and PR parcels, payment proof check, status, refunds, Nepal Can Move booking; add, change or remove a discount afterwards, with the money before and after and a history; comments to NCM staff, ready-written when they would collect the wrong amount |
| `/courier-cash` | cash on delivery money Nepal Can Move has collected; tick it off when it reaches the bank |
| `/returns` | refunds and replacements that still need something (money, or an old item to arrive), or all of them; the menu shows how many are open |
| `/returns/new?orderId=` / `?posSaleId=` | return or replace some items of a delivered order or counter sale; shows who pays how much, and saves the replacement as an order to pack and send |
| `/payment-settings` | upload and activate the payment QR; COD advance % |
| `/pos-sales`, `/pos-sales/:id` | POS sales log, split payments, offline sales needing review, adding a customer to a sale made without one, correcting a discount afterwards |
| `/add-past-sale` | record a forgotten in-store sale on the day it happened |
| `/customers`, `/customers/:id` | customer directory and membership |
| `/birthdays` | today's and upcoming birthdays (AD and BS) |
| `/membership-tiers` | tiers and their history |
| `/staff` | cashiers and admins |

## Layout

```text
src/
├── App.tsx            routes
├── components/        AdminLayout (sidebar shell)
├── pages/             one file per page
├── lib/               api.ts (fetch wrapper), auth-client.ts, catalog.ts, import-files.ts (reads the Excel file and photo folders in the browser)
└── types/admin.ts     API response types
public/templates/rogueon-products-template.xlsx   import template offered for download
```

## Order alerts

The bell in the top bar lists Website orders, payment screenshots to check, PR parcels, and what the courier did (delivered, came back, booking cancelled), one row per order. "Turn on
alerts" makes this device ring even when the app is closed (`src/lib/push.ts`, `pwa/sw.template.js`); it needs the built
app, not `pnpm dev`. On iPhone and iPad (iOS 16.4 or newer) alerts work only in the app added to the Home Screen.

## Installable app (PWA) and offline read-only mode

The built app installs as its own app (Chrome/Edge "Install", iOS/Android "Add to Home Screen").
`pwa.vite.ts` writes `dist/sw.js` on `pnpm build` from `pwa/sw.template.js`; there is no service worker in `pnpm dev`.

- The app (scripts, styles, everything in `public/` up to 1 MB) is saved on install, so it opens with no connection.
- Sales numbers and sales/order lists refresh every 10 seconds and whenever the app is opened (`src/lib/live.ts`).
- API reads are network-first and saved; offline, the saved copy is shown with a banner
  ("Offline · read-only", with how old it is, or that the screen was never opened on this device).
- Offline means the backend's `/api/v1/health` failed twice in a row (`src/lib/pwa.ts`, same as the POS).
  `navigator.onLine` and slow answers only trigger that check; while offline it asks again every 10 seconds.
- Offline the app is read-only: `apiRequest` refuses POST/PATCH/PUT/DELETE while the server cannot be reached,
  and React Query mutations fail at once instead of replaying later. Nothing is queued.
- Product photos are saved as they are viewed (up to 300).
- Signing in or out wipes the saved API data (shared devices).
- A new deploy shows "A new version is ready · Reload"; the app checks every 30 minutes and on return to the tab.
- `vercel.json` serves `sw.js` and the manifest uncached.

Dropdowns use `components/Select.tsx` (store-style list; a bottom sheet on phones) instead of `<select>`.
