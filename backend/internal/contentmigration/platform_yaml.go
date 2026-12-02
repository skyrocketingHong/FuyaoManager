package contentmigration

import (
	"errors"
	"fmt"
	"maps"
	"reflect"
	"slices"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"gopkg.in/yaml.v3"
)

// Merge at the YAML data level. Additional theme fields travel with the
// original record. Public slugs must still identify exactly one place.
func mergePlatformYAML(local, staged *content.Store, site uuid.UUID, kind string) error {
	path := "data/" + kind + ".yaml"
	read := func(s *content.Store, id uuid.UUID) (map[string]any, error) {
		raw, _, err := s.ReadFile(id, content.RootContent, path)
		if errors.Is(err, content.ErrNotFound) {
			return map[string]any{}, nil
		}
		if err != nil {
			return nil, err
		}
		if kind == "friends" {
			raw, err = content.EncodeTransferredFriends(id, raw)
		} else {
			raw, err = content.EncodeTransferredFootprints(id, raw)
		}
		if err != nil {
			return nil, err
		}
		var doc map[string]any
		err = yaml.Unmarshal(raw, &doc)
		return doc, err
	}
	incoming, err := read(local, site)
	if err != nil || len(incoming) == 0 {
		return err
	}
	out, err := read(staged, content.PlatformScopeID)
	if err != nil {
		return err
	}
	groups := []string{"cities"}
	if kind == "friends" {
		groups = []string{"online", "offline"}
	}
	for k, v := range incoming {
		if slices.Contains(groups, k) {
			continue
		}
		if prior, ok := out[k]; ok && !reflect.DeepEqual(prior, v) {
			return fmt.Errorf("conflicting %s document field %s", kind, k)
		}
		out[k] = v
	}
	for _, group := range groups {
		records, _ := out[group].([]any)
		additions, _ := incoming[group].([]any)
		records, err = mergeRecords(records, additions, group)
		if err != nil {
			return err
		}
		out[group] = records
	}
	raw, err := yaml.Marshal(out)
	if err != nil {
		return err
	}
	if _, err = staged.WriteFile(content.PlatformScopeID, content.RootContent, path, raw); err != nil {
		return err
	}
	if kind == "friends" {
		doc, _, err := staged.GetFriends(content.PlatformScopeID)
		if err != nil {
			return err
		}
		return doc.Validate()
	}
	doc, _, err := staged.GetFootprints(content.PlatformScopeID)
	if err != nil {
		return err
	}
	return doc.Validate()
}

func mergeRecords(existing, additions []any, group string) ([]any, error) {
	if existing == nil {
		existing = []any{}
	}
	type key struct{ handle, name string }
	keyOf := func(row map[string]any) (key, error) {
		if group == "online" || group == "offline" {
			url, _ := row["url"].(string)
			name, _ := row["name"].(string)
			if url != "" && name != "" {
				return key{url, name}, nil
			}
		} else if id, ok := row["id"].(string); ok && id != "" {
			return key{handle: id}, nil
		}
		return key{}, fmt.Errorf("invalid %s record", group)
	}
	priorByKey := map[key][]map[string]any{}
	for _, value := range existing {
		row, _ := value.(map[string]any)
		k, err := keyOf(row)
		if err != nil {
			return nil, err
		}
		priorByKey[k] = append(priorByKey[k], row)
	}
	for _, value := range additions {
		row, _ := value.(map[string]any)
		k, err := keyOf(row)
		if err != nil {
			return nil, err
		}
		matches := priorByKey[k]
		if len(matches) == 0 {
			existing = append(existing, row)
			continue
		}
		prior := matches[0]
		priorByKey[k] = matches[1:]
		left, right := maps.Clone(prior), maps.Clone(row)
		delete(left, "_fuyaoUuid")
		delete(right, "_fuyaoUuid")
		if group == "cities" {
			delete(left, "places")
			delete(right, "places")
		}
		if !reflect.DeepEqual(left, right) {
			return nil, fmt.Errorf("conflicting %s record %q", group, k.handle)
		}
		if added, _ := row["places"].([]any); group == "cities" && len(added) > 0 {
			places, _ := prior["places"].([]any)
			merged, err := mergeRecords(places, added, "places")
			if err != nil {
				return nil, err
			}
			prior["places"] = merged
		}
	}
	return existing, nil
}
