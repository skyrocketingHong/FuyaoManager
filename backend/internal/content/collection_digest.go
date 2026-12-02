package content

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"strings"
)

// CollectionDigest compares editable metadata in the saved content source and
// the private copy actually supplied to theme preparation. Album originals
// queued for indexing are represented after they enter the metadata documents.
func CollectionDigest(root, resource string) (string, error) {
	var path string
	switch resource {
	case "friends", "footprints":
		path = "data/" + resource + ".yaml"
	case "albums":
		path = "albums/metadata"
	default:
		return "", ErrInvalidPath
	}
	files := make(map[string]string)
	directory, err := os.OpenRoot(root)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	if directory != nil {
		defer directory.Close()
		fileSystem := directory.FS()
		err = fs.WalkDir(fileSystem, path, func(name string, entry fs.DirEntry, err error) error {
			if name == path && errors.Is(err, fs.ErrNotExist) {
				return nil
			}
			if err != nil {
				return err
			}
			if strings.HasPrefix(entry.Name(), ".") {
				if entry.IsDir() {
					return fs.SkipDir
				}
				return nil
			}
			if entry.IsDir() {
				return nil
			}
			if !entry.Type().IsRegular() {
				return ErrInvalidPath
			}
			if resource != "albums" {
				data, err := fs.ReadFile(fileSystem, name)
				if err != nil {
					return err
				}
				public, err := PublicRecordYAML(resource, data)
				if err != nil {
					return err
				}
				sum := sha256.Sum256(public)
				files[name] = hex.EncodeToString(sum[:])
				return nil
			}
			file, err := fileSystem.Open(name)
			if err != nil {
				return err
			}
			hash := sha256.New()
			_, err = io.Copy(hash, file)
			if err := errors.Join(err, file.Close()); err != nil {
				return err
			}
			files[name] = hex.EncodeToString(hash.Sum(nil))
			return nil
		})
		if err != nil {
			return "", err
		}
	}
	encoded, err := json.Marshal(files)
	if err != nil {
		return "", err
	}
	return Digest(encoded), nil
}
