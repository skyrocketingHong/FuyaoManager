package content

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
	"gopkg.in/yaml.v3"
)

type TripArticle struct {
	Path  string `yaml:"path"`
	Title string `yaml:"title"`
}

type tripPhoto struct {
	IsCover   bool   `yaml:"isCover,omitempty"`
	Filename  string `yaml:"filename"`
	Date      string `yaml:"date"`
	Title     string `yaml:"title,omitempty"`
	Thumbnail string `yaml:"thumbnail,omitempty"`
}

type publicTrip struct {
	ID          string        `yaml:"id"`
	Title       FootprintName `yaml:"title"`
	Start       string        `yaml:"start"`
	End         string        `yaml:"end"`
	Description string        `yaml:"description,omitempty"`
	Places      []string      `yaml:"places"`
	Photos      []tripPhoto   `yaml:"photos"`
	Cover       string        `yaml:"cover,omitempty"`
	Posts       []TripArticle `yaml:"posts"`
}

// Use only copied year metadata. The identity overrides live outside the public
// tree and are used solely to recover the IDs of migrated photos.
func (s *Store) tripPhotos(scope uuid.UUID, root string) (map[string]tripPhoto, error) {
	photos := map[string]tripPhoto{}
	files, err := filepath.Glob(filepath.Join(root, "albums", "metadata", "[0-9][0-9][0-9][0-9].json"))
	if err != nil {
		return nil, err
	}
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			return nil, err
		}
		var doc AlbumYear
		if err = json.Unmarshal(data, &doc); err != nil {
			return nil, err
		}
		if err = s.assignPhotoIdentities(scope, doc.Photos); err != nil {
			return nil, err
		}
		for _, p := range doc.Photos {
			if p.Publication == "hidden" || p.Date == "" || !footprintIDLine.MatchString(p.Filename) {
				continue
			}
			v := tripPhoto{Filename: p.Filename, Date: p.Date, Title: p.Title}
			if len(p.Variants) > 0 {
				v.Thumbnail = p.Variants[0].Path
			}
			photos[p.UUID] = v
		}
	}
	return photos, nil
}

// ProjectTrips strips management data, including unpublished records and
// dangling IDs. Each build uses the selected photo and post libraries only.
func (s *Store) ProjectTrips(placeScope, albumScope uuid.UUID, raw []byte, root string, posts map[string]TripArticle) ([]byte, error) {
	if !bytes.Contains(raw, []byte("_fuyaoTrips")) {
		return PublicRecordYAML("footprints", raw)
	}
	var doc FootprintsDoc
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	if err := validateTrips(doc.Trips); err != nil {
		return nil, err
	}
	rows := footprintIdentities(&doc)
	if err := loadIdentities(placeScope, "footprints", rows); err != nil {
		return nil, err
	}
	places := map[string]string{}
	for _, r := range rows {
		places[*r.id] = r.key
	}
	photos, err := s.tripPhotos(albumScope, root)
	if err != nil {
		return nil, err
	}
	var published []publicTrip
	for _, record := range doc.Trips {
		if !record.Published {
			continue
		}
		trip := publicTrip{ID: record.ID, Title: record.Title, Start: record.Start, End: record.End, Description: record.Description}
		for _, id := range record.Places {
			if key, ok := places[id]; ok {
				trip.Places = append(trip.Places, key)
			}
		}
		for _, id := range record.Photos {
			if v, ok := photos[id]; ok {
				v.IsCover = id == record.Cover
				trip.Photos = append(trip.Photos, v)
				if id == record.Cover {
					trip.Cover = v.Filename
				}
			}
		}
		for _, id := range record.Posts {
			if post, ok := posts[id]; ok && strings.TrimSpace(post.Path) != "" {
				trip.Posts = append(trip.Posts, post)
			}
		}
		published = append(published, trip)
	}
	// Emit only known public fields. Do not copy YAML aliases or comments
	// referencing private records, or emit UUIDs as part of the public payload.
	for _, r := range rows {
		*r.id = ""
	}
	return yaml.Marshal(struct {
		Cities []FootprintCity `yaml:"cities"`
		Trips  []publicTrip    `yaml:"trips,omitempty"`
	}{doc.Cities, published})
}
