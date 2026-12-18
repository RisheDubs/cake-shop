// Package store implements the repositories: Memory (local runs and tests, zero AWS setup)
// and Dynamo (the single DynamoDB table on AWS). Both satisfy the same interfaces.
package store

import (
	"sort"
	"sync"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/orders"
)

// Memory is a thread-safe in-memory repository.
type Memory struct {
	mu     sync.RWMutex
	cakes  map[string]cakes.Cake
	orders map[string]orders.Order
	days   map[string]orders.SlotDay
	events map[string]bool
	chats  map[string][]chat.Turn
}

// NewMemory creates a store pre-filled with the given cakes.
func NewMemory(seed []cakes.Cake) *Memory {
	m := &Memory{
		cakes:  make(map[string]cakes.Cake, len(seed)),
		orders: map[string]orders.Order{},
		days:   map[string]orders.SlotDay{},
		events: map[string]bool{},
		chats:  map[string][]chat.Turn{},
	}
	for _, c := range seed {
		m.cakes[c.ID] = c
	}
	return m
}

// ---------- cakes ----------

// ListCakes returns all cakes sorted by name.
func (m *Memory) ListCakes() ([]cakes.Cake, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]cakes.Cake, 0, len(m.cakes))
	for _, c := range m.cakes {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

// GetCake returns one cake or cakes.ErrNotFound.
func (m *Memory) GetCake(id string) (cakes.Cake, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	c, ok := m.cakes[id]
	if !ok {
		return cakes.Cake{}, cakes.ErrNotFound
	}
	return c, nil
}

// SaveCake creates or replaces a cake.
func (m *Memory) SaveCake(c cakes.Cake) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cakes[c.ID] = c
	return nil
}

// DeleteCake removes a cake.
func (m *Memory) DeleteCake(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.cakes[id]; !ok {
		return cakes.ErrNotFound
	}
	delete(m.cakes, id)
	return nil
}

// ---------- orders and slots ----------

// CreateOrder stores the order and books its slot atomically.
func (m *Memory) CreateOrder(o orders.Order, capacity int) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	d := m.day(o.Delivery.Date)
	if d.Blocked || d.Booked[o.Delivery.SlotID] >= capacity {
		return orders.ErrSlotFull
	}
	d.Booked[o.Delivery.SlotID]++
	m.days[d.Date] = d
	m.orders[o.ID] = o
	return nil
}

// GetOrder returns one order.
func (m *Memory) GetOrder(id string) (orders.Order, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	o, ok := m.orders[id]
	if !ok {
		return orders.Order{}, orders.ErrNotFound
	}
	return o, nil
}

// ListByCustomer returns a customer's orders, newest first.
func (m *Memory) ListByCustomer(customerID string) ([]orders.Order, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := []orders.Order{}
	for _, o := range m.orders {
		if o.CustomerID == customerID {
			out = append(out, o)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out, nil
}

// ListByDay returns orders delivering on a date, by slot then creation time.
func (m *Memory) ListByDay(date string) ([]orders.Order, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := []orders.Order{}
	for _, o := range m.orders {
		if o.Delivery.Date == date {
			out = append(out, o)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Delivery.SlotID != out[j].Delivery.SlotID {
			return out[i].Delivery.SlotID < out[j].Delivery.SlotID
		}
		return out[i].CreatedAt.Before(out[j].CreatedAt)
	})
	return out, nil
}

// UpdateOrder replaces an order if its status is still the expected one.
func (m *Memory) UpdateOrder(o orders.Order, expected orders.Status, releaseSlot bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cur, ok := m.orders[o.ID]
	if !ok {
		return orders.ErrNotFound
	}
	if cur.Status != expected {
		return orders.ErrConflict
	}
	m.orders[o.ID] = o
	if releaseSlot {
		d := m.day(o.Delivery.Date)
		if d.Booked[o.Delivery.SlotID] > 0 {
			d.Booked[o.Delivery.SlotID]--
		}
		m.days[d.Date] = d
	}
	return nil
}

// GetSlotDay returns a day's bookings and overrides.
func (m *Memory) GetSlotDay(date string) (orders.SlotDay, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	d, ok := m.days[date]
	if !ok {
		return orders.SlotDay{Date: date, Booked: map[string]int{}}, nil
	}
	cp := d
	cp.Booked = make(map[string]int, len(d.Booked))
	for k, v := range d.Booked {
		cp.Booked[k] = v
	}
	return cp, nil
}

// SetSlotDay sets the owner's overrides for a day.
func (m *Memory) SetSlotDay(date string, blocked *bool, capacity *int) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	d := m.day(date)
	if blocked != nil {
		d.Blocked = *blocked
	}
	if capacity != nil {
		d.Capacity = *capacity
	}
	m.days[date] = d
	return nil
}

// day returns the stored day (caller holds the lock).
func (m *Memory) day(date string) orders.SlotDay {
	d, ok := m.days[date]
	if !ok {
		d = orders.SlotDay{Date: date}
	}
	if d.Booked == nil {
		d.Booked = map[string]int{}
	}
	return d
}

// ---------- payment events ----------

// SeenEvent reports whether a webhook event was already processed.
func (m *Memory) SeenEvent(id string) (bool, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.events[id], nil
}

// RecordEvent marks a webhook event as processed.
func (m *Memory) RecordEvent(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.events[id] = true
	return nil
}

// ---------- chat history ----------

// LoadChat returns the last `limit` turns of a session (oldest first).
func (m *Memory) LoadChat(sessionID string, limit int) ([]chat.Turn, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	t := m.chats[sessionID]
	if len(t) > limit {
		t = t[len(t)-limit:]
	}
	return append([]chat.Turn(nil), t...), nil
}

// CountChat returns how many turns a session has.
func (m *Memory) CountChat(sessionID string) (int, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.chats[sessionID]), nil
}

// AppendChat adds turns to a session.
func (m *Memory) AppendChat(sessionID string, turns ...chat.Turn) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.chats[sessionID] = append(m.chats[sessionID], turns...)
	return nil
}
