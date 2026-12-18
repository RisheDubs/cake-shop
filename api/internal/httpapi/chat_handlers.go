package httpapi

import (
	"net/http"

	"cakeshop/api/internal/chat"
)

type chatHandlers struct{ a *chat.Assistant }

// POST /v1/chat  {"sessionId":"…","message":"…"}
func (h chatHandlers) post(w http.ResponseWriter, r *http.Request) {
	if h.a == nil {
		writeError(w, http.StatusServiceUnavailable, "not_configured", "the assistant is offline right now")
		return
	}
	var body struct {
		SessionID string `json:"sessionId"`
		Message   string `json:"message"`
	}
	if err := readJSON(r, &body); err != nil {
		writeDomainError(w, r, err)
		return
	}
	reply, err := h.a.Reply(r.Context(), body.SessionID, body.Message)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, reply)
}
