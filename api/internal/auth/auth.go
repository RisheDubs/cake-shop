// Package auth works out who is calling the API.
//
// On AWS, API Gateway's JWT authorizer has already verified the Cognito token before the
// request reaches Lambda. The AWS Lambda Web Adapter passes the verified claims to our
// net/http server in the x-amzn-request-context header (it always overwrites any value a
// client sends), so here we only read them; we never trust an unverified token.
//
// Locally there is no API Gateway, so AUTH_MODE=dev accepts "Bearer dev:<email>[:admin]".
// config.Load refuses dev mode outside APP_ENV=local.
package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
)

// Mode selects where identities come from.
type Mode string

const (
	ModeAPIGateway Mode = "apigw" // claims from the API Gateway JWT authorizer (AWS)
	ModeDev        Mode = "dev"   // "Bearer dev:<email>[:admin]" (local only)
)

// AdminGroup is the Cognito group for the shop owner and staff.
const AdminGroup = "admin"

// Identity is a signed-in user.
type Identity struct {
	Sub    string // stable user id (Cognito sub)
	Email  string
	Groups []string
}

// IsAdmin reports membership of the admin group.
func (i Identity) IsAdmin() bool {
	for _, g := range i.Groups {
		if g == AdminGroup {
			return true
		}
	}
	return false
}

type ctxKey struct{}

// FromContext returns the caller's identity, if any.
func FromContext(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(ctxKey{}).(Identity)
	return id, ok && id.Sub != ""
}

// WithIdentity stores an identity in a context (also handy in tests).
func WithIdentity(ctx context.Context, id Identity) context.Context {
	return context.WithValue(ctx, ctxKey{}, id)
}

// Middleware attaches the caller's identity (if any) to the request context.
// It never rejects a request; handlers decide what needs a user or an admin.
func Middleware(mode Mode) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var id Identity
			var ok bool
			switch mode {
			case ModeDev:
				id, ok = fromDevToken(r.Header.Get("Authorization"))
			case ModeAPIGateway:
				id, ok = fromRequestContext(r.Header.Get("x-amzn-request-context"))
			}
			if ok {
				r = r.WithContext(WithIdentity(r.Context(), id))
			}
			next.ServeHTTP(w, r)
		})
	}
}

func fromDevToken(header string) (Identity, bool) {
	tok, found := strings.CutPrefix(header, "Bearer dev:")
	if !found {
		return Identity{}, false
	}
	parts := strings.Split(tok, ":")
	email := strings.ToLower(strings.TrimSpace(parts[0]))
	if email == "" || !strings.Contains(email, "@") {
		return Identity{}, false
	}
	id := Identity{Sub: "dev-" + email, Email: email}
	if len(parts) > 1 && parts[1] == AdminGroup {
		id.Groups = []string{AdminGroup}
	}
	return id, true
}

// requestContext is the part of the API Gateway HTTP API (payload v2) request context we need.
type requestContext struct {
	Authorizer struct {
		JWT struct {
			Claims map[string]any `json:"claims"`
		} `json:"jwt"`
	} `json:"authorizer"`
}

func fromRequestContext(header string) (Identity, bool) {
	if header == "" {
		return Identity{}, false
	}
	var rc requestContext
	if err := json.Unmarshal([]byte(header), &rc); err != nil {
		return Identity{}, false
	}
	c := rc.Authorizer.JWT.Claims
	sub, _ := c["sub"].(string)
	if sub == "" {
		return Identity{}, false
	}
	email, _ := c["email"].(string)
	return Identity{Sub: sub, Email: strings.ToLower(email), Groups: parseGroups(c["cognito:groups"])}, true
}

// parseGroups handles both shapes API Gateway uses for cognito:groups:
// a JSON array, or a string like "[admin staff]".
func parseGroups(v any) []string {
	switch g := v.(type) {
	case []any:
		out := make([]string, 0, len(g))
		for _, x := range g {
			if s, ok := x.(string); ok {
				out = append(out, s)
			}
		}
		return out
	case string:
		g = strings.Trim(strings.TrimSpace(g), "[]")
		return strings.FieldsFunc(g, func(r rune) bool { return r == ' ' || r == ',' })
	}
	return nil
}
