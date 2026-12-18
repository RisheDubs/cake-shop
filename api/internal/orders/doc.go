// Package orders handles delivery slots and the order lifecycle.
//
//   - Slot rules: daily capacity per slot, blocked dates set by the owner, and each
//     cake's LeadTimeHours (a 48h cake ordered today cannot be delivered tomorrow).
//   - Order states: pending_payment -> paid -> baking -> out_for_delivery -> delivered
//     (plus cancelled / refunded). Transitions are validated in one place (CanMove).
//   - Prices are re-quoted from cakes.Service at checkout; the client never sends a price.
//   - Each order stores a snapshot of cake name, size and price so later menu edits
//     do not change historical orders.
//   - Booking a slot and storing the order happen in one atomic step (no double booking).
package orders
