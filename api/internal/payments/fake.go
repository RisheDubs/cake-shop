package payments

import (
	"context"
	"errors"
	"net/http"
)

// Fake is a gateway for local demos (PAYMENTS_MODE=fake). Payment is completed by
// POST /v1/dev/orders/{id}/simulate-payment instead of a webhook. Never used on AWS.
type Fake struct{}

// Name is the provider name stored on orders.
func (Fake) Name() string { return "fake" }

// CreateSession returns a dummy session.
func (Fake) CreateSession(_ context.Context, r Request) (Session, error) {
	return Session{Provider: "fake", Environment: "fake", SessionID: "fake_" + r.OrderRef, OrderRef: r.OrderRef}, nil
}

// ParseWebhook always refuses: the fake gateway has no webhooks.
func (Fake) ParseWebhook(*http.Request, []byte) (Event, error) {
	return Event{}, errors.New("fake gateway has no webhooks")
}
