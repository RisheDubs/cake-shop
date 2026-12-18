package orders

import (
	"fmt"
	"time"
)

// IST is India Standard Time. India has no daylight saving, so a fixed zone is exact
// and does not depend on tzdata being present in the Lambda image.
var IST = time.FixedZone("IST", 5*3600+30*60)

// SlotDef is one delivery window the shop offers every day.
type SlotDef struct {
	ID    string // "16-18"
	Start string // "16:00"
	End   string // "18:00"
	Label string // "4 – 6 pm"
}

// DefaultSlots are the shop's daily delivery windows. Change here (or move to CONFIG
// in DynamoDB) when the client confirms their hours.
var DefaultSlots = []SlotDef{
	{ID: "10-12", Start: "10:00", End: "12:00", Label: "10 am – 12 pm"},
	{ID: "12-14", Start: "12:00", End: "14:00", Label: "12 – 2 pm"},
	{ID: "14-16", Start: "14:00", End: "16:00", Label: "2 – 4 pm"},
	{ID: "16-18", Start: "16:00", End: "18:00", Label: "4 – 6 pm"},
	{ID: "18-20", Start: "18:00", End: "20:00", Label: "6 – 8 pm"},
}

// Settings are the shop-wide slot rules.
type Settings struct {
	Slots           []SlotDef
	DefaultCapacity int // orders per slot
	MaxDaysAhead    int
}

// DefaultSettings: 5 slots a day, 4 orders each, bookable 30 days ahead.
func DefaultSettings() Settings {
	return Settings{Slots: DefaultSlots, DefaultCapacity: 4, MaxDaysAhead: 30}
}

// Slot is one window as the customer sees it for a given day.
type Slot struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	Start     string `json:"start"`
	End       string `json:"end"`
	Remaining int    `json:"remaining"`
	Available bool   `json:"available"`
	Reason    string `json:"reason"` // "", full, too_soon, blocked, past
}

// DaySlots is the answer to "when can you deliver on this day?".
type DaySlots struct {
	Date    string `json:"date"`
	Blocked bool   `json:"blocked"`
	Slots   []Slot `json:"slots"`
}

// AdminSlot adds the owner's numbers.
type AdminSlot struct {
	Slot
	Booked   int `json:"booked"`
	Capacity int `json:"capacity"`
}

// AdminDay is the owner's view of a day.
type AdminDay struct {
	Date     string      `json:"date"`
	Blocked  bool        `json:"blocked"`
	Capacity int         `json:"capacity"`
	Slots    []AdminSlot `json:"slots"`
}

// ParseDate checks a YYYY-MM-DD date and returns midnight IST.
func ParseDate(date string) (time.Time, error) {
	d, err := time.ParseInLocation("2006-01-02", date, IST)
	if err != nil {
		return time.Time{}, fmt.Errorf("%w: date must be YYYY-MM-DD", ErrInvalid)
	}
	return d, nil
}

// slotStart returns the moment a slot starts on a day.
func slotStart(day time.Time, s SlotDef) time.Time {
	t, _ := time.ParseInLocation("15:04", s.Start, IST)
	return time.Date(day.Year(), day.Month(), day.Day(), t.Hour(), t.Minute(), 0, 0, IST)
}

func (st Settings) slotByID(id string) (SlotDef, bool) {
	for _, s := range st.Slots {
		if s.ID == id {
			return s, true
		}
	}
	return SlotDef{}, false
}

// capacity is the per-slot capacity for a stored day.
func (st Settings) capacity(d SlotDay) int {
	if d.Capacity > 0 {
		return d.Capacity
	}
	return st.DefaultCapacity
}

// compute works out every slot of a day for a given lead time.
func (st Settings) compute(now time.Time, day time.Time, stored SlotDay, leadHours int) []AdminSlot {
	capacity := st.capacity(stored)
	earliest := now.Add(time.Duration(leadHours) * time.Hour)
	out := make([]AdminSlot, 0, len(st.Slots))
	for _, def := range st.Slots {
		start := slotStart(day, def)
		booked := stored.Booked[def.ID]
		remaining := max(capacity-booked, 0)
		s := AdminSlot{
			Slot: Slot{
				ID: def.ID, Label: def.Label, Start: def.Start, End: def.End,
				Remaining: remaining,
			},
			Booked: booked, Capacity: capacity,
		}
		switch {
		case !start.After(now):
			s.Reason = "past"
		case stored.Blocked:
			s.Reason = "blocked"
		case start.Before(earliest):
			s.Reason = "too_soon"
		case remaining == 0:
			s.Reason = "full"
		default:
			s.Available = true
		}
		out = append(out, s)
	}
	return out
}
