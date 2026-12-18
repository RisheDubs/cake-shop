package httpapi_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"cakeshop/api/internal/auth"
	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/httpapi"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/payments"
	"cakeshop/api/internal/store"
)

func fullServer(t *testing.T) http.Handler {
	t.Helper()
	mem := store.NewMemory(store.SeedCakes())
	cs := cakes.NewService(mem)
	os := orders.NewService(mem, cs, orders.DefaultSettings())
	os.Now = func() time.Time { return time.Date(2026, 12, 18, 9, 0, 0, 0, orders.IST) }
	return httpapi.NewRouter(httpapi.Deps{
		Cakes: cs, Orders: os, Payments: payments.Fake{}, PaymentEvents: mem,
		AuthMode: auth.ModeDev, AllowedOrigins: []string{"http://localhost:3000"}, SiteURL: "http://localhost:3000",
	})
}

func call(t *testing.T, h http.Handler, method, path, token, body string) (int, map[string]any) {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

const orderBody = `{
  "items": [{"cakeId": "red-velvet", "sizeId": "8in", "quantity": 1, "messageOnCake": "Happy 30th"}],
  "delivery": {"date": "2026-12-20", "slotId": "16-18"},
  "customer": {"name": "Asha Rao", "phone": "9876543210"},
  "address": {"line1": "12, 4th Cross", "line2": "Indiranagar", "city": "Bengaluru", "pincode": "560038"}
}`

func TestOrderFlowEndToEnd(t *testing.T) {
	h := fullServer(t)
	asha := "dev:asha@example.com"
	owner := "dev:owner@shop.in:admin"

	if code, _ := call(t, h, "POST", "/v1/orders", "", orderBody); code != 401 {
		t.Fatalf("anonymous order: %d", code)
	}
	if code, body := call(t, h, "POST", "/v1/orders", asha, strings.Replace(orderBody, `"Asha Rao"`, `"Asha", "price": 1`, 1)); code != 400 {
		t.Fatalf("unknown field (a price) accepted: %d %v", code, body)
	}

	code, body := call(t, h, "POST", "/v1/orders", asha, orderBody)
	if code != 201 {
		t.Fatalf("create: %d %v", code, body)
	}
	order := body["order"].(map[string]any)
	id := order["id"].(string)
	if order["total"].(map[string]any)["amount"].(float64) != 140000 {
		t.Errorf("total = %v", order["total"])
	}
	if _, leaked := order["customerId"]; leaked {
		t.Error("customerId leaked to the browser")
	}
	pay := body["payment"].(map[string]any)
	if pay["environment"] != "fake" || pay["sessionId"] == "" {
		t.Errorf("payment = %v", pay)
	}

	if code, _ := call(t, h, "GET", "/v1/orders/"+id, "dev:bob@example.com", ""); code != 404 {
		t.Errorf("another customer can read the order: %d", code)
	}
	if code, _ := call(t, h, "GET", "/v1/admin/orders?date=2026-12-20", asha, ""); code != 403 {
		t.Errorf("customer reached admin: %d", code)
	}

	if code, body := call(t, h, "POST", "/v1/dev/orders/"+id+"/simulate-payment", asha, ""); code != 200 || body["status"] != "paid" {
		t.Fatalf("simulate payment: %d %v", code, body)
	}
	if code, body := call(t, h, "GET", "/v1/me/orders", asha, ""); code != 200 || len(body["orders"].([]any)) != 1 {
		t.Errorf("my orders: %d %v", code, body)
	}

	code, body = call(t, h, "GET", "/v1/admin/orders?date=2026-12-20", owner, "")
	if code != 200 || len(body["orders"].([]any)) != 1 {
		t.Fatalf("admin day list: %d %v", code, body)
	}
	if code, body := call(t, h, "PATCH", "/v1/admin/orders/"+id, owner, `{"status":"baking"}`); code != 200 || body["status"] != "baking" {
		t.Errorf("set baking: %d %v", code, body)
	}
	if code, _ := call(t, h, "PATCH", "/v1/admin/orders/"+id, owner, `{"status":"delivered"}`); code != 409 {
		t.Errorf("skipping out_for_delivery allowed: %d", code)
	}

	if code, body := call(t, h, "GET", "/v1/slots?date=2026-12-20&cake=red-velvet", "", ""); code != 200 {
		t.Errorf("slots: %d %v", code, body)
	}
	if code, body := call(t, h, "GET", "/v1/me", owner, ""); code != 200 || body["isAdmin"] != true {
		t.Errorf("me: %d %v", code, body)
	}
}

func TestAdminCakeEditUpdatesQuotes(t *testing.T) {
	h := fullServer(t)
	owner := "dev:owner@shop.in:admin"
	cake := `{"name":"Red Velvet","description":"Soft red velvet","occasions":["birthday"],"tags":[],
	  "ingredients":["flour"],"allergens":["gluten"],"imageUrl":"","leadTimeHours":24,"available":true,
	  "sizes":[{"id":"8in","label":"8 inch","serves":14,"price":{"amount":150000,"currency":"INR"}}]}`
	if code, body := call(t, h, "PUT", "/v1/admin/cakes/red-velvet", owner, cake); code != 200 {
		t.Fatalf("save: %d %v", code, body)
	}
	if code, body := call(t, h, "GET", "/v1/cakes/red-velvet/quote?size=8in&qty=1", "", ""); code != 200 ||
		body["total"].(map[string]any)["amount"].(float64) != 150000 {
		t.Errorf("quote after price change: %d %v", code, body)
	}
	if code, _ := call(t, h, "PUT", "/v1/admin/cakes/red-velvet", owner, strings.Replace(cake, "150000", "-5", 1)); code != 400 {
		t.Errorf("negative price accepted: %d", code)
	}
	if code, _ := call(t, h, "DELETE", "/v1/admin/cakes/nope", owner, ""); code != 404 {
		t.Errorf("delete unknown: %d", code)
	}
}

func TestChatOfflineWithoutModel(t *testing.T) {
	if code, body := call(t, fullServer(t), "POST", "/v1/chat", "", `{"message":"hi"}`); code != 503 {
		t.Errorf("chat without model: %d %v", code, body)
	}
}
