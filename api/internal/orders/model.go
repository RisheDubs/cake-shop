package orders

import (
	"errors"
	"time"

	"cakeshop/api/internal/cakes"
)

// Errors the HTTP layer maps to status codes.
var (
	ErrNotFound  = errors.New("order not found")
	ErrInvalid   = errors.New("invalid order") // 400
	ErrSlotFull  = errors.New("that delivery slot is no longer available")
	ErrConflict  = errors.New("order changed meanwhile, try again") // optimistic-lock failure
	ErrForbidden = errors.New("not your order")
	ErrBadState  = errors.New("order cannot move to that status")
)

// Status is where an order is in its life.
type Status string

const (
	StatusPendingPayment Status = "pending_payment"
	StatusPaid           Status = "paid"
	StatusBaking         Status = "baking"
	StatusOutForDelivery Status = "out_for_delivery"
	StatusDelivered      Status = "delivered"
	StatusCancelled      Status = "cancelled"
	StatusRefunded       Status = "refunded"
)

// transitions is the single place that says which status changes are allowed.
var transitions = map[Status][]Status{
	StatusPendingPayment: {StatusPaid, StatusCancelled},
	StatusPaid:           {StatusBaking, StatusCancelled},
	StatusBaking:         {StatusOutForDelivery},
	StatusOutForDelivery: {StatusDelivered},
	StatusCancelled:      {StatusRefunded},
}

// CanMove reports whether an order may go from one status to another.
func CanMove(from, to Status) bool {
	for _, s := range transitions[from] {
		if s == to {
			return true
		}
	}
	return false
}

// ValidStatus reports whether s is a known status.
func ValidStatus(s Status) bool {
	switch s {
	case StatusPendingPayment, StatusPaid, StatusBaking, StatusOutForDelivery,
		StatusDelivered, StatusCancelled, StatusRefunded:
		return true
	}
	return false
}

// Line is one cake in an order. It is a snapshot: later menu edits do not change it.
type Line struct {
	CakeID        string      `json:"cakeId"`
	CakeName      string      `json:"cakeName"`
	SizeID        string      `json:"sizeId"`
	SizeLabel     string      `json:"sizeLabel"`
	UnitPrice     cakes.Money `json:"unitPrice"`
	Quantity      int         `json:"quantity"`
	LineTotal     cakes.Money `json:"lineTotal"`
	MessageOnCake string      `json:"messageOnCake"`
}

// Delivery is the chosen day and slot.
type Delivery struct {
	Date      string `json:"date"` // YYYY-MM-DD, IST
	SlotID    string `json:"slotId"`
	SlotLabel string `json:"slotLabel"`
}

// Customer is who receives the cake.
type Customer struct {
	Name  string `json:"name"`
	Phone string `json:"phone"`
	Email string `json:"email"`
}

// Address is the delivery address.
type Address struct {
	Line1   string `json:"line1"`
	Line2   string `json:"line2"`
	City    string `json:"city"`
	Pincode string `json:"pincode"`
}

// Payment is our record of the gateway side. Not shown to customers.
type Payment struct {
	Provider  string `json:"provider,omitempty"`
	Attempts  int    `json:"attempts,omitempty"`
	OrderRef  string `json:"orderRef,omitempty"`  // gateway order id of the latest attempt
	PaymentID string `json:"paymentId,omitempty"` // gateway payment id once paid
	PaidAt    string `json:"paidAt,omitempty"`
}

// Order is a customer's order.
type Order struct {
	ID          string      `json:"id"`
	CustomerID  string      `json:"-"` // Cognito sub; never sent to the browser
	Status      Status      `json:"status"`
	Items       []Line      `json:"items"`
	Subtotal    cakes.Money `json:"subtotal"`
	DeliveryFee cakes.Money `json:"deliveryFee"`
	Total       cakes.Money `json:"total"`
	Delivery    Delivery    `json:"delivery"`
	Customer    Customer    `json:"customer"`
	Address     Address     `json:"address"`
	Notes       string      `json:"notes"`
	Payment     Payment     `json:"-"`
	CreatedAt   time.Time   `json:"createdAt"`
	UpdatedAt   time.Time   `json:"updatedAt"`
}

// Stored is the order as persisted (includes the fields hidden from JSON responses).
type Stored struct {
	Order
	CustomerID string  `json:"customerId"`
	Payment    Payment `json:"payment"`
}

// ToStored / FromStored convert for the storage layer.
func (o Order) ToStored() Stored {
	return Stored{Order: o, CustomerID: o.CustomerID, Payment: o.Payment}
}

// FromStored restores hidden fields.
func FromStored(s Stored) Order {
	o := s.Order
	o.CustomerID = s.CustomerID
	o.Payment = s.Payment
	return o
}

// SlotDay is the stored state of one delivery day.
type SlotDay struct {
	Date     string         // YYYY-MM-DD
	Blocked  bool           // owner closed the whole day
	Capacity int            // orders per slot for this day; 0 = shop default
	Booked   map[string]int // slot id -> orders booked
}

// Repository is implemented by the storage layer.
type Repository interface {
	// CreateOrder stores a new order and books one place in its delivery slot in one
	// atomic step. It returns ErrSlotFull if the slot is full or the day is blocked.
	CreateOrder(o Order, slotCapacity int) error
	GetOrder(id string) (Order, error)
	ListByCustomer(customerID string) ([]Order, error) // newest first
	ListByDay(date string) ([]Order, error)            // by slot, then creation time
	// UpdateOrder replaces the order only if its stored status is still expected
	// (ErrConflict otherwise). releaseSlot gives its slot place back.
	UpdateOrder(o Order, expected Status, releaseSlot bool) error
	GetSlotDay(date string) (SlotDay, error) // zero value (no bookings) if never touched
	SetSlotDay(date string, blocked *bool, capacity *int) error
}
