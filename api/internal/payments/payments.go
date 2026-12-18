package payments

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
)

// ErrBadSignature means a webhook did not come from the gateway.
var ErrBadSignature = errors.New("webhook signature invalid")

// ErrNotConfigured means no gateway is set up (PAYMENTS_MODE=off).
var ErrNotConfigured = errors.New("payments are not configured")

// Request is what we ask the gateway to collect.
type Request struct {
	OrderRef      string // our reference for this attempt, e.g. cs_ab12cd34ef_1
	AmountPaise   int64
	CustomerID    string
	CustomerName  string
	CustomerEmail string
	CustomerPhone string
	ReturnURL     string // where the browser goes after paying
	NotifyURL     string // webhook URL (optional; can also be set in the Cashfree dashboard)
}

// Session is what the website needs to open checkout.
type Session struct {
	Provider    string `json:"provider"`    // "cashfree" or "fake"
	Environment string `json:"environment"` // "sandbox", "production" or "fake"
	SessionID   string `json:"sessionId"`
	OrderRef    string `json:"orderRef"`
}

// Event is a verified webhook.
type Event struct {
	ID          string // unique per delivery-worthy event (for idempotency)
	Type        string
	OrderRef    string
	PaymentID   string
	AmountPaise int64
	Success     bool
}

// Gateway is a payment provider. Everything provider-specific stays behind it.
type Gateway interface {
	Name() string
	CreateSession(ctx context.Context, r Request) (Session, error)
	ParseWebhook(r *http.Request, body []byte) (Event, error)
}

// EventStore makes webhook handling idempotent (DynamoDB: PK PAYEVT#<id>, 90-day TTL).
type EventStore interface {
	SeenEvent(id string) (bool, error)
	RecordEvent(id string) error
}

// Ref builds the gateway order reference for an attempt. Cashfree order ids must be
// unique per payment attempt, so a retry gets a new suffix.
func Ref(orderID string, attempt int) string { return fmt.Sprintf("%s_%d", orderID, attempt) }

// OrderIDFromRef strips the attempt suffix.
func OrderIDFromRef(ref string) string {
	if i := strings.LastIndex(ref, "_"); i > 0 {
		return ref[:i]
	}
	return ref
}

// RupeesString converts paise to the decimal string gateways expect: 85000 -> "850.00".
// Integer maths only; no floats anywhere in money handling.
func RupeesString(paise int64) string {
	sign := ""
	if paise < 0 {
		sign, paise = "-", -paise
	}
	return fmt.Sprintf("%s%d.%02d", sign, paise/100, paise%100)
}

// ParsePaise converts a decimal rupee amount ("850", "850.5", "850.50") to paise.
func ParsePaise(s string) (int64, error) {
	s = strings.TrimSpace(s)
	whole, frac, _ := strings.Cut(s, ".")
	if whole == "" || len(frac) > 2 {
		return 0, fmt.Errorf("bad amount %q", s)
	}
	for len(frac) < 2 {
		frac += "0"
	}
	var w, f int64
	if _, err := fmt.Sscanf(whole, "%d", &w); err != nil {
		return 0, fmt.Errorf("bad amount %q", s)
	}
	if _, err := fmt.Sscanf(frac, "%d", &f); err != nil {
		return 0, fmt.Errorf("bad amount %q", s)
	}
	if w < 0 {
		return 0, fmt.Errorf("bad amount %q", s)
	}
	return w*100 + f, nil
}
