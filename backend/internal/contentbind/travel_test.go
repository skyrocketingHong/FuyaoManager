package contentbind

import (
	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTravelProjection(t *testing.T) {
	id := uuid.New()
	lib := bindingFixture(t, id, "city", 1)
	root := lib.ContentRoot(id)
	writeFixture(t, filepath.Join(root, "albums/metadata/2026.json"), `{"year":2026,"photos":[{"filename":"card","date":"2026-01-02","path":"card.jpg"},{"filename":"secret","date":"2026-01-02","publication":"hidden","path":"secret.jpg"}]}`)
	year, _, err := lib.GetAlbumYear(id, "2026")
	if err != nil {
		t.Fatal(err)
	}
	doc, tag, err := lib.GetFootprints(id)
	if err != nil {
		t.Fatal(err)
	}
	article := uuid.NewString()
	trip := content.TravelRecord{ID: "trip-a", Title: content.FootprintName{Zh: "海", En: "Sea"}, Start: "2026-01-01", End: "2026-01-02", Published: true, Places: []string{doc.Cities[0].UUID}, Photos: []string{year.Photos[0].UUID, year.Photos[1].UUID}, Posts: []string{article, uuid.NewString()}}
	private := trip
	private.ID = "private"
	private.Published = false
	doc.Trips = []content.TravelRecord{trip, private}
	if _, _, err = lib.SaveFootprints(id, doc, tag); err != nil {
		t.Fatal(err)
	}
	frozen := t.TempDir()
	if err = copyTree(root, frozen, false, nil); err != nil {
		t.Fatal(err)
	}
	inputs := &store.ContentInputs{Collections: map[string]string{}, PublishedPosts: map[string]content.TripArticle{article: {Title: "Here", Path: "tech/current"}}}
	if err = freezeTrips(lib, nil, id, store.IndependentSources(), frozen, inputs); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(frozen, "data/footprints.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{article, doc.Cities[0].UUID, year.Photos[0].UUID, "private", "secret", "_fuyao"} {
		if strings.Contains(string(data), s) {
			t.Errorf("private field leaked %q", s)
		}
	}
	for _, s := range []string{"trip-a", "tech/current", "card"} {
		if !strings.Contains(string(data), s) {
			t.Errorf("missing public field %q", s)
		}
	}
	digest, _ := content.CollectionDigest(root, "footprints")
	if digest != inputs.Collections["footprints"] {
		t.Fatal("revision mismatched")
	}
	old, _, err := lib.GetFootprints(id)
	if err != nil || len(old.Trips) != 2 {
		t.Fatal("source changed")
	}
}
