package platformupdate

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// StoragePolicy is operator-only. A new installation grants no deletion rights.
type StoragePolicy struct {
	Releases           bool     `json:"releases"`
	DockerRepositories []string `json:"dockerRepositories"`
	KeepImages         []string `json:"keepImages"`
}

const (
	StorageReleases = "releases"
	StorageImages   = "images"
)

type StorageItem struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	CreatedAt string `json:"createdAt,omitempty"`
	Bytes     int64  `json:"bytes"`
	Protected string `json:"protected,omitempty"`
	// Internal identity and directory names never cross the socket.
	dir     string
	version Version
}

type StorageReceipt struct {
	StartedAt   string   `json:"startedAt"`
	CompletedAt string   `json:"completedAt,omitempty"`
	Selected    []string `json:"selected"`
	Removed     []string `json:"removed"`
	Failed      []string `json:"failed"`
}

type StorageView struct {
	BackupBytes *int64          `json:"backupBytes,omitempty"`
	Enabled     bool            `json:"enabled"`
	Items       []StorageItem   `json:"items"`
	Revision    string          `json:"revision,omitempty"`
	Last        *StorageReceipt `json:"last,omitempty"`
}

// References can only add protections. No local path or Docker argument is
// derived from a caller-provided identifier.
type StorageRequest struct {
	Kind       string   `json:"kind"`
	References []string `json:"references,omitempty"`
	Revision   string   `json:"revision,omitempty"`
	IDs        []string `json:"ids,omitempty"`
}

func storageDigest(value any) string {
	b, _ := json.Marshal(value)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

var errStorageChanged = errors.New("storage selection changed or protected")
var errStorageUnavailable = errors.New("storage inspection unavailable")

func (m *Manager) storageInventory(ctx context.Context, req StorageRequest) (StorageView, error) {
	view := StorageView{Items: []StorageItem{}}
	var err error
	switch req.Kind {
	case StorageReleases:
		view.Enabled = m.cfg.Storage.Releases
		if view.Enabled {
			view.Items, err = m.releaseInventory(ctx, req.References)
			view.BackupBytes = backupBytes(ctx, m.cfg.Root)
		}
	case StorageImages:
		view.Enabled = len(m.cfg.Storage.DockerRepositories) > 0
		if view.Enabled {
			view.Items, err = m.dockerImages(ctx)
		}
	default:
		return view, errStorageChanged
	}
	if !view.Enabled || err != nil {
		return view, err
	}
	data, err := os.ReadFile(m.receiptFile(req.Kind))
	if err == nil {
		if json.Unmarshal(data, &view.Last) != nil {
			return view, errStorageUnavailable
		}
	} else if !os.IsNotExist(err) {
		return view, errStorageUnavailable
	}
	slices.SortFunc(view.Items, func(a, b StorageItem) int { return strings.Compare(a.ID, b.ID) })
	view.Revision = storageDigest([]any{req.Kind, view.Items, view.Last})
	return view, nil
}

func (m *Manager) receiptFile(kind string) string {
	return filepath.Join(m.cfg.Root, "update", "cleanup-"+kind+".json")
}

// A single updater owns the installation. The operation lock also excludes
// admission of an upgrade, rollback, automatic switch or self-update.
func (m *Manager) storage(ctx context.Context, req StorageRequest, remove bool) (StorageView, error) {
	if !m.op.TryLock() {
		return StorageView{}, errStorageChanged
	}
	defer m.op.Unlock()
	m.mu.Lock()
	blocked := m.state.Task != nil && (m.state.Task.Status == "running" || m.state.Task.Status == "recovery_required")
	m.mu.Unlock()
	if blocked {
		return StorageView{}, errStorageChanged
	}
	view, err := m.storageInventory(ctx, req)
	if err != nil || !remove {
		return view, err
	}
	if !view.Enabled || req.Revision != view.Revision || len(req.IDs) == 0 || len(req.IDs) > 50 {
		return view, errStorageChanged
	}
	allowed := make(map[string]StorageItem)
	for _, item := range view.Items {
		if item.Protected == "" {
			allowed[item.ID] = item
		}
	}
	plan := make([]StorageItem, 0, len(req.IDs))
	for _, id := range req.IDs {
		item, ok := allowed[id]
		if !ok {
			return view, errStorageChanged
		}
		delete(allowed, id)
		plan = append(plan, item)
	}
	if req.Kind == StorageReleases {
		for _, item := range plan {
			if ctx.Err() != nil {
				return view, errStorageUnavailable
			}
			if _, err := inspectRelease(item.dir, m.cfg.Repository, item.version); err != nil {
				return view, errStorageChanged
			}
		}
	}
	// Persist intent before the first deletion. If a connection or process
	// fails, a GET exposes the original selection and confirmed results.
	receipt := &StorageReceipt{StartedAt: time.Now().UTC().Format(time.RFC3339Nano), Selected: req.IDs, Removed: []string{}, Failed: []string{}}
	file := m.receiptFile(req.Kind)
	if err := atomicJSON(file, receipt); err != nil {
		return view, err
	}
	for _, item := range plan {
		if ctx.Err() != nil {
			return view, errStorageUnavailable
		}
		var err error
		if req.Kind == StorageImages {
			err = m.removeImage(ctx, item)
		} else {
			err = m.removeRelease(item, req.References)
		}
		if err != nil {
			// A timeout after the daemon consumed a request is not a negative
			// receipt. Read back once without replaying the deletion.
			check, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			observed, readErr := m.storageInventory(check, req)
			cancel()
			if readErr != nil {
				return view, errStorageUnavailable
			}
			if !slices.ContainsFunc(observed.Items, func(v StorageItem) bool { return v.ID == item.ID }) {
				return view, errStorageUnavailable
			}
			receipt.Failed = append(receipt.Failed, item.ID)
		} else {
			receipt.Removed = append(receipt.Removed, item.ID)
		}
		if err := atomicJSON(file, receipt); err != nil {
			return view, err
		}
	}
	observed, err := m.storageInventory(ctx, req)
	if err != nil {
		return view, err
	}
	for _, item := range observed.Items {
		if slices.Contains(receipt.Removed, item.ID) {
			return view, errStorageChanged
		}
	}
	receipt.CompletedAt = time.Now().UTC().Format(time.RFC3339Nano)
	if err := atomicJSON(file, receipt); err != nil {
		return view, err
	}
	observed.Last = receipt
	observed.Revision = storageDigest([]any{req.Kind, observed.Items, receipt})
	return observed, nil
}

func (m *Manager) storageHandler(w http.ResponseWriter, r *http.Request) {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10))
	decoder.DisallowUnknownFields()
	var req StorageRequest
	if decoder.Decode(&req) != nil || decoder.Decode(new(any)) != io.EOF || len(req.References) > 2048 {
		w.WriteHeader(400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	result, err := m.storage(ctx, req, r.URL.Path == "/storage/remove")
	if errors.Is(err, errStorageChanged) {
		w.WriteHeader(409)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(result)
}
