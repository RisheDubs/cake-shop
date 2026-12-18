package auth

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func identityFor(mode Mode, header, value string) (Identity, bool) {
	var got Identity
	var ok bool
	h := Middleware(mode)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		got, ok = FromContext(r.Context())
	}))
	r := httptest.NewRequest("GET", "/", nil)
	if header != "" {
		r.Header.Set(header, value)
	}
	h.ServeHTTP(httptest.NewRecorder(), r)
	return got, ok
}

func TestDevTokens(t *testing.T) {
	id, ok := identityFor(ModeDev, "Authorization", "Bearer dev:Asha@Example.com")
	if !ok || id.Email != "asha@example.com" || id.IsAdmin() {
		t.Errorf("customer = %+v %v", id, ok)
	}
	id, ok = identityFor(ModeDev, "Authorization", "Bearer dev:owner@shop.in:admin")
	if !ok || !id.IsAdmin() {
		t.Errorf("admin = %+v %v", id, ok)
	}
	for _, v := range []string{"", "Bearer eyJhbGciOi...", "Bearer dev:", "Bearer dev:not-an-email"} {
		if _, ok := identityFor(ModeDev, "Authorization", v); ok {
			t.Errorf("%q accepted", v)
		}
	}
	// Dev tokens mean nothing in API Gateway mode.
	if _, ok := identityFor(ModeAPIGateway, "Authorization", "Bearer dev:owner@shop.in:admin"); ok {
		t.Error("dev token accepted in apigw mode")
	}
}

func TestAPIGatewayClaims(t *testing.T) {
	ctx := `{"authorizer":{"jwt":{"claims":{"sub":"abc-123","email":"Owner@Shop.in","cognito:groups":"[admin staff]"},"scopes":null}}}`
	id, ok := identityFor(ModeAPIGateway, "x-amzn-request-context", ctx)
	if !ok || id.Sub != "abc-123" || id.Email != "owner@shop.in" || !id.IsAdmin() {
		t.Errorf("identity = %+v %v", id, ok)
	}
	arr := `{"authorizer":{"jwt":{"claims":{"sub":"x","cognito:groups":["staff"]}}}}`
	if id, _ := identityFor(ModeAPIGateway, "x-amzn-request-context", arr); id.IsAdmin() {
		t.Error("staff treated as admin")
	}
	for _, v := range []string{`{}`, `{"authorizer":{}}`, `not json`} {
		if _, ok := identityFor(ModeAPIGateway, "x-amzn-request-context", v); ok {
			t.Errorf("%q accepted", v)
		}
	}
}
