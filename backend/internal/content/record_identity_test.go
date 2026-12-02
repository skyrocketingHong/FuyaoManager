package content

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"

	"github.com/google/uuid"
)

func prepareIdentityStores(t *testing.T) (*Store, uuid.UUID) {
	t.Helper()
	s, site, _ := legacyFootprintsStore(t)
	if err := os.MkdirAll(s.ContentRoot(PlatformScopeID), 0750); err != nil {
		t.Fatal(err)
	}
	return s, site
}

func TestManagedFriendsRetainIdentitiesAcrossRenamesGroupsAndTransfer(t *testing.T) {
	s, site := prepareIdentityStores(t)
	source := []byte("schemaVersion: 1\nonline:\n - {name: First, url: 'https://example.org', custom: preserved}\n - {name: Second, url: 'https://example.org'}\noffline: []\n")
	if _, err := s.WriteFile(site, RootContent, "data/friends.yaml", source); err != nil {
		t.Fatal(err)
	}
	doc, etag, err := s.GetFriends(site)
	if err != nil {
		t.Fatal(err)
	}
	a, b := doc.Online[0], doc.Online[1]
	if _, err := uuid.Parse(a.UUID); err != nil || a.UUID == b.UUID {
		t.Fatal("missing distinct legacy identities")
	}
	a.Name, a.URL = "Renamed", "https://new.example"
	doc.Online, doc.Offline = []Friend{b}, []Friend{a}
	out, next, err := s.SaveFriends(site, doc, etag)
	if err != nil || out.Offline[0].UUID != a.UUID || out.Online[0].UUID != b.UUID {
		t.Fatalf("identity after edit: %+v %v", out, err)
	}
	out.Online[0].UUID = uuid.NewString()
	if _, _, err := s.SaveFriends(site, out, next); err == nil {
		t.Fatal("accepted a client-assigned identity")
	}
	if _, _, err := s.SaveFriends(site, doc, etag); err == nil {
		t.Fatal("accepted a stale reorder")
	}
	raw, _, err := s.ReadFile(site, RootContent, "data/friends.yaml")
	if err != nil {
		t.Fatal(err)
	}
	frozen, err := EncodeTransferredFriends(site, raw)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.WriteFile(PlatformScopeID, RootContent, "data/friends.yaml", frozen); err != nil {
		t.Fatal(err)
	}
	got, _, err := s.GetFriends(PlatformScopeID)
	if err != nil || got.Offline[0].UUID != a.UUID {
		t.Fatalf("transferred friend: %+v %v", got, err)
	}
	public, err := PublicRecordYAML("friends", frozen)
	if err != nil || bytes.Contains(public, []byte(a.UUID)) || !bytes.Contains(public, []byte("Renamed")) || !bytes.Contains(public, []byte("custom: preserved")) || !bytes.Contains(public, []byte("schemaVersion: 1")) {
		t.Fatal("incorrect public projection")
	}
}

func TestFootprintRenameKeepsUUIDAndUnmodeledDataAcrossTransfer(t *testing.T) {
	s, site := prepareIdentityStores(t)
	doc, etag, err := s.GetFootprints(site)
	if err != nil {
		t.Fatal(err)
	}
	id := doc.Cities[0].Places[0].UUID
	doc.Cities[0].Places[0].ID = "new-place"
	saved, _, err := s.SaveFootprints(site, doc, etag)
	if err != nil || saved.Cities[0].Places[0].UUID != id {
		t.Fatalf("changed identity: %v", err)
	}
	raw, _, err := s.ReadFile(site, RootContent, "data/footprints.yaml")
	if err != nil {
		t.Fatal(err)
	}
	frozen, err := EncodeTransferredFootprints(site, raw)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.WriteFile(PlatformScopeID, RootContent, "data/footprints.yaml", frozen); err != nil {
		t.Fatal(err)
	}
	saved, _, err = s.GetFootprints(PlatformScopeID)
	if err != nil || saved.Cities[0].UUID != doc.Cities[0].UUID || saved.Cities[0].Places[0].UUID != id {
		t.Fatalf("changed transferred footprint: %v", err)
	}
	public, err := PublicRecordYAML("footprints", frozen)
	if err != nil || bytes.Contains(public, []byte(id)) || !bytes.Contains(public, []byte("parentCityId")) || !bytes.Contains(public, []byte("new-place")) {
		t.Fatal("lost public or legacy fields")
	}
}

func TestPhotoIdentitySurvivesReindexAndScopeTransfer(t *testing.T) {
	s, site := prepareIdentityStores(t)
	const name = "albums/metadata/2026.json"
	raw := []byte(`{"year":2026,"photos":[{"filename":"bird.jpg","path":"2026/01/01/bird.jpg"}]}`)
	if _, err := s.WriteFile(site, RootContent, name, raw); err != nil {
		t.Fatal(err)
	}
	ids, err := s.AlbumPhotoIdentities(site, "2026")
	if err != nil {
		t.Fatal(err)
	}
	id := ids["2026/01/01/bird.jpg"]
	if _, err := uuid.Parse(id); err != nil {
		t.Fatal(err)
	}
	year, etag, err := s.GetAlbumYear(site, "2026")
	if err != nil || year.Photos[0].UUID != id {
		t.Fatal("unstable identity")
	}
	year, _, err = s.SaveAlbumYear(site, "2026", etag, func(doc *AlbumYear) error { doc.Photos[0].Title = "Bird"; return nil })
	if err != nil || year.Photos[0].UUID != id {
		t.Fatal("editing title changed identity")
	}
	frozen, _, err := s.ReadFile(site, RootContent, name)
	if err != nil || bytes.Contains(frozen, []byte(id)) {
		t.Fatal("private identity in public year")
	}
	data, err := json.Marshal(ids)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.WriteFile(PlatformScopeID, RootContent, AlbumIdentityFile, data); err != nil {
		t.Fatal(err)
	}
	if _, err := s.WriteFile(PlatformScopeID, RootContent, name, raw); err != nil {
		t.Fatal(err)
	}
	year, etag, err = s.GetAlbumYear(PlatformScopeID, "2026")
	if err != nil || year.Photos[0].UUID != id {
		t.Fatal("lost photo identity after transfer/reindex")
	}
	if err := s.DetachAlbumPhoto(PlatformScopeID, "2026", id, etag); err != nil {
		t.Fatal(err)
	}
}
