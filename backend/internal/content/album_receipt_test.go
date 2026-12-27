package content

import (
	"errors"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/google/uuid"
)

func TestAlbumReceiptRecovery(t *testing.T) {
	s, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	scope, actor, key := uuid.New(), uuid.New(), uuid.New()
	if err = os.MkdirAll(s.ContentRoot(scope), 0750); err != nil {
		t.Fatal(err)
	}
	const image = "\xff\xd8\xfffixture"
	offline := errors.New("queue unavailable")
	if _, err := s.UploadOnce(scope, actor, key, strings.NewReader(image), func() (uuid.UUID, error) { return uuid.Nil, offline }); !errors.Is(err, offline) {
		t.Fatal(err)
	}
	old, err := s.AlbumReceipt(scope, actor, key)
	if err != nil || old.Path == "" || old.TaskID != "" {
		t.Fatalf("no recovery: %v", err)
	}
	if _, err := s.AlbumReceipt(scope, uuid.New(), key); !errors.Is(err, ErrNotFound) {
		t.Fatal("wrong owner")
	}
	var calls atomic.Int32
	task := uuid.New()
	queue := func() (uuid.UUID, error) { calls.Add(1); return task, nil }
	var wg sync.WaitGroup
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			receipt, err := s.UploadOnce(scope, actor, key, strings.NewReader(image), queue)
			if err != nil || receipt.Path != old.Path || receipt.TaskID != task.String() {
				t.Errorf("replay %v %v", receipt, err)
			}
		}()
	}
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatal("duplicate work")
	}
	if _, err := s.UploadOnce(scope, actor, key, strings.NewReader(image+"x"), queue); !errors.Is(err, ErrConflict) {
		t.Fatal("different bytes accepted")
	}
	if err := s.Remove(scope, RootContent, "albums/photos/"+old.Path); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UploadOnce(scope, actor, key, strings.NewReader(image), queue); !errors.Is(err, ErrConflict) {
		t.Fatal("deleted photo restored")
	}
}
