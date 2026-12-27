package content

import (
	"encoding/json"
	"errors"
	"io"
	"os"

	"github.com/google/uuid"
)

type UploadReceipt struct {
	Path   string `json:"path"`
	TaskID string `json:"taskId,omitempty"`
}

type storedUpload struct {
	UploadReceipt
	Digest string `json:"digest"`
	Stored bool   `json:"stored"`
}

func receiptFile(actor, key uuid.UUID) string {
	return "albums/.receipts/" + actor.String() + "/" + key.String() + ".json"
}

func (s *Store) loadUpload(scope uuid.UUID, file string) (storedUpload, error) {
	var record storedUpload
	raw, _, err := s.ReadFile(scope, RootContent, file)
	if err != nil {
		return record, err
	}
	if err = json.Unmarshal(raw, &record); err != nil {
		return record, err
	}
	if !photoPathRegexp.MatchString(record.Path) || record.Digest == "" {
		return record, ErrInvalidPath
	}
	return record, nil
}

func (s *Store) AlbumReceipt(scope, actor, key uuid.UUID) (UploadReceipt, error) {
	file := receiptFile(actor, key)
	record, err := s.loadUpload(scope, file)
	if err != nil {
		return UploadReceipt{}, err
	}
	// An atomic rename may have completed just before a process was interrupted.
	full, err := resolve(s.ContentRoot(scope), "albums/photos/"+record.Path)
	if err != nil {
		return UploadReceipt{}, err
	}
	info, err := os.Lstat(full)
	if errors.Is(err, os.ErrNotExist) {
		return UploadReceipt{}, ErrNotFound
	}
	if err != nil {
		return UploadReceipt{}, err
	}
	if !info.Mode().IsRegular() {
		return UploadReceipt{}, ErrInvalidPath
	}
	return record.UploadReceipt, nil
}

// Reserve the server-selected path before writing. A replay may recover an
// interrupted write but never overwrites a different or deleted photo.
func (s *Store) UploadOnce(scope, actor, key uuid.UUID, reader io.Reader, enqueue func() (uuid.UUID, error)) (UploadReceipt, error) {
	data, ext, err := readUpload(reader, 0)
	if err != nil {
		return UploadReceipt{}, err
	}
	digest := Digest(data)
	file := receiptFile(actor, key)
	var result UploadReceipt
	err = s.withFileLock(scope, "upload", file, func() error {
		record, err := s.loadUpload(scope, file)
		fresh := errors.Is(err, ErrNotFound)
		if !fresh && err != nil {
			return err
		}
		save := func() error {
			raw, err := json.Marshal(record)
			if err != nil {
				return err
			}
			_, err = s.WriteFile(scope, RootContent, file, raw)
			return err
		}
		if fresh {
			record = storedUpload{UploadReceipt: UploadReceipt{Path: newUploadPath(ext)}, Digest: digest}
			if err := save(); err != nil {
				return err
			}
		} else if digest != record.Digest {
			return ErrConflict
		}
		path := "albums/photos/" + record.Path
		_, actual, err := s.ReadFile(scope, RootContent, path)
		switch {
		case errors.Is(err, ErrNotFound):
			if record.Stored {
				return ErrConflict
			}
			if _, err := s.WriteFile(scope, RootContent, path, data); err != nil {
				return err
			}
		case err != nil:
			return err
		case actual != digest:
			return ErrConflict
		}
		if !record.Stored {
			record.Stored = true
			if err := save(); err != nil {
				return err
			}
		}
		if record.TaskID == "" {
			task, err := enqueue()
			if err != nil {
				return err
			}
			record.TaskID = task.String()
			if err := save(); err != nil {
				return err
			}
		}
		result = record.UploadReceipt
		return nil
	})
	return result, err
}
