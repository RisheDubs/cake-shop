package orders

import (
	"crypto/rand"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"cakeshop/api/internal/cakes"
)

// Service holds the order rules. Handlers and the AI assistant call it; never the repository.
type Service struct {
	repo     Repository
	cakes    *cakes.Service
	settings Settings
	Now      func() time.Time // replaceable in tests
}

// NewService builds the order service.
func NewService(repo Repository, cakeSvc *cakes.Service, st Settings) *Service {
	return &Service{repo: repo, cakes: cakeSvc, settings: st, Now: time.Now}
}

// Settings returns the slot rules in use.
func (s *Service) Settings() Settings { return s.settings }

// ---------- Slots ----------

// AvailableSlots tells a customer which slots can deliver these cakes on a date.
// cakeIDs may be empty (then no lead time applies beyond "not in the past").
func (s *Service) AvailableSlots(date string, cakeIDs []string) (DaySlots, error) {
	day, err := s.checkDate(date)
	if err != nil {
		return DaySlots{}, err
	}
	lead, err := s.leadTime(cakeIDs)
	if err != nil {
		return DaySlots{}, err
	}
	stored, err := s.repo.GetSlotDay(date)
	if err != nil {
		return DaySlots{}, err
	}
	all := s.settings.compute(s.Now(), day, stored, lead)
	out := DaySlots{Date: date, Blocked: stored.Blocked, Slots: make([]Slot, len(all))}
	for i, a := range all {
		out.Slots[i] = a.Slot
	}
	return out, nil
}

// AdminDay is the owner's view of a day's slots.
func (s *Service) AdminDay(date string) (AdminDay, error) {
	day, err := ParseDate(date)
	if err != nil {
		return AdminDay{}, err
	}
	stored, err := s.repo.GetSlotDay(date)
	if err != nil {
		return AdminDay{}, err
	}
	return AdminDay{
		Date: date, Blocked: stored.Blocked, Capacity: s.settings.capacity(stored),
		Slots: s.settings.compute(s.Now(), day, stored, 0),
	}, nil
}

// SetDay lets the owner block/unblock a day or change its per-slot capacity.
func (s *Service) SetDay(date string, blocked *bool, capacity *int) (AdminDay, error) {
	if _, err := ParseDate(date); err != nil {
		return AdminDay{}, err
	}
	if blocked == nil && capacity == nil {
		return AdminDay{}, fmt.Errorf("%w: send blocked and/or capacity", ErrInvalid)
	}
	if capacity != nil && (*capacity < 0 || *capacity > 100) {
		return AdminDay{}, fmt.Errorf("%w: capacity must be between 0 and 100 (0 = shop default)", ErrInvalid)
	}
	if err := s.repo.SetSlotDay(date, blocked, capacity); err != nil {
		return AdminDay{}, err
	}
	return s.AdminDay(date)
}

func (s *Service) checkDate(date string) (time.Time, error) {
	day, err := ParseDate(date)
	if err != nil {
		return time.Time{}, err
	}
	now := s.Now().In(IST)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, IST)
	if day.Before(today) {
		return time.Time{}, fmt.Errorf("%w: date is in the past", ErrInvalid)
	}
	if day.After(today.AddDate(0, 0, s.settings.MaxDaysAhead)) {
		return time.Time{}, fmt.Errorf("%w: we take orders up to %d days ahead", ErrInvalid, s.settings.MaxDaysAhead)
	}
	return day, nil
}

// leadTime is the longest notice any of the cakes needs.
func (s *Service) leadTime(cakeIDs []string) (int, error) {
	lead := 0
	for _, id := range cakeIDs {
		c, err := s.cakes.Get(id)
		if err != nil {
			return 0, err
		}
		lead = max(lead, c.LeadTimeHours)
	}
	return lead, nil
}

// ---------- Create ----------

// ItemRequest is one cake the customer wants.
type ItemRequest struct {
	CakeID        string `json:"cakeId"`
	SizeID        string `json:"sizeId"`
	Quantity      int    `json:"quantity"`
	MessageOnCake string `json:"messageOnCake"`
}

// CreateRequest is the body of POST /v1/orders. There is deliberately no price in it.
type CreateRequest struct {
	Items    []ItemRequest `json:"items"`
	Delivery struct {
		Date   string `json:"date"`
		SlotID string `json:"slotId"`
	} `json:"delivery"`
	Customer struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
	} `json:"customer"`
	Address Address `json:"address"`
	Notes   string  `json:"notes"`
}

// Who is the signed-in customer placing the order.
type Who struct {
	ID    string // Cognito sub
	Email string
}

var (
	phoneRe   = regexp.MustCompile(`^[6-9][0-9]{9}$`)
	pincodeRe = regexp.MustCompile(`^[1-9][0-9]{5}$`)
)

// Create prices the order on the server, checks the slot and stores it as pending_payment.
func (s *Service) Create(who Who, req CreateRequest) (Order, error) {
	bad := func(format string, a ...any) error {
		return fmt.Errorf("%w: "+format, append([]any{ErrInvalid}, a...)...)
	}
	if who.ID == "" {
		return Order{}, bad("missing customer")
	}
	if len(req.Items) == 0 || len(req.Items) > 10 {
		return Order{}, bad("an order needs 1 to 10 items")
	}
	name := strings.TrimSpace(req.Customer.Name)
	phone := normalizePhone(req.Customer.Phone)
	if name == "" || utf8.RuneCountInString(name) > 80 {
		return Order{}, bad("name is required (max 80 characters)")
	}
	if !phoneRe.MatchString(phone) {
		return Order{}, bad("phone must be a 10-digit Indian mobile number")
	}
	addr := Address{
		Line1: strings.TrimSpace(req.Address.Line1), Line2: strings.TrimSpace(req.Address.Line2),
		City: strings.TrimSpace(req.Address.City), Pincode: strings.TrimSpace(req.Address.Pincode),
	}
	if addr.Line1 == "" || addr.City == "" {
		return Order{}, bad("address line 1 and city are required")
	}
	if utf8.RuneCountInString(addr.Line1+addr.Line2+addr.City) > 300 {
		return Order{}, bad("address is too long")
	}
	if !pincodeRe.MatchString(addr.Pincode) {
		return Order{}, bad("pincode must be 6 digits")
	}
	notes := strings.TrimSpace(req.Notes)
	if utf8.RuneCountInString(notes) > 300 {
		return Order{}, bad("notes are too long (max 300 characters)")
	}

	// Price every line from the catalogue. The client never sends a price.
	lines := make([]Line, 0, len(req.Items))
	ids := make([]string, 0, len(req.Items))
	var subtotal int64
	for _, it := range req.Items {
		msg := strings.TrimSpace(it.MessageOnCake)
		if utf8.RuneCountInString(msg) > 40 {
			return Order{}, bad("message on cake is too long (max 40 characters)")
		}
		q, err := s.cakes.Quote(it.CakeID, it.SizeID, it.Quantity)
		if err != nil {
			return Order{}, err
		}
		lines = append(lines, Line{
			CakeID: q.CakeID, CakeName: q.CakeName, SizeID: q.Size.ID, SizeLabel: q.Size.Label,
			UnitPrice: q.Size.Price, Quantity: q.Quantity, LineTotal: q.Total, MessageOnCake: msg,
		})
		ids = append(ids, q.CakeID)
		subtotal += q.Total.Amount
	}

	// The slot must be open for every cake in the order.
	day, err := s.AvailableSlots(req.Delivery.Date, ids)
	if err != nil {
		return Order{}, err
	}
	var chosen *Slot
	for i := range day.Slots {
		if day.Slots[i].ID == req.Delivery.SlotID {
			chosen = &day.Slots[i]
		}
	}
	if chosen == nil {
		return Order{}, bad("unknown delivery slot %q", req.Delivery.SlotID)
	}
	if !chosen.Available {
		if chosen.Reason == "too_soon" {
			return Order{}, bad("that slot is too soon for these cakes; pick a later time")
		}
		return Order{}, ErrSlotFull
	}

	stored, err := s.repo.GetSlotDay(req.Delivery.Date)
	if err != nil {
		return Order{}, err
	}
	now := s.Now().UTC()
	o := Order{
		ID:          NewID("cs_"),
		CustomerID:  who.ID,
		Status:      StatusPendingPayment,
		Items:       lines,
		Subtotal:    cakes.Money{Amount: subtotal, Currency: "INR"},
		DeliveryFee: cakes.Money{Amount: 0, Currency: "INR"},
		Total:       cakes.Money{Amount: subtotal, Currency: "INR"},
		Delivery:    Delivery{Date: req.Delivery.Date, SlotID: chosen.ID, SlotLabel: chosen.Label},
		Customer:    Customer{Name: name, Phone: phone, Email: who.Email},
		Address:     addr,
		Notes:       notes,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := s.repo.CreateOrder(o, s.settings.capacity(stored)); err != nil {
		return Order{}, err
	}
	return o, nil
}

func normalizePhone(p string) string {
	p = strings.NewReplacer(" ", "", "-", "", "(", "", ")", "").Replace(strings.TrimSpace(p))
	p = strings.TrimPrefix(p, "+91")
	if len(p) == 11 && strings.HasPrefix(p, "0") {
		p = p[1:]
	}
	return p
}

// ---------- Read ----------

// Get returns an order the caller may see: their own, or any for admins.
func (s *Service) Get(id string, who Who, isAdmin bool) (Order, error) {
	o, err := s.repo.GetOrder(id)
	if err != nil {
		return Order{}, err
	}
	if !isAdmin && o.CustomerID != who.ID {
		return Order{}, ErrNotFound // do not reveal that the id exists
	}
	return o, nil
}

// GetInternal returns any order (payments, webhooks).
func (s *Service) GetInternal(id string) (Order, error) { return s.repo.GetOrder(id) }

// ListMine is the customer's order history.
func (s *Service) ListMine(who Who) ([]Order, error) { return s.repo.ListByCustomer(who.ID) }

// ListDay is the owner's list for a delivery day.
func (s *Service) ListDay(date string) ([]Order, error) {
	if _, err := ParseDate(date); err != nil {
		return nil, err
	}
	return s.repo.ListByDay(date)
}

// ---------- Status changes ----------

// SetStatus is the owner moving an order along (baking, out for delivery ...).
func (s *Service) SetStatus(id string, to Status) (Order, error) {
	if !ValidStatus(to) {
		return Order{}, fmt.Errorf("%w: unknown status %q", ErrInvalid, to)
	}
	o, err := s.repo.GetOrder(id)
	if err != nil {
		return Order{}, err
	}
	return s.move(o, to)
}

// Cancel is the customer cancelling their own unpaid order.
func (s *Service) Cancel(id string, who Who) (Order, error) {
	o, err := s.Get(id, who, false)
	if err != nil {
		return Order{}, err
	}
	if o.Status != StatusPendingPayment {
		return Order{}, fmt.Errorf("%w: only unpaid orders can be cancelled online; please call the shop", ErrBadState)
	}
	return s.move(o, StatusCancelled)
}

// RecordPaymentAttempt stores the gateway reference of a new payment attempt.
func (s *Service) RecordPaymentAttempt(o Order, provider, ref string) (Order, error) {
	if o.Status != StatusPendingPayment {
		return Order{}, fmt.Errorf("%w: order is %s", ErrBadState, o.Status)
	}
	expected := o.Status
	o.Payment.Provider = provider
	o.Payment.Attempts++
	o.Payment.OrderRef = ref
	o.UpdatedAt = s.Now().UTC()
	if err := s.repo.UpdateOrder(o, expected, false); err != nil {
		return Order{}, err
	}
	return o, nil
}

// MarkPaid is called when the gateway confirms payment. Safe to call twice.
// amountPaise must match the order total, otherwise the payment is rejected.
func (s *Service) MarkPaid(id, paymentID string, amountPaise int64) (Order, error) {
	o, err := s.repo.GetOrder(id)
	if err != nil {
		return Order{}, err
	}
	if o.Status != StatusPendingPayment {
		if o.Payment.PaymentID == paymentID && paymentID != "" {
			return o, nil // duplicate delivery of the same payment
		}
		if o.Status == StatusPaid || o.Status == StatusBaking || o.Status == StatusOutForDelivery || o.Status == StatusDelivered {
			return o, nil // already paid by an earlier attempt
		}
		return Order{}, fmt.Errorf("%w: payment for a %s order (needs manual refund)", ErrBadState, o.Status)
	}
	if amountPaise != o.Total.Amount {
		return Order{}, fmt.Errorf("%w: paid %d but order total is %d", ErrInvalid, amountPaise, o.Total.Amount)
	}
	o.Payment.PaymentID = paymentID
	o.Payment.PaidAt = s.Now().UTC().Format(time.RFC3339)
	return s.move(o, StatusPaid)
}

func (s *Service) move(o Order, to Status) (Order, error) {
	if !CanMove(o.Status, to) {
		return Order{}, fmt.Errorf("%w: %s → %s", ErrBadState, o.Status, to)
	}
	from := o.Status
	o.Status = to
	o.UpdatedAt = s.Now().UTC()
	release := to == StatusCancelled
	if err := s.repo.UpdateOrder(o, from, release); err != nil {
		return Order{}, err
	}
	return o, nil
}

// ---------- ids ----------

const idAlphabet = "23456789abcdefghjkmnpqrstuvwxyz" // no 0/1/i/l/o: easy to read on a phone call

// NewID returns prefix + 10 random readable characters.
func NewID(prefix string) string {
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		panic(err) // crypto/rand never fails on supported platforms
	}
	for i := range b {
		b[i] = idAlphabet[int(b[i])%len(idAlphabet)]
	}
	return prefix + string(b)
}

// IsClientError reports whether err is the caller's fault (maps to 4xx).
func IsClientError(err error) bool {
	return errors.Is(err, ErrInvalid) || errors.Is(err, ErrBadState) || errors.Is(err, ErrSlotFull)
}
