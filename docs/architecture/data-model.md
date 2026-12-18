# Data Model (DynamoDB single table)

Table `cakeshop-<stage>`, on-demand billing, keys `PK` (partition) and `SK` (sort), two indexes `GSI1` (`GSI1PK`, `GSI1SK`) and `GSI2` (`GSI2PK`, `GSI2SK`), TTL attribute `ttl`.

Every item stores the Go struct as JSON in a `data` attribute next to its keys. Attributes used in conditions (`status`, `booked`, `blocked`, `capacity`) are also top-level.

Why one table: every screen needs one fast query, and at 100 customers everything fits easily. Learn the access patterns first, then the keys follow.

## Items

| Entity | PK | SK | GSI1PK | GSI1SK | Notes |
|---|---|---|---|---|---|
| Cake | `CAKE#<cakeId>` | `META` | `CATALOG` | `<sortOrder>#<name>` | name, description, ingredients, allergens, tags, occasions, imageKey, leadTimeHours, available |
| Cake size | `CAKE#<cakeId>` | `SIZE#<sizeId>` | | | label, serves, priceAmount, currency |
| Customer | `CUST#<cognitoSub>` | `PROFILE` | | | name, phone, default address |
| Order | `ORDER#<orderId>` | `META` | `CUST#<cognitoSub>` | `ORDER#<createdAt>` | status, lines (snapshot: cake name, size label, unit price, qty, message), totals, slot, address, payment ref. Also `GSI2PK = DAY#<yyyy-mm-dd>`, `GSI2SK = <slotId>#<createdAt>#<orderId>` for the owner's day view |
| Slot booking | `SLOTDAY#<yyyy-mm-dd>` | `SLOT#<slotId>` | | | `booked` (atomic counter) |
| Slot day overrides | `SLOTDAY#<yyyy-mm-dd>` | `DAY` | | | `blocked` flag, `capacity` per slot (0 = shop default) |
| Settings | `CONFIG` | `SHOP` | | | opening hours, default capacity, delivery zones and fees |
| Chat message | `CHAT#<sessionId>` | `MSG#<timestamp>` | | | role, content, tool calls; `ttl` = +30 days |
| Payment event | `PAYEVT#<gatewayEventId>` | `META` | | | stored first → makes webhooks idempotent; `ttl` = +90 days |

## Access patterns

| # | Need | How |
|---|---|---|
| 1 | Menu (all cakes) | Query `GSI1PK = CATALOG` |
| 2 | One cake with sizes | Query `PK = CAKE#id` (META + SIZE# items) |
| 3 | Customer's orders | Query `GSI1PK = CUST#sub`, newest first |
| 4 | One order with lines | Query `PK = ORDER#id` |
| 5 | Owner: orders for a day | Query `GSI2PK = DAY#date` |
| 6 | Slots for a day | Query `PK = SLOTDAY#date` |
| 7 | Book a slot safely | One `TransactWriteItems`: put order (`attribute_not_exists`), `ADD booked 1` if `booked < capacity`, condition check that the day is not blocked (no double booking) |
| 8 | Chat history | Query `PK = CHAT#session`, last N |
| 9 | Webhook seen before? | `GetItem PAYEVT#id` before processing, `PutItem` after (marking paid is idempotent too) |

## Money

All amounts are integers in paise (`85000` = ₹850.00). Never floats.
