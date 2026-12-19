package platformupdate

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"syscall"
	"time"
)

const dockerSocket = "/var/run/docker.sock"

var dockerID = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
var dockerAPI = regexp.MustCompile(`^1\.[0-9]{2,3}$`)

// Only the independent updater can contact this fixed local socket. Each
// method and endpoint below is selected by the supervisor, never the caller.
type localDocker struct {
	client  *http.Client
	version string
}

func (d *localDocker) request(ctx context.Context, method, path string, target any) error {
	req, err := http.NewRequestWithContext(ctx, method, "http://docker"+path, nil)
	if err != nil {
		return errStorageUnavailable
	}
	res, err := d.client.Do(req)
	if err != nil {
		return errStorageUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return errStorageUnavailable
	}
	const max = 8 << 20
	data, err := io.ReadAll(io.LimitReader(res.Body, max+1))
	if err != nil || len(data) > max || json.Unmarshal(data, target) != nil {
		return errStorageUnavailable
	}
	return nil
}

type imageSummary struct {
	ID          string `json:"Id"`
	RepoTags    []string
	RepoDigests []string
	Created     int64
	Size        int64
}

func (d *localDocker) inventory(ctx context.Context, policy StoragePolicy) ([]StorageItem, error) {
	var info struct {
		APIVersion string `json:"ApiVersion"`
	}
	if err := d.request(ctx, http.MethodGet, "/version", &info); err != nil || !dockerAPI.MatchString(info.APIVersion) {
		return nil, errStorageUnavailable
	}
	d.version = "/v" + info.APIVersion
	var images []imageSummary
	var containers []struct{ ImageID, Image string }
	if err := d.request(ctx, http.MethodGet, d.version+"/images/json?all=1", &images); err != nil || images == nil {
		return nil, errStorageUnavailable
	}
	if err := d.request(ctx, http.MethodGet, d.version+"/containers/json?all=1", &containers); err != nil || containers == nil {
		return nil, errStorageUnavailable
	}
	active := make(map[string]bool)
	for _, c := range containers {
		if !dockerID.MatchString(c.ImageID) {
			return nil, errStorageUnavailable
		}
		active[c.ImageID] = true
		active[c.Image] = true
	}
	items := make([]StorageItem, 0, len(images))
	for _, img := range images {
		if !dockerID.MatchString(img.ID) || img.Size < 0 {
			return nil, errStorageUnavailable
		}
		tags := slices.Clone(img.RepoTags)
		slices.Sort(tags)
		item := StorageItem{ID: img.ID, Label: strings.Join(tags, ", "), Bytes: img.Size, CreatedAt: time.Unix(img.Created, 0).UTC().Format(time.RFC3339)}
		repository := ""
		if len(tags) == 1 {
			if index := strings.LastIndexByte(tags[0], ':'); index > strings.LastIndexByte(tags[0], '/') {
				repository = tags[0][:index]
			}
		}
		switch {
		case active[img.ID] || slices.ContainsFunc(tags, func(tag string) bool { return active[tag] }):
			item.Protected = "container"
		case len(tags) != 1 || tags[0] == "<none>:<none>" || len(img.RepoDigests) > 1 ||
			(len(img.RepoDigests) == 1 && !strings.HasPrefix(img.RepoDigests[0], repository+"@")):
			item.Protected = "shared"
		case !slices.Contains(policy.DockerRepositories, repository) || repository == "":
			item.Protected = "policy"
		case slices.Contains(policy.KeepImages, img.ID) || slices.Contains(policy.KeepImages, item.Label) ||
			slices.ContainsFunc(img.RepoDigests, func(digest string) bool { return slices.Contains(policy.KeepImages, digest) }):
			item.Protected = "reserved"
		}
		items = append(items, item)
	}
	return items, nil
}

func (m *Manager) dockerImages(ctx context.Context) ([]StorageItem, error) {
	d := localDocker{client: Client(dockerSocket)}
	defer d.client.CloseIdleConnections()
	items, err := d.inventory(ctx, m.cfg.Storage)
	if err != nil {
		return nil, err
	}
	if err = protectRadar(items); err != nil {
		return nil, err
	}
	return items, nil
}

const radarPrefix = "apple-watch-challenge-radar:"

func protectRadar(items []StorageItem) error {
	if !slices.ContainsFunc(items, func(item StorageItem) bool { return strings.HasPrefix(item.Label, radarPrefix) && item.Protected == "" }) {
		return nil
	}
	for _, path := range []string{"/srv/apple-watch-challenge-radar/staged-image", "/run/fuyao-radar-deploy-image", "/srv/apple-watch-challenge-radar/previous-image"} {
		data, err := os.ReadFile(path)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		name := strings.TrimSpace(string(data))
		if err != nil || !strings.HasPrefix(name, radarPrefix) || !shaPattern.MatchString(strings.TrimPrefix(name, radarPrefix)) {
			return errStorageUnavailable
		}
		for i, item := range items {
			if item.Label == name && item.Protected == "" {
				items[i].Protected = "reserved"
			}
		}
	}
	return nil
}

func (m *Manager) removeImage(ctx context.Context, item StorageItem) error {
	if strings.HasPrefix(item.Label, radarPrefix) {
		lock, err := os.OpenFile("/run/lock/fuyao-radar-operation.lock", os.O_CREATE|os.O_RDWR|syscall.O_NOFOLLOW, 0600)
		if err != nil {
			return errStorageUnavailable
		}
		defer lock.Close()
		if syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
			return errStorageChanged
		}
	}
	d := localDocker{client: Client(dockerSocket)}
	defer d.client.CloseIdleConnections()
	return d.remove(ctx, m.cfg.Storage, item)
}

func (d *localDocker) remove(ctx context.Context, policy StoragePolicy, item StorageItem) error {
	current, err := d.inventory(ctx, policy)
	if err != nil {
		return err
	}
	if err := protectRadar(current); err != nil {
		return err
	}
	if !slices.ContainsFunc(current, func(now StorageItem) bool {
		return now.ID == item.ID && now.Label == item.Label && now.Protected == "" && now.Bytes == item.Bytes
	}) {
		return errStorageChanged
	}
	// A container created since the scan must cause Docker to reject deletion.
	// Deleting by immutable ID also prevents a moved tag deleting another image.
	var receipt []struct{ Deleted string }
	if err = d.request(ctx, http.MethodDelete, d.version+"/images/"+item.ID+"?force=false&noprune=true", &receipt); err != nil {
		return err
	}
	if !slices.ContainsFunc(receipt, func(r struct{ Deleted string }) bool { return r.Deleted == item.ID }) {
		return errStorageUnavailable
	}
	return nil
}
