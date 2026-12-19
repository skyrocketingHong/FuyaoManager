package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/platformupdate"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

const storageAPI = hostAPI + "/storage/{kind}"

var inventoryTag = regexp.MustCompile(`^storage-[0-9a-f]{64}$`)
var releaseID = regexp.MustCompile(`^[0-9a-f]{64}$`)
var imageID = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)

func releaseDependencies(builds string, themes []model.Theme) ([]string, error) {
	keys := map[string]bool{}
	add := func(path string) error {
		if key := platformupdate.ReleaseReference(path); key != "" {
			keys[key] = true
		}
		real, err := filepath.EvalSymlinks(path)
		if err != nil {
			return err
		}
		if key := platformupdate.ReleaseReference(real); key != "" {
			keys[key] = true
		}
		return nil
	}
	for _, theme := range themes {
		if err := add(theme.SourcePath); err != nil {
			return nil, err
		}
	}
	if builds != "" {
		base, err := filepath.EvalSymlinks(builds)
		if err != nil && !os.IsNotExist(err) {
			return nil, err
		}
		if err == nil {
			err = filepath.WalkDir(base, func(path string, entry os.DirEntry, err error) error {
				if err != nil {
					return err
				}
				if entry.Type()&os.ModeSymlink != 0 {
					return add(path)
				}
				return nil
			})
			if err != nil {
				return nil, err
			}
		}
	}
	result := make([]string, 0, len(keys))
	for key := range keys {
		result = append(result, key)
	}
	slices.Sort(result)
	return result, nil
}

func (a *API) handleStorage(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	remove := r.Method == http.MethodPost
	req := platformupdate.StorageRequest{Kind: r.PathValue("kind")}
	if req.Kind != platformupdate.StorageReleases && req.Kind != platformupdate.StorageImages {
		httprequest.WriteProblem(w, 400, "validation_error", "Unknown storage category.")
		return
	}
	if a.cfg.UpdaterSocket == "" {
		if remove {
			storageUnavailable(w)
		} else {
			httprequest.WriteJSON(w, 200, platformupdate.StorageView{Items: []platformupdate.StorageItem{}})
		}
		return
	}
	if remove {
		tag := r.Header.Get("If-Match")
		if tag == "" {
			httprequest.WriteProblem(w, 428, "precondition_required", "Review the current inventory first.")
			return
		}
		revision, err := strconv.Unquote(tag)
		if err != nil || len(r.Header.Values("If-Match")) != 1 || tag != strconv.Quote(revision) || !inventoryTag.MatchString(revision) {
			httprequest.WriteProblem(w, 412, "precondition_failed", "The inventory has changed.")
			return
		}
		req.Revision = strings.TrimPrefix(revision, "storage-")
		var body struct {
			IDs []string `json:"ids"`
		}
		if !httprequest.DecodeJSON(w, r, &body, false) {
			return
		}
		if len(body.IDs) == 0 || len(body.IDs) > 50 {
			httprequest.WriteProblem(w, 400, "validation_error", "Select 1 to 50 items.")
			return
		}
		allowed := releaseID
		if req.Kind == platformupdate.StorageImages {
			allowed = imageID
		}
		seen := map[string]bool{}
		for _, id := range body.IDs {
			if !allowed.MatchString(id) || seen[id] {
				httprequest.WriteProblem(w, 400, "validation_error", "Invalid or duplicate storage selection.")
				return
			}
			seen[id] = true
		}
		req.IDs = body.IDs
		if audit := store.AuditRequestFrom(r.Context()); audit != nil {
			audit.Event.ResourceID = req.Kind
		}
	}

	run := func(themes []model.Theme) error {
		if req.Kind == platformupdate.StorageReleases {
			keys, err := releaseDependencies(a.cfg.BuildsRoot, themes)
			if err != nil {
				storageUnavailable(w)
				return nil
			}
			req.References = keys
		}
		a.proxyStorage(w, r, req, remove)
		return nil
	}
	var err error
	if remove {
		if req.Kind == platformupdate.StorageReleases {
			err = a.store.WithReleaseCleanup(r.Context(), auth, run)
		} else {
			err = a.store.WithActiveAdminSession(r.Context(), auth, func(_ context.Context) error { return run(nil) })
		}
	} else {
		var themes []model.Theme
		if req.Kind == platformupdate.StorageReleases {
			themes, err = a.store.Themes.List(r.Context())
		}
		if err == nil {
			err = run(themes)
		}
	}
	if err != nil {
		a.adminError(w, r, err)
	}
}

func storageUnavailable(w http.ResponseWriter) {
	httprequest.WriteProblem(w, 503, "storage_unavailable", "The inventory or cleanup receipt is unavailable. Reload before retrying.")
}

func (a *API) proxyStorage(w http.ResponseWriter, r *http.Request, input platformupdate.StorageRequest, remove bool) {
	path := "/storage/list"
	if remove {
		path = "/storage/remove"
	}
	raw, _ := json.Marshal(input)
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, "http://updater"+path, bytes.NewReader(raw))
	if err != nil {
		storageUnavailable(w)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	client := platformupdate.Client(a.cfg.UpdaterSocket)
	defer client.CloseIdleConnections()
	res, err := client.Do(req)
	if err != nil {
		storageUnavailable(w)
		return
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusConflict {
		httprequest.WriteProblem(w, 409, "storage_changed", "An operation is active or the selection is stale or protected.")
		return
	}
	if res.StatusCode != http.StatusOK {
		storageUnavailable(w)
		return
	}
	var view platformupdate.StorageView
	body, err := io.ReadAll(io.LimitReader(res.Body, 2<<20+1))
	if err != nil || len(body) > 2<<20 || json.Unmarshal(body, &view) != nil || view.Items == nil || view.Enabled && !releaseID.MatchString(view.Revision) {
		storageUnavailable(w)
		return
	}
	if remove && (!view.Enabled || view.Revision == input.Revision || !verifiedRemoval(input.IDs, view)) {
		storageUnavailable(w)
		return
	}
	if view.Enabled {
		w.Header().Set("ETag", strconv.Quote("storage-"+view.Revision))
	}
	httprequest.WriteJSON(w, 200, view)
}

// The response must account for every requested ID exactly once. A success
// without a matching inventory change is not a verified deletion.
func verifiedRemoval(ids []string, view platformupdate.StorageView) bool {
	receipt := view.Last
	if receipt == nil || !slices.Equal(receipt.Selected, ids) || receipt.CompletedAt == "" {
		return false
	}
	present := make(map[string]bool, len(view.Items))
	for _, item := range view.Items {
		present[item.ID] = true
	}
	unverified := make(map[string]bool, len(ids))
	for _, id := range ids {
		unverified[id] = true
	}
	for _, id := range receipt.Removed {
		if !unverified[id] || present[id] {
			return false
		}
		delete(unverified, id)
	}
	for _, id := range receipt.Failed {
		if !unverified[id] || !present[id] {
			return false
		}
		delete(unverified, id)
	}
	return len(unverified) == 0
}
