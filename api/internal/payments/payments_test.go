package payments

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestRupeesString(t *testing.T) {
	for paise, want := range map[int64]string{85000: "850.00", 5: "0.05", 160050: "1600.50", 0: "0.00"} {
		if got := RupeesString(paise); got != want {
			t.Errorf("RupeesString(%d) = %q, want %q", paise, got, want)
		}
	}
}

func TestParsePaise(t *testing.T) {
	for in, want := range map[string]int64{"850": 85000, "850.5": 85050, "850.50": 85050, "0.05": 5} {
		got, err := ParsePaise(in)
		if err != nil || got != want {
			t.Errorf("ParsePaise(%q) = %d, %v; want %d", in, got, err, want)
		}
	}
	for _, in := range []string{"", "abc", "1.234", "-5"} {
		if _, err := ParsePaise(in); err == nil {
			t.Errorf("ParsePaise(%q) accepted", in)
		}
	}
}

func TestRefRoundTrip(t *testing.T) {
	ref := Ref("cs_abc23", 2)
	if ref != "cs_abc23_2" || OrderIDFromRef(ref) != "cs_abc23" {
		t.Errorf("ref = %q -> %q", ref, OrderIDFromRef(ref))
	}
}

const body = `{"data":{"order":{"order_id":"cs_abc23_1","order_amount":1600.00,"order_currency":"INR"},` +
	`"payment":{"cf_payment_id":5114910123,"payment_status":"SUCCESS","payment_amount":1600.00}},` +
	`"event_time":"2026-12-18T10:00:00+05:30","type":"PAYMENT_SUCCESS_WEBHOOK"}`

func sign(secret, ts, b string) string {
	m := hmac.New(sha256.New, []byte(secret))
	m.Write([]byte(ts + b))
	return base64.StdEncoding.EncodeToString(m.Sum(nil))
}

func TestCashfreeWebhook(t *testing.T) {
	now := time.Date(2026, 12, 18, 4, 30, 0, 0, time.UTC)
	cf := NewCashfree("app", "secret", "sandbox", "")
	cf.Now = func() time.Time { return now }
	ts := strconv.FormatInt(now.Add(-time.Minute).UnixMilli(), 10)

	r := httptest.NewRequest("POST", "/v1/webhooks/payments", strings.NewReader(body))
	r.Header.Set("x-webhook-timestamp", ts)
	r.Header.Set("x-webhook-signature", sign("secret", ts, body))
	ev, err := cf.ParseWebhook(r, []byte(body))
	if err != nil {
		t.Fatal(err)
	}
	if !ev.Success || ev.OrderRef != "cs_abc23_1" || ev.PaymentID != "5114910123" || ev.AmountPaise != 160000 {
		t.Errorf("event = %+v", ev)
	}
	if ev.ID != "cashfree:PAYMENT_SUCCESS_WEBHOOK:5114910123" {
		t.Errorf("id = %q", ev.ID)
	}

	// Tampered body, wrong secret, missing headers and replays are all rejected.
	bad := []struct {
		name, ts, sig, body string
	}{
		{"tampered", ts, sign("secret", ts, body), strings.Replace(body, "1600.00", "1.00", 2)},
		{"wrong secret", ts, sign("other", ts, body), body},
		{"no signature", ts, "", body},
		{"replayed", strconv.FormatInt(now.Add(-time.Hour).UnixMilli(), 10), "", body},
	}
	for _, b := range bad {
		sig := b.sig
		if b.name == "replayed" {
			sig = sign("secret", b.ts, b.body)
		}
		r := httptest.NewRequest("POST", "/", strings.NewReader(b.body))
		r.Header.Set("x-webhook-timestamp", b.ts)
		r.Header.Set("x-webhook-signature", sig)
		if _, err := cf.ParseWebhook(r, []byte(b.body)); !errors.Is(err, ErrBadSignature) {
			t.Errorf("%s: err = %v, want ErrBadSignature", b.name, err)
		}
	}
}
