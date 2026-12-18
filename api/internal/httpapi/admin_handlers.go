package httpapi

import (
	"net/http"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/orders"
)

type adminHandlers struct{ d Deps }

// GET /v1/admin/cakes
func (h adminHandlers) listCakes(w http.ResponseWriter, r *http.Request) {
	list, err := h.d.Cakes.ListAll()
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"cakes": list})
}

// PUT /v1/admin/cakes/{id}
func (h adminHandlers) saveCake(w http.ResponseWriter, r *http.Request) {
	var c cakes.Cake
	if err := readJSON(r, &c); err != nil {
		writeDomainError(w, r, err)
		return
	}
	saved, err := h.d.Cakes.Save(r.PathValue("id"), c)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

// DELETE /v1/admin/cakes/{id}
func (h adminHandlers) deleteCake(w http.ResponseWriter, r *http.Request) {
	if err := h.d.Cakes.Delete(r.PathValue("id")); err != nil {
		writeDomainError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// POST /v1/admin/cakes/{id}/image-upload-url  {"contentType":"image/jpeg"}
func (h adminHandlers) imageUploadURL(w http.ResponseWriter, r *http.Request) {
	if h.d.Images == nil {
		writeError(w, http.StatusServiceUnavailable, "not_configured", "photo uploads are not configured")
		return
	}
	var body struct {
		ContentType string `json:"contentType"`
	}
	if err := readJSON(r, &body); err != nil {
		writeDomainError(w, r, err)
		return
	}
	id := r.PathValue("id")
	if _, err := h.d.Cakes.Get(id); err != nil {
		writeDomainError(w, r, err)
		return
	}
	upload, image, err := h.d.Images.UploadURL(r.Context(), id, body.ContentType)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"uploadUrl": upload, "imageUrl": image})
}

// GET /v1/admin/orders?date=2026-12-24
func (h adminHandlers) listOrders(w http.ResponseWriter, r *http.Request) {
	list, err := h.d.Orders.ListDay(r.URL.Query().Get("date"))
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"orders": list})
}

// PATCH /v1/admin/orders/{id}  {"status":"baking"}
func (h adminHandlers) setOrderStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Status orders.Status `json:"status"`
	}
	if err := readJSON(r, &body); err != nil {
		writeDomainError(w, r, err)
		return
	}
	o, err := h.d.Orders.SetStatus(r.PathValue("id"), body.Status)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, o)
}

// GET /v1/admin/slots/{date}
func (h adminHandlers) getDay(w http.ResponseWriter, r *http.Request) {
	day, err := h.d.Orders.AdminDay(r.PathValue("date"))
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, day)
}

// PUT /v1/admin/slots/{date}  {"blocked":true} and/or {"capacity":6}
func (h adminHandlers) setDay(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Blocked  *bool `json:"blocked"`
		Capacity *int  `json:"capacity"`
	}
	if err := readJSON(r, &body); err != nil {
		writeDomainError(w, r, err)
		return
	}
	day, err := h.d.Orders.SetDay(r.PathValue("date"), body.Blocked, body.Capacity)
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, day)
}
