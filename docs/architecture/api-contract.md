# API Contract (v1)

Base URL: `https://api.<domain>` (dev: the `ApiUrl` stack output; local: `http://localhost:8080`). JSON everywhere.
Auth: `Authorization: Bearer <Cognito ID token>`.

Local development only (`APP_ENV=local`, `AUTH_MODE=dev`): `Authorization: Bearer dev:<email>` acts as a signed-in
customer, `Bearer dev:<email>:admin` as the owner. The server refuses `AUTH_MODE=dev` in any other environment.

Money is always `{ "amount": <integer paise>, "currency": "INR" }` (`85000` = ₹850.00). Dates are `YYYY-MM-DD` in
India time (IST). Times are `HH:MM` 24-hour IST.

Status: ✅ built · 🔜 planned

## Public

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/health` | Liveness | ✅ |
| GET | `/v1/cakes?occasion=&tag=` | Menu, available cakes only | ✅ |
| GET | `/v1/cakes/{id}` | One cake: ingredients, allergens, sizes, prices | ✅ |
| GET | `/v1/cakes/{id}/quote?size=&qty=` | Server-side price | ✅ |
| GET | `/v1/slots?date=&cake=` | Delivery slots for a day, lead-time aware (`cake` optional, comma-separated ids allowed) | ✅ |
| POST | `/v1/chat` | AI assistant turn | ✅ |
| POST | `/v1/webhooks/payments` | Cashfree callback (signature verified) | ✅ |

## Customer (token required)

| Method | Path | Purpose | Status |
|---|---|---|---|
| POST | `/v1/orders` | Create order → returns payment session | ✅ |
| GET | `/v1/orders/{id}` | Order status (own orders only; admins see all) | ✅ |
| POST | `/v1/orders/{id}/pay` | New payment session for an unpaid order | ✅ |
| POST | `/v1/orders/{id}/cancel` | Cancel own order while unpaid | ✅ |
| GET | `/v1/me/orders` | Order history, newest first | ✅ |
| GET | `/v1/me` | Who am I: `{ "id", "email", "isAdmin" }` | ✅ |

## Admin (token + `admin` group)

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/v1/admin/cakes` | Every cake, including unavailable | ✅ |
| PUT | `/v1/admin/cakes/{id}` | Create or replace a cake (body = cake JSON) | ✅ |
| DELETE | `/v1/admin/cakes/{id}` | Remove a cake | ✅ |
| POST | `/v1/admin/cakes/{id}/image-upload-url` | Pre-signed S3 PUT `{ "uploadUrl", "imageUrl" }` | ✅ |
| GET | `/v1/admin/orders?date=` | Orders delivering on a day | ✅ |
| PATCH | `/v1/admin/orders/{id}` | Change status `{ "status": "baking" }` | ✅ |
| GET | `/v1/admin/slots/{date}` | Slots for a day with booked/capacity/blocked | ✅ |
| PUT | `/v1/admin/slots/{date}` | `{ "blocked": true }` or `{ "capacity": 6 }` | ✅ |

## Local / fake payments only

| Method | Path | Purpose |
|---|---|---|
| POST | `/v1/dev/orders/{id}/simulate-payment` | Only when `PAYMENTS_MODE=fake`: marks the order paid as if Cashfree's webhook arrived |

## Error shape (all endpoints)

```json
{ "error": { "code": "not_found", "message": "cake not found" } }
```

Codes: `bad_request` 400, `unauthorized` 401, `forbidden` 403, `not_found` 404, `unavailable` 409, `conflict` 409,
`rate_limited` 429, `internal` 500, `not_configured` 503.

## Shapes

### Cake

```json
{
  "id": "pistachio-rose",
  "name": "Pistachio Rose",
  "description": "Pistachio sponge, rose-water cream and crushed pistachios.",
  "occasions": ["diwali", "wedding", "birthday"],
  "tags": ["eggless"],
  "ingredients": ["flour", "pistachios", "rose water", "condensed milk", "cream", "sugar"],
  "allergens": ["gluten", "dairy", "nuts"],
  "sizes": [
    { "id": "6in", "label": "6 inch", "serves": 8, "price": { "amount": 110000, "currency": "INR" } }
  ],
  "imageUrl": "/images/pistachio-rose.jpg",
  "leadTimeHours": 48,
  "available": true
}
```

`GET /v1/cakes` → `{ "cakes": [Cake, ...] }`

### Quote

`GET /v1/cakes/red-velvet/quote?size=8in&qty=2` →

```json
{ "cakeId": "red-velvet", "cakeName": "Red Velvet",
  "size": { "id": "8in", "label": "8 inch", "serves": 14, "price": { "amount": 140000, "currency": "INR" } },
  "quantity": 2, "total": { "amount": 280000, "currency": "INR" } }
```

### Slots

`GET /v1/slots?date=2026-12-24&cake=pistachio-rose` →

```json
{
  "date": "2026-12-24",
  "blocked": false,
  "slots": [
    { "id": "10-12", "label": "10 am – 12 pm", "start": "10:00", "end": "12:00", "remaining": 3, "available": true,  "reason": "" },
    { "id": "12-14", "label": "12 – 2 pm",     "start": "12:00", "end": "14:00", "remaining": 0, "available": false, "reason": "full" }
  ]
}
```

`reason` is one of `""`, `full`, `too_soon` (inside the cake's lead time), `blocked` (owner closed the day), `past`.
Dates up to 30 days ahead are accepted.

### Create order

`POST /v1/orders`

```json
{
  "items": [
    { "cakeId": "pistachio-rose", "sizeId": "8in", "quantity": 1, "messageOnCake": "Happy Birthday Asha" }
  ],
  "delivery": { "date": "2026-12-24", "slotId": "16-18" },
  "customer": { "name": "Asha Rao", "phone": "9876543210" },
  "address": { "line1": "12, 4th Cross", "line2": "Indiranagar", "city": "Bengaluru", "pincode": "560038" },
  "notes": "Ring the bell twice"
}
```

The client never sends a price. Rules: 1–10 items, quantity 1–20, `messageOnCake` ≤ 40 chars, phone = 10 digits,
pincode = 6 digits. The slot must be available for every cake in the order (longest lead time wins).

→ `201`

```json
{
  "order": Order,
  "payment": { "provider": "cashfree", "environment": "sandbox", "sessionId": "session_abc…", "orderRef": "cs_8f3k2" }
}
```

`payment.environment` is `sandbox`, `production` or `fake`. With `fake`, the website shows a "Simulate payment" button
that calls `POST /v1/dev/orders/{id}/simulate-payment`. With `sandbox`/`production`, the website opens Cashfree
checkout (JS SDK `@cashfreepayments/cashfree-js`, `cashfree.checkout({ paymentSessionId, redirectTarget: "_self" })`).
Cashfree returns the customer to `<site>/order/?id=<orderId>`, which polls `GET /v1/orders/{id}` until the status leaves
`pending_payment`.

### Order

```json
{
  "id": "cs_8f3k2m9q",
  "status": "pending_payment",
  "items": [
    { "cakeId": "pistachio-rose", "cakeName": "Pistachio Rose", "sizeId": "8in", "sizeLabel": "8 inch",
      "unitPrice": { "amount": 160000, "currency": "INR" }, "quantity": 1,
      "lineTotal": { "amount": 160000, "currency": "INR" }, "messageOnCake": "Happy Birthday Asha" }
  ],
  "subtotal": { "amount": 160000, "currency": "INR" },
  "deliveryFee": { "amount": 0, "currency": "INR" },
  "total": { "amount": 160000, "currency": "INR" },
  "delivery": { "date": "2026-12-24", "slotId": "16-18", "slotLabel": "4 – 6 pm" },
  "customer": { "name": "Asha Rao", "phone": "9876543210", "email": "asha@example.com" },
  "address": { "line1": "12, 4th Cross", "line2": "Indiranagar", "city": "Bengaluru", "pincode": "560038" },
  "notes": "Ring the bell twice",
  "createdAt": "2026-12-18T10:15:00Z",
  "updatedAt": "2026-12-18T10:15:00Z"
}
```

Statuses: `pending_payment` → `paid` → `baking` → `out_for_delivery` → `delivered`; `cancelled` from
`pending_payment` or `paid`; `refunded` from `cancelled` (after a paid order). Cancelling releases the slot.

`GET /v1/me/orders` → `{ "orders": [Order, ...] }`. `GET /v1/admin/orders?date=` → `{ "orders": [Order, ...] }`.

### Chat

`POST /v1/chat` (token optional)

```json
{ "sessionId": "optional, returned by the first call", "message": "Eggless cake for 12 people on Thursday?" }
```

→

```json
{
  "sessionId": "c_2kd93…",
  "reply": "Our Pistachio Rose is eggless. The 8 inch serves 14 and costs ₹1,600 …",
  "suggestions": [
    { "cakeId": "pistachio-rose", "sizeId": "8in", "quantity": 1, "date": "2026-12-24", "slotId": "16-18",
      "messageOnCake": "", "total": { "amount": 160000, "currency": "INR" } }
  ]
}
```

`suggestions` (may be empty) are draft orders the assistant prepared with real prices. The website shows each as an
"Add to cart" card; the customer still checks out normally. The assistant never takes payment.
Limits: message ≤ 500 chars, 30 turns per session, history kept 30 days. If the AI is not configured the endpoint
returns `503 not_configured`.

### Admin: image upload

`POST /v1/admin/cakes/{id}/image-upload-url` with `{ "contentType": "image/jpeg" }` → `{ "uploadUrl": "https://…", "imageUrl": "https://<images-cdn>/cakes/<id>/<random>.jpg" }`.
PUT the file to `uploadUrl` with the same `Content-Type`, then save the cake with the returned `imageUrl`.

When the contract is final, generate `openapi.yaml` from it so web and mobile get typed clients.
