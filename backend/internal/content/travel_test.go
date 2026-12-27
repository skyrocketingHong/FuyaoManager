package content

import (
	"github.com/google/uuid"
	"os"
	"testing"
)

func TestTravelVisitHistoryAndLegacySave(t *testing.T) {
	s, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if err := os.MkdirAll(s.ContentRoot(id), 0750); err != nil {
		t.Fatal(err)
	}
	trip := TravelRecord{ID: "winter", Title: FootprintName{"冬", "Winter"}, Start: "2026-12-31", End: "2027-01-01", Places: []string{}, Photos: []string{}, Posts: []string{}}
	doc := FootprintsDoc{Trips: []TravelRecord{trip}, Cities: []FootprintCity{{ID: "one", Name: trip.Title, Coordinates: FootprintCoordinates{116, 39}, Type: "city", VisitDate: "20261231", Visits: []FootprintVisit{{Date: "20270101"}}}}}
	saved, digest, err := s.SaveFootprints(id, doc, Digest(nil))
	if err != nil {
		t.Fatal(err)
	}
	saved.Trips = nil
	saved.Cities[0].Visits = nil
	saved, digest, err = s.SaveFootprints(id, saved, digest)
	if err != nil || len(saved.Trips) != 1 || len(saved.Cities[0].Visits) != 1 {
		t.Fatalf("old editor lost data: %+v, %v", saved, err)
	}
	saved.Trips[0].Start = "2027-02-29"
	if saved.Validate() == nil {
		t.Fatal("invalid range")
	}
	saved.Trips = []TravelRecord{}
	saved.Cities[0].Visits = []FootprintVisit{}
	saved, _, err = s.SaveFootprints(id, saved, digest)
	if err != nil || len(saved.Trips) > 0 || len(saved.Cities[0].Visits) > 0 {
		t.Fatalf("clear failed: %+v, %v", saved, err)
	}
}
