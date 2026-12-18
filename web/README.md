# Website

The customer website and owner dashboard for the cake shop: Next.js (App Router) + TypeScript + Tailwind CSS,
built as a **static export** (`out/`) and hosted on **AWS Amplify**. All data comes from the Go API
([`docs/architecture/api-contract.md`](../docs/architecture/api-contract.md)) and is fetched in the browser.
Design direction: **A, gallery-first** (big cake grid; hover or tap reveals ingredients, allergens, sizes and prices).

## Run it locally

You need Node 22+ and the Go API.

```bash
# 1. API (from the repo root) — in-memory data, dev logins, fake payments
cd api
cp .env.example .env            # APP_ENV=local AUTH_MODE=dev PAYMENTS_MODE=fake ALLOWED_ORIGINS=http://localhost:3000
go run ./cmd/server             # http://localhost:8080

# 2. Website
cd web
cp .env.example .env.local      # defaults point at http://localhost:8080 with dev sign-in
npm install
npm run dev                     # http://localhost:3000
```

With `AUTH_MODE=dev` the sign-in screen is just an email field and a "Sign in as shop owner" box. The token sent to
the API is the literal `dev:<email>` (or `dev:<email>:admin`). With `PAYMENTS_MODE=fake`, checkout shows
**Simulate payment (test mode)** instead of Cashfree.

```bash
npm run build    # static export to web/out/
npm run lint     # ESLint (next core-web-vitals + typescript)
```

## Environment variables

All are `NEXT_PUBLIC_*`, so they are baked into the JavaScript at **build** time (set them in Amplify before building).
See [`.env.example`](.env.example).

| Variable | Default | What it does |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8080` | Base URL of the Go API, no trailing slash. On AWS: the SAM stack's `ApiUrl` output. |
| `NEXT_PUBLIC_AUTH_MODE` | `dev` | `dev` = email-only dev logins (local API only). `cognito` = real sign up → email code → sign in. |
| `NEXT_PUBLIC_COGNITO_USER_POOL_ID` | | Stack output `UserPoolId` (region `ap-south-1`). Needed for `cognito`. |
| `NEXT_PUBLIC_COGNITO_CLIENT_ID` | | Stack output `UserPoolClientId` (app client without a secret). Needed for `cognito`. |
| `NEXT_PUBLIC_SHOP_NAME` | `The Cake Shop` | Name in the header, footer and page titles. |

In `cognito` mode the site uses `amazon-cognito-identity-js` v10 (SRP sign-in, email as username), sends the
**ID token** as `Authorization: Bearer <token>`, and refreshes it automatically. It also handles "set a new password"
(owner accounts created in the console) and "forgot password".

## Pages and the endpoints they use

| Page | What | API |
|---|---|---|
| `/` | Hero, menu gallery with occasion/tag chips, how it works, chat CTA | `GET /v1/cakes?occasion=&tag=` |
| `/cake/?id=` | Big image, size cards, quantity, message on cake (≤ 40), live price, add to cart | `GET /v1/cakes/{id}`, `GET /v1/cakes/{id}/quote` |
| `/cart/` | Lines, qty, remove, subtotal (re-priced by quotes, display only) | `GET /v1/cakes/{id}/quote` |
| `/checkout/` | Sign-in required. Contact, address, date (today…+30), slot chips, place order, payment step | `GET /v1/slots?date=&cake=`, `POST /v1/orders`, `POST /v1/dev/orders/{id}/simulate-payment` |
| `/order/?id=` | Summary + status timeline, polls every 3 s (~60 s) while unpaid, Pay now, Cancel. Cashfree's return URL. | `GET /v1/orders/{id}`, `POST …/pay`, `POST …/cancel` |
| `/account/` | Sign in / sign up, My orders, sign out, Owner dashboard link | `GET /v1/me`, `GET /v1/me/orders` |
| `/admin/` | Owner only: orders by day + status, day slots (close/open, capacity), cakes (on/off, prices in ₹, photo upload) | `/v1/admin/*` |
| every page | "Ask the baker" chat; suggestions become Add to cart cards | `POST /v1/chat` |

Pages use query strings (`/cake/?id=…`) instead of `[id]` routes because a static export can't pre-render unknown ids.
`trailingSlash: true` makes every page `…/index.html`, so any static host serves `/order/?id=…` without rewrite rules.

## Code map

```
web/
├── app/                  pages (each page.tsx is a thin wrapper around a client view)
├── components/
│   ├── sections/         HOME PAGE SECTIONS — Hero, MenuGallery, HowItWorks, AskTheBaker, Footer (swappable)
│   ├── CakeCard.tsx      gallery card with the hover / tap / focus reveal panel
│   ├── CakeArt.tsx       illustrated SVG cake, colours derived from the cake id/name (photo fallback)
│   ├── CakeImage.tsx     photo on top of CakeArt; falls back when missing or broken
│   ├── ChatWidget.tsx    floating "Ask the baker" panel
│   └── …
├── lib/
│   ├── api.ts            typed API client (mirrors the contract; money = integer paise)
│   ├── auth.ts           dev / Cognito sign-in, getToken(), useAuth()
│   ├── cart.ts           cart in localStorage (+ preferred delivery from the chat)
│   ├── payments.ts       Cashfree checkout (sandbox / production)
│   └── format.ts         ₹ formatting (Intl en-IN), IST dates
└── app/globals.css       DESIGN TOKENS: colours, fonts, radius, shadows (one place)
```

## Design, photos and GetLayers

- **Tokens in one place.** Colours (cream, cocoa, raspberry, rose, pistachio…), radius and shadows are CSS variables at
  the top of `app/globals.css`, exposed to Tailwind as `bg-cream`, `text-cocoa`, `bg-raspberry`, `font-display` etc.
  Fonts are Fraunces (headings) and DM Sans (body), loaded with `next/font` in `app/layout.tsx`.
- **Swappable sections (GetLayers).** Each home-page section is its own component in `components/sections/`, and
  `app/page.tsx` just stacks them. To try a GetLayers section or background: generate it, paste it into the matching
  component (e.g. replace `Hero.tsx`), and map its colours to the tokens above instead of hard-coded hex values. Keep
  the data logic in `MenuGallery.tsx` (it calls the API and renders `CakeCard`s) and change only its markup.
- **Cake photos.** There are no photos yet, so every cake shows an illustrated SVG whose colours follow the cake
  (chocolate → browns, red velvet → red + cream, pistachio → green + rose, mango → yellow…). Real photos: either put
  `web/public/images/<file>.jpg` matching the cake's `imageUrl`, or upload in **/admin → Cakes & prices → New photo**
  (pre-signed S3 upload; the cake's `imageUrl` becomes the CloudFront URL). Square, ≥ 1200 px, JPEG/WebP works best.
- Mobile-first, AA contrast, visible focus rings, labelled inputs, `prefers-reduced-motion` respected.
- Copy in the hero, "how it works" and footer is placeholder marketing text: replace it with the client's own words.

## Deploy on AWS Amplify

1. Amplify console → **Create app** → connect the GitHub repo and branch (`develop` for dev, `main` for prod).
2. It's a monorepo: tick **"My app is a monorepo"** and set the app root to **`web`**. Amplify picks up
   [`amplify.yml`](amplify.yml) (build `npm ci && npm run build`, output directory **`out`**). This is a static site:
   if Amplify asks, choose static hosting, not SSR / "Next.js - SSR".
3. **Environment variables** (Hosting → Environment variables): `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_AUTH_MODE=cognito`,
   `NEXT_PUBLIC_COGNITO_USER_POOL_ID`, `NEXT_PUBLIC_COGNITO_CLIENT_ID` (from the SAM stack outputs). Redeploy after changes.
4. Add the Amplify URL (and later the custom domain) to the API's `AllowedOrigins` parameter (CORS for the API **and**
   the images bucket, for photo uploads), then redeploy the stack.
5. Cashfree: the API sends customers back to `<site>/order/?id=<orderId>`, which matches the static export, so no
   rewrite is needed. `<site>` is the **first** origin in the stack's `AllowedOrigins`, so list the Amplify URL first.
6. Optional rewrite for unknown paths: source `/<*>`, target `/404.html`, type `404 (Rewrite)`.
