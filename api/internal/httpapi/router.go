// Package httpapi exposes the services over HTTP. It only translates between
// HTTP and the domain packages; no business rules live here.
package httpapi

import (
	"net/http"

	"cakeshop/api/internal/auth"
	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/payments"
	"cakeshop/api/internal/platform/images"
)

// Deps are the services the router needs. Nil services simply leave their routes out,
// so tests and local runs can start with only what they need.
type Deps struct {
	Cakes          *cakes.Service
	Orders         *orders.Service
	Payments       payments.Gateway    // nil = payments off
	PaymentEvents  payments.EventStore // required with Payments
	Assistant      *chat.Assistant     // nil = 503 on /v1/chat
	Images         images.Uploader     // nil = 503 on image upload
	AuthMode       auth.Mode
	AllowedOrigins []string
	SiteURL        string // website origin, for the payment return URL
	PublicAPIURL   string // this API's public URL, for the payment webhook (optional)
}

// NewRouter wires all routes. Uses Go's standard library router (method + path patterns).
func NewRouter(d Deps) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	ch := cakeHandlers{svc: d.Cakes}
	mux.HandleFunc("GET /v1/cakes", ch.list)
	mux.HandleFunc("GET /v1/cakes/{id}", ch.get)
	mux.HandleFunc("GET /v1/cakes/{id}/quote", ch.quote)

	mux.HandleFunc("GET /v1/me", me)

	if d.Orders != nil {
		oh := orderHandlers{d: d}
		mux.HandleFunc("GET /v1/slots", oh.slots)
		mux.HandleFunc("POST /v1/orders", requireUser(oh.create))
		mux.HandleFunc("GET /v1/orders/{id}", requireUser(oh.get))
		mux.HandleFunc("POST /v1/orders/{id}/pay", requireUser(oh.pay))
		mux.HandleFunc("POST /v1/orders/{id}/cancel", requireUser(oh.cancel))
		mux.HandleFunc("GET /v1/me/orders", requireUser(oh.mine))
		mux.HandleFunc("POST /v1/webhooks/payments", oh.webhook)
		if _, fake := d.Payments.(payments.Fake); fake {
			mux.HandleFunc("POST /v1/dev/orders/{id}/simulate-payment", requireUser(oh.simulatePayment))
		}

		ah := adminHandlers{d: d}
		mux.HandleFunc("GET /v1/admin/cakes", requireAdmin(ah.listCakes))
		mux.HandleFunc("PUT /v1/admin/cakes/{id}", requireAdmin(ah.saveCake))
		mux.HandleFunc("DELETE /v1/admin/cakes/{id}", requireAdmin(ah.deleteCake))
		mux.HandleFunc("POST /v1/admin/cakes/{id}/image-upload-url", requireAdmin(ah.imageUploadURL))
		mux.HandleFunc("GET /v1/admin/orders", requireAdmin(ah.listOrders))
		mux.HandleFunc("PATCH /v1/admin/orders/{id}", requireAdmin(ah.setOrderStatus))
		mux.HandleFunc("GET /v1/admin/slots/{date}", requireAdmin(ah.getDay))
		mux.HandleFunc("PUT /v1/admin/slots/{date}", requireAdmin(ah.setDay))
	}

	cht := chatHandlers{a: d.Assistant}
	mux.HandleFunc("POST /v1/chat", cht.post)

	var h http.Handler = mux
	h = auth.Middleware(d.AuthMode)(h)
	h = cors(d.AllowedOrigins)(h)
	h = logRequests(h)
	h = recoverPanics(h)
	return h
}

// GET /v1/me
func me(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized", "please sign in")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id.Sub, "email": id.Email, "isAdmin": id.IsAdmin()})
}

func requireUser(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if _, ok := auth.FromContext(r.Context()); !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized", "please sign in")
			return
		}
		next(w, r)
	}
}

func requireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := auth.FromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized", "please sign in")
			return
		}
		if !id.IsAdmin() {
			writeError(w, http.StatusForbidden, "forbidden", "shop staff only")
			return
		}
		next(w, r)
	}
}
