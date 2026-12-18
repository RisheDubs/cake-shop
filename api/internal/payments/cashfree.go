package payments

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Cashfree talks to Cashfree Payment Gateway (PG) REST API. See ADR 0008.
type Cashfree struct {
	AppID      string
	SecretKey  string
	Production bool
	APIVersion string // pinned, e.g. "2023-08-01"
	HTTP       *http.Client
	// MaxWebhookAge rejects replayed webhooks older than this (0 = 15 minutes).
	MaxWebhookAge time.Duration
	Now           func() time.Time
}

// NewCashfree builds a client. env is "sandbox" or "production".
func NewCashfree(appID, secret, env, apiVersion string) *Cashfree {
	if apiVersion == "" {
		apiVersion = "2023-08-01"
	}
	return &Cashfree{
		AppID: appID, SecretKey: secret, Production: env == "production", APIVersion: apiVersion,
		HTTP: &http.Client{Timeout: 8 * time.Second}, Now: time.Now,
	}
}

// Name is the provider name stored on orders.
func (c *Cashfree) Name() string { return "cashfree" }

func (c *Cashfree) baseURL() string {
	if c.Production {
		return "https://api.cashfree.com/pg"
	}
	return "https://sandbox.cashfree.com/pg"
}

func (c *Cashfree) env() string {
	if c.Production {
		return "production"
	}
	return "sandbox"
}

// cashfree's customer_id allows alphanumerics, '_' and '-' only.
var cfIDUnsafe = regexp.MustCompile(`[^A-Za-z0-9_-]`)

// CreateSession calls Cashfree "Create Order" and returns its payment_session_id.
func (c *Cashfree) CreateSession(ctx context.Context, r Request) (Session, error) {
	custID := cfIDUnsafe.ReplaceAllString(r.CustomerID, "_")
	if len(custID) > 50 {
		custID = custID[:50]
	}
	body := map[string]any{
		"order_id":       r.OrderRef,
		"order_amount":   json.Number(RupeesString(r.AmountPaise)),
		"order_currency": "INR",
		"customer_details": map[string]any{
			"customer_id":    custID,
			"customer_name":  r.CustomerName,
			"customer_email": r.CustomerEmail,
			"customer_phone": r.CustomerPhone,
		},
		"order_meta": map[string]any{"return_url": r.ReturnURL},
	}
	if r.NotifyURL != "" {
		body["order_meta"].(map[string]any)["notify_url"] = r.NotifyURL
	}
	buf, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL()+"/orders", bytes.NewReader(buf))
	if err != nil {
		return Session{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-version", c.APIVersion)
	req.Header.Set("x-client-id", c.AppID)
	req.Header.Set("x-client-secret", c.SecretKey)
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return Session{}, fmt.Errorf("cashfree create order: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 300 {
		var e struct {
			Message string `json:"message"`
			Code    string `json:"code"`
		}
		_ = json.Unmarshal(raw, &e)
		return Session{}, fmt.Errorf("cashfree create order: HTTP %d %s %s", resp.StatusCode, e.Code, e.Message)
	}
	var out struct {
		OrderID          string `json:"order_id"`
		PaymentSessionID string `json:"payment_session_id"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || out.PaymentSessionID == "" {
		return Session{}, fmt.Errorf("cashfree create order: unexpected response")
	}
	return Session{Provider: c.Name(), Environment: c.env(), SessionID: out.PaymentSessionID, OrderRef: r.OrderRef}, nil
}

// Verify checks x-webhook-signature = Base64(HMAC-SHA256(timestamp + rawBody, secretKey)).
func (c *Cashfree) Verify(timestamp, signature string, rawBody []byte) bool {
	if timestamp == "" || signature == "" {
		return false
	}
	mac := hmac.New(sha256.New, []byte(c.SecretKey))
	mac.Write([]byte(timestamp))
	mac.Write(rawBody)
	want := base64.StdEncoding.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(want), []byte(signature))
}

// ParseWebhook verifies and decodes a Cashfree payment webhook (2023-08-01 shape).
func (c *Cashfree) ParseWebhook(r *http.Request, body []byte) (Event, error) {
	ts := r.Header.Get("x-webhook-timestamp")
	if !c.Verify(ts, r.Header.Get("x-webhook-signature"), body) {
		return Event{}, ErrBadSignature
	}
	if err := c.checkAge(ts); err != nil {
		return Event{}, err
	}
	var p struct {
		Type string `json:"type"`
		Data struct {
			Order struct {
				OrderID     string      `json:"order_id"`
				OrderAmount json.Number `json:"order_amount"`
			} `json:"order"`
			Payment struct {
				CfPaymentID   json.RawMessage `json:"cf_payment_id"`
				PaymentStatus string          `json:"payment_status"`
				PaymentAmount json.Number     `json:"payment_amount"`
			} `json:"payment"`
		} `json:"data"`
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.UseNumber()
	if err := dec.Decode(&p); err != nil {
		return Event{}, fmt.Errorf("decode webhook: %w", err)
	}
	payID := strings.Trim(string(p.Data.Payment.CfPaymentID), `"`)
	amount := p.Data.Payment.PaymentAmount
	if amount == "" {
		amount = p.Data.Order.OrderAmount
	}
	var paise int64
	if amount != "" {
		v, err := ParsePaise(amount.String())
		if err != nil {
			return Event{}, err
		}
		paise = v
	}
	ev := Event{
		Type:        p.Type,
		OrderRef:    p.Data.Order.OrderID,
		PaymentID:   payID,
		AmountPaise: paise,
		Success:     p.Type == "PAYMENT_SUCCESS_WEBHOOK" && strings.EqualFold(p.Data.Payment.PaymentStatus, "SUCCESS"),
	}
	ev.ID = "cashfree:" + p.Type + ":" + payID
	if payID == "" {
		ev.ID = "cashfree:" + p.Type + ":" + ev.OrderRef + ":" + ts
	}
	return ev, nil
}

// checkAge rejects webhooks whose timestamp (ms since epoch) is far from now (replay guard).
func (c *Cashfree) checkAge(ts string) error {
	ms, err := strconv.ParseInt(ts, 10, 64)
	if err != nil {
		return nil // unknown format: the signature already covers it
	}
	maxAge := c.MaxWebhookAge
	if maxAge == 0 {
		maxAge = 15 * time.Minute
	}
	age := c.Now().Sub(time.UnixMilli(ms))
	if age > maxAge || age < -5*time.Minute {
		return fmt.Errorf("%w: timestamp too old", ErrBadSignature)
	}
	return nil
}
