package content

import (
	"fmt"
	"github.com/google/uuid"
	"regexp"
	"slices"
	"strings"
	"time"
)

type FootprintVisit struct {
	Date        string `json:"date" yaml:"date"`
	Description string `json:"description,omitempty" yaml:"description,omitempty"`
}

// TravelRecord belongs to the footprint library. Cross-library IDs are
// resolved only against the other sources selected for this particular build.
type TravelRecord struct {
	ID          string        `json:"id" yaml:"id"`
	Title       FootprintName `json:"title" yaml:"title"`
	Start       string        `json:"start" yaml:"start"`
	End         string        `json:"end" yaml:"end"`
	Description string        `json:"description,omitempty" yaml:"description,omitempty"`
	Published   bool          `json:"published" yaml:"published"`
	Cover       string        `json:"cover,omitempty" yaml:"cover,omitempty"`
	Places      []string      `json:"places" yaml:"places"`
	Photos      []string      `json:"photos" yaml:"photos"`
	Posts       []string      `json:"posts" yaml:"posts"`
}

func preserveVisitHistory(prior FootprintsDoc, next *FootprintsDoc) {
	old := map[string][]FootprintVisit{}
	for _, c := range prior.Cities {
		old[c.UUID] = c.Visits
		for _, p := range c.Places {
			old[p.UUID] = p.Visits
		}
	}
	for i := range next.Cities {
		c := &next.Cities[i]
		if c.Visits == nil {
			c.Visits = old[c.UUID]
		}
		for j := range c.Places {
			p := &c.Places[j]
			if p.Visits == nil {
				p.Visits = old[p.UUID]
			}
		}
	}
}

func validateVisits(first string, visits []FootprintVisit) error {
	seen := map[string]bool{first: true}
	for _, v := range visits {
		if _, err := time.Parse("20060102", v.Date); err != nil || seen[v.Date] || len(v.Description) > 8000 {
			return fieldError("footprints", "invalid or duplicate visit")
		}
		seen[v.Date] = true
	}
	return nil
}

var tripID = regexp.MustCompile("^[a-z0-9_-]{1,64}$")

func validateTrips(trips []TravelRecord) error {
	seen := map[string]bool{}
	for i, t := range trips {
		_, fromErr := time.Parse(time.DateOnly, t.Start)
		_, toErr := time.Parse(time.DateOnly, t.End)
		if !tripID.MatchString(t.ID) || seen[t.ID] || fromErr != nil || toErr != nil || t.End < t.Start ||
			strings.TrimSpace(t.Title.Zh) == "" || strings.TrimSpace(t.Title.En) == "" || len(t.Description) > 16000 ||
			t.Places == nil || t.Posts == nil || t.Photos == nil || t.Cover != "" && !slices.Contains(t.Photos, t.Cover) {
			return fieldError("footprints", fmt.Sprintf("invalid travel record %d", i))
		}
		seen[t.ID] = true
		for _, ids := range [][]string{t.Places, t.Photos, t.Posts} {
			used := map[string]bool{}
			for _, id := range ids {
				u, err := uuid.Parse(id)
				if err != nil || u == uuid.Nil || u.String() != id || used[id] {
					return fieldError("footprints", "invalid or repeated trip reference")
				}
				used[id] = true
			}
		}
	}
	return nil
}
