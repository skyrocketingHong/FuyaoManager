package staticpackage

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
)

const uploadMarkers = ".static-uploads"
const markerLink = ".pending-static-upload"

// Upload owns an exclusive file lock from directory creation through PostgreSQL
// commit. Hard links identify its directory even after the process dies.
type Upload struct {
	Dir    string
	marker string
	lock   *os.File
}

func BeginUpload(root string, id uuid.UUID) (*Upload, error) {
	markers := filepath.Join(root, uploadMarkers)
	if err := os.MkdirAll(markers, 0700); err != nil {
		return nil, err
	}
	marker := filepath.Join(markers, id.String())
	lock, err := os.OpenFile(marker, os.O_RDWR|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return nil, err
	}
	u := &Upload{Dir: filepath.Join(root, id.String()), marker: marker, lock: lock}
	if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		lock.Close()
		return nil, err
	}
	if !u.matches(marker) {
		lock.Close()
		return nil, os.ErrNotExist
	}
	if err = os.Mkdir(u.Dir, 0700); err != nil {
		_ = os.Remove(marker)
		lock.Close()
		return nil, err
	}
	if err = os.Link(marker, filepath.Join(u.Dir, markerLink)); err != nil {
		_ = os.Remove(u.Dir)
		_ = os.Remove(marker)
		lock.Close()
		return nil, err
	}
	return u, nil
}

func (u *Upload) matches(name string) bool {
	info, err := u.lock.Stat()
	if err != nil {
		return false
	}
	candidate, err := os.Lstat(name)
	return err == nil && candidate.Mode().IsRegular() && os.SameFile(info, candidate)
}

func (u *Upload) Close() error { return u.lock.Close() }

func (u *Upload) Finish(keep bool) error {
	link := filepath.Join(u.Dir, markerLink)
	if u.matches(link) {
		var err error
		if keep {
			err = os.Remove(link)
		} else {
			err = publicationmedia.Remove(u.Dir)
		}
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	if u.matches(u.marker) {
		return os.Remove(u.marker)
	}
	return nil
}

// RecoverUploads skips live writers and consults the database before removing a
// marked, uncommitted directory. Existing build directories without our marker
// remain untouched, including an unrelated build with a colliding name.
func RecoverUploads(root string, committed func(uuid.UUID) (bool, error)) error {
	markers := filepath.Join(root, uploadMarkers)
	entries, err := os.ReadDir(markers)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, entry := range entries {
		id, err := uuid.Parse(entry.Name())
		if err != nil || id == uuid.Nil || id.String() != entry.Name() || !entry.Type().IsRegular() {
			continue
		}
		marker := filepath.Join(markers, entry.Name())
		lock, err := os.OpenFile(marker, os.O_RDWR|syscall.O_NOFOLLOW, 0)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if errors.Is(err, syscall.EWOULDBLOCK) {
			lock.Close()
			continue
		}
		if err != nil {
			lock.Close()
			return err
		}
		u := &Upload{Dir: filepath.Join(root, entry.Name()), marker: marker, lock: lock}
		if u.matches(marker) {
			var keep bool
			keep, err = committed(id)
			if err == nil {
				err = u.Finish(keep)
			}
		}
		closeErr := u.Close()
		if err != nil || closeErr != nil {
			return errors.Join(err, closeErr)
		}
	}
	return nil
}
