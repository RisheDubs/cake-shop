package httpapi

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"cakeshop/api/internal/auth"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/payments"
)

type orderHandlers struct{ d Deps }

func who(r *http.Request) (orders.Who, bool) {
	id, _ := auth.FromContext(r.Context())
	return orders.Who{ID: id.Sub, Email: id.Email}, id.IsAdmin()
}

// GET /v1/slots?date=2026-12-24&cake=pistachio-rose,red-velvet
func (h orderHandlers) slots(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var ids []string
	for _, id := range strings.Split(q.Get("cake"), ",") {
		if id = strings.TrimSpace(id); id != "" {
			ids = append(ids, id)
		}
	}
	day, err := h.d.Orders.AvailableSlots(q.Get("date"), ids)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, day)
}

type orderWithPayment struct {
	Order   orders.Order      `json:"order"`
	Payment *payments.Session `json:"payment"`
}

// POST /v1/orders
func (h orderHandlers) create(w http.ResponseWriter, r *http.Request) {
	var req orders.CreateRequest
	if err := readJSON(r, &req); err != nil {
		writeDomainError(w, r, err)
		return
	}
	u, _ := who(r)
	o, err := h.d.Orders.Create(u, req)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	o, sess := h.startPayment(r, o)
	writeJSON(w, http.StatusCreated, orderWithPayment{Order: o, Payment: sess})
}

// startPayment opens a gateway session. A gateway failure does not lose the order:
// it stays pending_payment and the customer can retry with POST /v1/orders/{id}/pay.
func (h orderHandlers) startPayment(r *http.Request, o orders.Order) (orders.Order, *payments.Session) {
	if h.d.Payments == nil {
		return o, nil
	}
	ref := payments.Ref(o.ID, o.Payment.Attempts+1)
	updated, err := h.d.Orders.RecordPaymentAttempt(o, h.d.Payments.Name(), ref)
	if err != nil {
		slog.Error("record payment attempt", "err", err, "order", o.ID)
		return o, nil
	}
	notify := ""
	if strings.HasPrefix(h.d.PublicAPIURL, "https://") {
		notify = strings.TrimRight(h.d.PublicAPIURL, "/") + "/v1/webhooks/payments"
	}
	sess, err := h.d.Payments.CreateSession(r.Context(), payments.Request{
		OrderRef:      ref,
		AmountPaise:   o.Total.Amount,
		CustomerID:    o.CustomerID,
		CustomerName:  o.Customer.Name,
		CustomerEmail: o.Customer.Email,
		CustomerPhone: o.Customer.Phone,
		ReturnURL:     strings.TrimRight(h.d.SiteURL, "/") + "/order/?id=" + o.ID, // static export serves /order/index.html
		NotifyURL:     notify,
	})
	if err != nil {
		slog.Error("payment session failed", "err", err, "order", o.ID)
		return updated, nil
	}
	return updated, &sess
}

// GET /v1/orders/{id}
func (h orderHandlers) get(w http.ResponseWriter, r *http.Request) {
	u, admin := who(r)
	o, err := h.d.Orders.Get(r.PathValue("id"), u, admin)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, o)
}

// POST /v1/orders/{id}/pay
func (h orderHandlers) pay(w http.ResponseWriter, r *http.Request) {
	if h.d.Payments == nil {
		writeDomainError(w, r, payments.ErrNotConfigured)
		return
	}
	u, _ := who(r)
	o, err := h.d.Orders.Get(r.PathValue("id"), u, false)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	if o.Status != orders.StatusPendingPayment {
		writeError(w, http.StatusConflict, "conflict", "this order is already "+string(o.Status))
		return
	}
	o, sess := h.startPayment(r, o)
	if sess == nil {
		writeError(w, http.StatusBadGateway, "internal", "could not start the payment, please try again")
		return
	}
	writeJSON(w, http.StatusOK, orderWithPayment{Order: o, Payment: sess})
}

// POST /v1/orders/{id}/cancel
func (h orderHandlers) cancel(w http.ResponseWriter, r *http.Request) {
	u, _ := who(r)
	o, err := h.d.Orders.Cancel(r.PathValue("id"), u)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, o)
}

// GET /v1/me/orders
func (h orderHandlers) mine(w http.ResponseWriter, r *http.Request) {
	u, _ := who(r)
	list, err := h.d.Orders.ListMine(u)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"orders": list})
}

// POST /v1/webhooks/payments
//
// Returns 2xx for anything we will never be able to process (so the gateway stops
// retrying) and 5xx only for temporary failures (so it retries).
func (h orderHandlers) webhook(w http.ResponseWriter, r *http.Request) {
	if h.d.Payments == nil || h.d.PaymentEvents == nil {
		writeDomainError(w, r, payments.ErrNotConfigured)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 256<<10))
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "could not read body")
		return
	}
	ev, err := h.d.Payments.ParseWebhook(r, body)
	if errors.Is(err, payments.ErrBadSignature) {
		slog.Warn("webhook rejected", "err", err)
		writeError(w, http.StatusUnauthorized, "unauthorized", "bad signature")
		return
	}
	if err != nil {
		slog.Warn("webhook unreadable", "err", err)
		writeError(w, http.StatusBadRequest, "bad_request", "unreadable webhook")
		return
	}
	seen, err := h.d.PaymentEvents.SeenEvent(ev.ID)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	if seen {
		writeJSON(w, http.StatusOK, map[string]string{"status": "duplicate"})
		return
	}
	if ev.Success {
		orderID := payments.OrderIDFromRef(ev.OrderRef)
		_, err := h.d.Orders.MarkPaid(orderID, ev.PaymentID, ev.AmountPaise)
		switch {
		case err == nil:
			slog.Info("order paid", "order", orderID, "payment", ev.PaymentID)
		case errors.Is(err, orders.ErrNotFound), orders.IsClientError(err):
			// Not retryable: needs a human (e.g. paid after cancelling, amount mismatch).
			slog.Error("PAYMENT NEEDS ATTENTION", "err", err, "order", orderID, "payment", ev.PaymentID)
		default:
			writeDomainError(w, r, err) // temporary: let the gateway retry
			return
		}
	} else {
		slog.Info("payment event", "type", ev.Type, "ref", ev.OrderRef)
	}
	if err := h.d.PaymentEvents.RecordEvent(ev.ID); err != nil {
		slog.Error("record payment event", "err", err) // MarkPaid is idempotent anyway
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// POST /v1/dev/orders/{id}/simulate-payment (PAYMENTS_MODE=fake only)
func (h orderHandlers) simulatePayment(w http.ResponseWriter, r *http.Request) {
	u, admin := who(r)
	o, err := h.d.Orders.Get(r.PathValue("id"), u, admin)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	o, err = h.d.Orders.MarkPaid(o.ID, "fake_"+o.ID, o.Total.Amount)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, o)
}
