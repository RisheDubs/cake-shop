package cakes

import (
	"fmt"
	"regexp"
	"strings"
)

// sizeID allows ids like "6in", "8in", "2tier", "1kg".
var sizeID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,19}$`)

// ListAll returns every cake, including unavailable ones (owner view).
func (s *Service) ListAll() ([]Cake, error) {
	return s.repo.ListCakes()
}

// Save validates and stores a cake (create or replace). The id in the path wins.
func (s *Service) Save(id string, c Cake) (Cake, error) {
	c.ID = id
	c = c.normalize()
	if err := c.Validate(); err != nil {
		return Cake{}, err
	}
	if err := s.repo.SaveCake(c); err != nil {
		return Cake{}, err
	}
	return c, nil
}

// Delete removes a cake from the menu. Existing orders keep their own snapshot.
func (s *Service) Delete(id string) error {
	return s.repo.DeleteCake(id)
}

func (c Cake) normalize() Cake {
	c.Name = strings.TrimSpace(c.Name)
	c.Description = strings.TrimSpace(c.Description)
	c.Occasions = cleanList(c.Occasions)
	c.Tags = cleanList(c.Tags)
	c.Allergens = cleanList(c.Allergens)
	ing := make([]string, 0, len(c.Ingredients))
	for _, s := range c.Ingredients {
		if s = strings.TrimSpace(s); s != "" {
			ing = append(ing, s)
		}
	}
	c.Ingredients = ing
	for i := range c.Sizes {
		c.Sizes[i].ID = strings.TrimSpace(c.Sizes[i].ID)
		c.Sizes[i].Label = strings.TrimSpace(c.Sizes[i].Label)
		if c.Sizes[i].Price.Currency == "" {
			c.Sizes[i].Price.Currency = "INR"
		}
	}
	return c
}

func cleanList(in []string) []string {
	out := make([]string, 0, len(in))
	for _, s := range in {
		if s = strings.ToLower(strings.TrimSpace(s)); s != "" {
			out = append(out, s)
		}
	}
	return out
}

// Validate reports the first rule a cake breaks, wrapped in ErrInvalid.
func (c Cake) Validate() error {
	bad := func(format string, a ...any) error {
		return fmt.Errorf("%w: "+format, append([]any{ErrInvalid}, a...)...)
	}
	if !slug.MatchString(c.ID) {
		return bad("id %q must be lowercase letters, digits or '-', max 30", c.ID)
	}
	if c.Name == "" || len(c.Name) > 80 {
		return bad("name is required (max 80 characters)")
	}
	if len(c.Description) > 500 {
		return bad("description is too long (max 500 characters)")
	}
	for _, list := range [][]string{c.Occasions, c.Tags} {
		for _, s := range list {
			if !slug.MatchString(s) {
				return bad("occasion/tag %q must be lowercase letters, digits or '-'", s)
			}
		}
	}
	if c.LeadTimeHours < 0 || c.LeadTimeHours > 14*24 {
		return bad("leadTimeHours must be between 0 and 336")
	}
	if len(c.Sizes) == 0 {
		return bad("a cake needs at least one size")
	}
	seen := map[string]bool{}
	for _, sz := range c.Sizes {
		if !sizeID.MatchString(sz.ID) {
			return bad("size id %q must be letters, digits or '-'", sz.ID)
		}
		if seen[sz.ID] {
			return bad("size id %q is used twice", sz.ID)
		}
		seen[sz.ID] = true
		if sz.Label == "" {
			return bad("size %q needs a label", sz.ID)
		}
		if sz.Serves < 1 {
			return bad("size %q must serve at least 1", sz.ID)
		}
		if sz.Price.Currency != "INR" {
			return bad("size %q: only INR prices are supported", sz.ID)
		}
		if sz.Price.Amount <= 0 || sz.Price.Amount > 10_000_000 { // ₹1,00,000 cap
			return bad("size %q: price must be between ₹0.01 and ₹1,00,000", sz.ID)
		}
	}
	return nil
}
