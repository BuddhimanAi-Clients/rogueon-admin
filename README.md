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
| `/` | dashboard: Website vs POS sales, low stock |
| `/products`, `/products/:id` | products, variants, photos by colour, member-discount switch |
| `/products/import` | bulk import from the Excel template plus photo folders (PNG only), with a step-by-step guide |
| `/offers`, `/offers/new`, `/offers/:id` | sales: percentage, all / category / chosen products, schedule (Nepal time), colours, live preview, pause and end |
| `/categories` | category tree and category photos |
| `/stock` | search all variants by name, category, colour, size or SKU; restock, recount from a shelf count; searchable inventory audit log |
| `/purchasing` | warehouse purchasing: overview, purchase orders, suppliers, returns to factory, supplier payments |
| `/purchasing/orders/new`, `/purchasing/orders/:id`, `/purchasing/orders/:id/edit` | raise an order with a colour × size grid; receive deliveries (good and faulty units), return to factory, record payments, close short, void a delivery |
| `/orders`, `/orders/:id` | Website orders, payment proof check, status, refunds, Nepal Can Move booking |
| `/payment-settings` | upload and activate the payment QR; COD advance % |
| `/pos-sales`, `/pos-sales/:id` | POS sales log, split payments, offline sales needing review |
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
