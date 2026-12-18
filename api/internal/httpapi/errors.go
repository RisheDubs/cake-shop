package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/payments"
	"cakeshop/api/internal/platform/images"
)

// writeDomainError maps service errors to the API's error shape.
// Unknown errors are logged and returned as a generic 500.
func writeDomainError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, cakes.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "cake or size not found")
	case errors.Is(err, orders.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "order not found")
	case errors.Is(err, cakes.ErrUnavailable):
		writeError(w, http.StatusConflict, "unavailable", "this cake is not available right now")
	case errors.Is(err, orders.ErrSlotFull):
		writeError(w, http.StatusConflict, "unavailable", err.Error())
	case errors.Is(err, orders.ErrConflict), errors.Is(err, orders.ErrBadState):
		writeError(w, http.StatusConflict, "conflict", err.Error())
	case errors.Is(err, cakes.ErrInvalid), errors.Is(err, orders.ErrInvalid),
		errors.Is(err, chat.ErrInvalid), errors.Is(err, images.ErrBadType):
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
	case errors.Is(err, chat.ErrTooManyTurns):
		writeError(w, http.StatusTooManyRequests, "rate_limited", err.Error())
	case errors.Is(err, payments.ErrNotConfigured):
		writeError(w, http.StatusServiceUnavailable, "not_configured", err.Error())
	case isQuantityError(err):
		writeError(w, http.StatusBadRequest, "bad_request", err.Error())
	default:
		slog.Error("request failed", "err", err, "method", r.Method, "path", r.URL.Path)
		writeError(w, http.StatusInternalServerError, "internal", "something went wrong, please try again")
	}
}

// cakes.Service.Quote returns a plain error for a bad quantity.
func isQuantityError(err error) bool {
	return err != nil && err.Error() == "quantity must be between 1 and 20"
}

// readJSON decodes a small JSON body strictly.
func readJSON(r *http.Request, v any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 64<<10))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return fmt.Errorf("%w: invalid JSON body: %v", orders.ErrInvalid, err)
	}
	return nil
}
