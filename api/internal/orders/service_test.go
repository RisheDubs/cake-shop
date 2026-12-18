package orders_test

import (
	"errors"
	"testing"
	"time"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/store"
)

// now: Friday 18 Dec 2026, 09:00 in Bengaluru.
var now = time.Date(2026, 12, 18, 9, 0, 0, 0, orders.IST)

func newSvc(t *testing.T) (*orders.Service, *store.Memory) {
	t.Helper()
	mem := store.NewMemory(store.SeedCakes())
	svc := orders.NewService(mem, cakes.NewService(mem), orders.DefaultSettings())
	svc.Now = func() time.Time { return now }
	return svc, mem
}

func req(cake, size string, qty int, date, slot string) orders.CreateRequest {
	var r orders.CreateRequest
	r.Items = []orders.ItemRequest{{CakeID: cake, SizeID: size, Quantity: qty, MessageOnCake: "Happy Birthday"}}
	r.Delivery.Date, r.Delivery.SlotID = date, slot
	r.Customer.Name, r.Customer.Phone = "Asha Rao", "+91 98765 43210"
	r.Address = orders.Address{Line1: "12, 4th Cross", City: "Bengaluru", Pincode: "560038"}
	return r
}

var asha = orders.Who{ID: "sub-asha", Email: "asha@example.com"}

func slot(t *testing.T, d orders.DaySlots, id string) orders.Slot {
	t.Helper()
	for _, s := range d.Slots {
		if s.ID == id {
			return s
		}
	}
	t.Fatalf("slot %s missing", id)
	return orders.Slot{}
}

func TestSlotsRespectLeadTimeAndPast(t *testing.T) {
	svc, _ := newSvc(t)
	today, err := svc.AvailableSlots("2026-12-18", []string{"chocolate-truffle"}) // 24h notice
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range today.Slots {
		if s.Available {
			t.Errorf("slot %s available today despite 24h notice", s.ID)
		}
	}
	// Tomorrow 10:00 is only 25h away: fine for a 24h cake, too soon for a 48h cake.
	tmr, _ := svc.AvailableSlots("2026-12-19", []string{"chocolate-truffle"})
	if s := slot(t, tmr, "10-12"); !s.Available {
		t.Errorf("24h cake tomorrow 10-12: got %+v", s)
	}
	tmr48, _ := svc.AvailableSlots("2026-12-19", []string{"pistachio-rose"})
	if s := slot(t, tmr48, "10-12"); s.Available || s.Reason != "too_soon" {
		t.Errorf("48h cake tomorrow 10-12: got %+v", s)
	}
	// Any cake in the order: the longest notice wins.
	mixed, _ := svc.AvailableSlots("2026-12-19", []string{"chocolate-truffle", "pistachio-rose"})
	if s := slot(t, mixed, "10-12"); s.Reason != "too_soon" {
		t.Errorf("mixed order should use 48h: got %+v", s)
	}
}

func TestSlotDateRules(t *testing.T) {
	svc, _ := newSvc(t)
	for _, d := range []string{"2026-12-17", "2027-02-01", "18-12-2026", ""} {
		if _, err := svc.AvailableSlots(d, nil); !errors.Is(err, orders.ErrInvalid) {
			t.Errorf("date %q: err = %v, want ErrInvalid", d, err)
		}
	}
}

func TestCreatePricesOnServerAndBooksSlot(t *testing.T) {
	svc, _ := newSvc(t)
	o, err := svc.Create(asha, req("red-velvet", "8in", 2, "2026-12-20", "16-18"))
	if err != nil {
		t.Fatal(err)
	}
	if o.Total.Amount != 280000 || o.Items[0].UnitPrice.Amount != 140000 {
		t.Errorf("total = %d, unit = %d", o.Total.Amount, o.Items[0].UnitPrice.Amount)
	}
	if o.Status != orders.StatusPendingPayment || o.Customer.Phone != "9876543210" || o.Customer.Email != asha.Email {
		t.Errorf("order = %+v", o)
	}
	if o.Delivery.SlotLabel != "4 – 6 pm" {
		t.Errorf("slot label = %q", o.Delivery.SlotLabel)
	}
	day, _ := svc.AvailableSlots("2026-12-20", nil)
	if s := slot(t, day, "16-18"); s.Remaining != 3 {
		t.Errorf("remaining = %d, want 3", s.Remaining)
	}
}

func TestCreateRejectsBadInput(t *testing.T) {
	svc, _ := newSvc(t)
	cases := map[string]func(*orders.CreateRequest){
		"bad phone":    func(r *orders.CreateRequest) { r.Customer.Phone = "12345" },
		"bad pincode":  func(r *orders.CreateRequest) { r.Address.Pincode = "5600" },
		"no items":     func(r *orders.CreateRequest) { r.Items = nil },
		"unknown slot": func(r *orders.CreateRequest) { r.Delivery.SlotID = "23-24" },
		"long message": func(r *orders.CreateRequest) {
			r.Items[0].MessageOnCake = "This message is far too long to fit on any cake at all"
		},
		"too soon":        func(r *orders.CreateRequest) { r.Delivery.Date = "2026-12-18" },
		"missing name":    func(r *orders.CreateRequest) { r.Customer.Name = " " },
		"missing address": func(r *orders.CreateRequest) { r.Address.Line1 = "" },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			r := req("red-velvet", "8in", 1, "2026-12-20", "16-18")
			mutate(&r)
			_, err := svc.Create(asha, r)
			if !errors.Is(err, orders.ErrInvalid) && !errors.Is(err, orders.ErrSlotFull) {
				t.Errorf("err = %v, want a client error", err)
			}
		})
	}
	// Unavailable cake and unknown size come from the catalogue.
	if _, err := svc.Create(asha, req("mango-seasonal", "6in", 1, "2026-12-20", "16-18")); !errors.Is(err, cakes.ErrUnavailable) {
		t.Errorf("unavailable cake: err = %v", err)
	}
	if _, err := svc.Create(asha, req("red-velvet", "12in", 1, "2026-12-20", "16-18")); !errors.Is(err, cakes.ErrNotFound) {
		t.Errorf("unknown size: err = %v", err)
	}
}

func TestSlotCapacityAndBlockedDay(t *testing.T) {
	svc, _ := newSvc(t)
	one := 1
	if _, err := svc.SetDay("2026-12-21", nil, &one); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-21", "10-12")); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-21", "10-12")); !errors.Is(err, orders.ErrSlotFull) {
		t.Errorf("second order in a 1-capacity slot: err = %v", err)
	}
	yes := true
	if _, err := svc.SetDay("2026-12-22", &yes, nil); err != nil {
		t.Fatal(err)
	}
	day, _ := svc.AvailableSlots("2026-12-22", nil)
	if !day.Blocked || slot(t, day, "12-14").Reason != "blocked" {
		t.Errorf("blocked day = %+v", day)
	}
	if _, err := svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-22", "12-14")); !errors.Is(err, orders.ErrSlotFull) {
		t.Errorf("order on blocked day: err = %v", err)
	}
}

func TestCancelReleasesSlotAndOnlyOwnerSees(t *testing.T) {
	svc, _ := newSvc(t)
	o, err := svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-20", "10-12"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Get(o.ID, orders.Who{ID: "someone-else"}, false); !errors.Is(err, orders.ErrNotFound) {
		t.Errorf("other customer can see order: %v", err)
	}
	if _, err := svc.Get(o.ID, orders.Who{ID: "owner"}, true); err != nil {
		t.Errorf("admin cannot see order: %v", err)
	}
	if _, err := svc.Cancel(o.ID, asha); err != nil {
		t.Fatal(err)
	}
	day, _ := svc.AvailableSlots("2026-12-20", nil)
	if s := slot(t, day, "10-12"); s.Remaining != 4 {
		t.Errorf("remaining after cancel = %d, want 4", s.Remaining)
	}
}

func TestPaymentAndStatusMachine(t *testing.T) {
	svc, _ := newSvc(t)
	o, _ := svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-20", "10-12"))

	if _, err := svc.MarkPaid(o.ID, "pay_1", o.Total.Amount-100); !errors.Is(err, orders.ErrInvalid) {
		t.Errorf("wrong amount accepted: %v", err)
	}
	if _, err := svc.SetStatus(o.ID, orders.StatusBaking); !errors.Is(err, orders.ErrBadState) {
		t.Errorf("baking before payment: %v", err)
	}
	paid, err := svc.MarkPaid(o.ID, "pay_1", o.Total.Amount)
	if err != nil || paid.Status != orders.StatusPaid {
		t.Fatalf("mark paid: %v %v", paid.Status, err)
	}
	if again, err := svc.MarkPaid(o.ID, "pay_1", o.Total.Amount); err != nil || again.Status != orders.StatusPaid {
		t.Errorf("duplicate webhook should be a no-op: %v", err)
	}
	if _, err := svc.Cancel(o.ID, asha); !errors.Is(err, orders.ErrBadState) {
		t.Errorf("customer cancelled a paid order online: %v", err)
	}
	for _, s := range []orders.Status{orders.StatusBaking, orders.StatusOutForDelivery, orders.StatusDelivered} {
		if _, err := svc.SetStatus(o.ID, s); err != nil {
			t.Fatalf("-> %s: %v", s, err)
		}
	}
	if _, err := svc.SetStatus(o.ID, "eaten"); !errors.Is(err, orders.ErrInvalid) {
		t.Errorf("unknown status: %v", err)
	}
}

func TestListsAreScoped(t *testing.T) {
	svc, _ := newSvc(t)
	bob := orders.Who{ID: "sub-bob", Email: "bob@example.com"}
	_, _ = svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-20", "10-12"))
	_, _ = svc.Create(bob, req("red-velvet", "6in", 1, "2026-12-20", "12-14"))
	_, _ = svc.Create(asha, req("red-velvet", "6in", 1, "2026-12-21", "10-12"))
	mine, _ := svc.ListMine(asha)
	if len(mine) != 2 {
		t.Errorf("asha has %d orders, want 2", len(mine))
	}
	day, _ := svc.ListDay("2026-12-20")
	if len(day) != 2 || day[0].Delivery.SlotID != "10-12" {
		t.Errorf("day list = %d orders", len(day))
	}
}
