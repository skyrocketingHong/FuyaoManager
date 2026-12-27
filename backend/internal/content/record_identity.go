package content

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"

	"github.com/google/uuid"
	"gopkg.in/yaml.v3"
)

// The theme indexer regenerates year documents. Only transferred photos need
// overrides outside that tree; all other photos use their immutable media path.
const AlbumIdentityFile = "albums/.fuyao-photo-identities.json"

func recordUUID(scope uuid.UUID, kind, key string) string {
	return uuid.NewSHA1(scope, []byte(kind+"\x00"+key)).String()
}

type recordIdentity struct {
	key string
	id  *string
}

func friendIdentities(doc *FriendsDoc) []recordIdentity {
	var entries []recordIdentity
	occurrences := map[string]int{}
	for _, group := range [][]Friend{doc.Online, doc.Offline} {
		for i := range group {
			row := &group[i]
			n := occurrences[row.URL]
			occurrences[row.URL]++
			entries = append(entries, recordIdentity{row.URL + "\x00" + strconv.Itoa(n), &row.UUID})
		}
	}
	return entries
}

func footprintIdentities(doc *FootprintsDoc) []recordIdentity {
	var entries []recordIdentity
	for i := range doc.Cities {
		city := &doc.Cities[i]
		entries = append(entries, recordIdentity{city.ID, &city.UUID})
		for j := range city.Places {
			place := &city.Places[j]
			entries = append(entries, recordIdentity{place.ID, &place.UUID})
		}
	}
	return entries
}

func loadIdentities(scope uuid.UUID, kind string, entries []recordIdentity) error {
	seen := map[string]bool{}
	for _, row := range entries {
		if *row.id == "" {
			*row.id = recordUUID(scope, kind, row.key)
		}
		id, err := uuid.Parse(*row.id)
		if err != nil || id == uuid.Nil || id.String() != *row.id || seen[*row.id] {
			return fieldError(kind, "invalid or duplicate stored record identity")
		}
		seen[*row.id] = true
	}
	return nil
}

// A request may retain an identity from this document or omit it when
// creating a record. Older clients omit every identity; match their business
// keys where possible. The caller holds the same lock as the ETag check.
func reconcileIdentities(kind string, prior, next []recordIdentity) (map[string]string, error) {
	originalKey, originalID := map[string]string{}, map[string]string{}
	for _, row := range prior {
		originalKey[*row.id], originalID[row.key] = row.key, *row.id
	}
	used := map[string]bool{}
	for _, row := range next {
		if id := *row.id; id != "" {
			if _, exists := originalKey[id]; !exists || used[id] {
				return nil, fieldError(kind, "unknown or repeated record identity")
			}
			used[id] = true
		}
	}
	matched := map[string]string{}
	for _, row := range next {
		if *row.id == "" {
			id := originalID[row.key]
			if id == "" || used[id] {
				id = uuid.NewString()
			}
			*row.id, used[id] = id, true
		}
		if key, ok := originalKey[*row.id]; ok {
			matched[row.key] = key
		}
	}
	return matched, nil
}

func (s *Store) assignPhotoIdentities(scope uuid.UUID, photos []AlbumPhoto) error {
	data, _, err := s.ReadFile(scope, RootContent, AlbumIdentityFile)
	var overrides map[string]string
	if err == nil {
		if err := json.Unmarshal(data, &overrides); err != nil {
			return fmt.Errorf("album identity map: %w", err)
		}
	} else if !errors.Is(err, ErrNotFound) {
		return err
	}
	entries := make([]recordIdentity, 0, len(photos))
	for i := range photos {
		photo := &photos[i]
		photo.UUID = overrides[photo.Path]
		entries = append(entries, recordIdentity{photo.Path, &photo.UUID})
	}
	if err := loadIdentities(scope, "albums", entries); err != nil {
		return err
	}
	// A legacy filename and a management UUID must never select different
	// rows when passed to the same delete or edit endpoint.
	keys := make(map[string]string, len(photos)*2)
	for _, photo := range photos {
		for _, key := range []string{photo.UUID, photo.Filename} {
			if previous, exists := keys[key]; key == "" || (exists && previous != photo.UUID) {
				return fieldError("albums", "ambiguous photo identity or filename")
			}
			keys[key] = photo.UUID
		}
	}
	return nil
}

// AlbumPhotoIdentities captures management identity before a scope transfer.
func (s *Store) AlbumPhotoIdentities(scope uuid.UUID, year string) (map[string]string, error) {
	doc, _, err := s.GetAlbumYear(scope, year)
	if err != nil {
		return nil, err
	}
	ids := make(map[string]string, len(doc.Photos))
	for _, photo := range doc.Photos {
		ids[photo.Path] = photo.UUID
	}
	return ids, nil
}

// EncodeTransferredFriends stamps source identities before multiple site
// libraries are merged. Work on YAML nodes to retain unmodeled source fields.
func EncodeTransferredFriends(scope uuid.UUID, data []byte) ([]byte, error) {
	return transferIdentities(scope, "friends", data)
}

func EncodeTransferredFootprints(scope uuid.UUID, data []byte) ([]byte, error) {
	return transferIdentities(scope, "footprints", data)
}

const privateIdentityKey = "_fuyaoUuid"

// rewriteIdentityYAML operates only on record mappings, leaving other
// fields, including legacy names and coordinates, intact.
func rewriteIdentityYAML(kind string, data []byte, visit func(*yaml.Node, int) error) ([]byte, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, err
	}
	if len(doc.Content) != 1 || doc.Content[0].Kind != yaml.MappingNode {
		return nil, fmt.Errorf("invalid %s document", kind)
	}
	index := 0
	var rows func(*yaml.Node) error
	rows = func(seq *yaml.Node) error {
		if seq == nil || seq.Tag == "!!null" {
			return nil
		}
		if seq.Kind != yaml.SequenceNode {
			return fmt.Errorf("invalid %s record list", kind)
		}
		for _, item := range seq.Content {
			if item.Kind != yaml.MappingNode {
				return fmt.Errorf("invalid %s record", kind)
			}
			if err := visit(item, index); err != nil {
				return err
			}
			index++
			if kind == "footprints" {
				if err := rows(yamlField(item, "places")); err != nil {
					return err
				}
			}
		}
		return nil
	}
	groups := []string{"cities"}
	if kind == "friends" {
		groups = []string{"online", "offline"}
	}
	for _, group := range groups {
		if err := rows(yamlField(doc.Content[0], group)); err != nil {
			return nil, err
		}
	}
	return yaml.Marshal(&doc)
}

func transferIdentities(scope uuid.UUID, kind string, data []byte) ([]byte, error) {
	var entries []recordIdentity
	if kind == "friends" {
		var doc FriendsDoc
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return nil, err
		}
		entries = friendIdentities(&doc)
	} else {
		var doc FootprintsDoc
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return nil, err
		}
		entries = footprintIdentities(&doc)
	}
	if err := loadIdentities(scope, kind, entries); err != nil {
		return nil, err
	}
	return rewriteIdentityYAML(kind, data, func(node *yaml.Node, i int) error {
		if i >= len(entries) {
			return fmt.Errorf("unexpected %s record", kind)
		}
		key := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: privateIdentityKey}
		value := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: *entries[i].id}
		setYAMLField(node, key, value)
		return nil
	})
}

// PublicRecordYAML removes private management keys from a frozen theme
// input, preserving the exact bytes of files without these keys.
func PublicRecordYAML(kind string, data []byte) ([]byte, error) {
	if kind == "payments" {
		return publicPayments(data)
	}
	if !bytes.Contains(data, []byte(privateIdentityKey)) {
		return data, nil
	}
	return rewriteIdentityYAML(kind, data, func(node *yaml.Node, _ int) error {
		for i := 0; i+1 < len(node.Content); i += 2 {
			if node.Content[i].Value == privateIdentityKey {
				node.Content = append(node.Content[:i], node.Content[i+2:]...)
				break
			}
		}
		return nil
	})
}
