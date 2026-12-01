package caddymanage

import (
	"bytes"
	"context"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strconv"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

type acquiredEntrance struct {
	DiscoveryKey string
	SourceFile   string
	Original     []byte
	StaticRoot   string
	Entrance     Entrance
}

func withinDirectory(path, root string) bool {
	if root == "" || !filepath.IsAbs(root) || root == "/" || filepath.Clean(root) != root {
		return false
	}
	relative, err := filepath.Rel(root, path)
	return err == nil && !filepath.IsAbs(relative) && relative != "." && relative != ".." && !strings.HasPrefix(relative, ".."+string(os.PathSeparator))
}

func (p entrancePolicy) permitsStaticRoot(path string) bool {
	real, err := filepath.EvalSymlinks(path)
	if err != nil || real != path || !filepath.IsAbs(path) || path == "/" {
		return false
	}
	info, err := os.Stat(path)
	if err != nil || !info.IsDir() {
		return false
	}
	for _, base := range p.AdoptStaticRoots {
		if base != "/" && filepath.IsAbs(base) && filepath.Clean(base) == base && (base == path || withinDirectory(path, base)) {
			return true
		}
	}
	return false
}

func (e *Engine) loadAcquisition(key string) (*acquiredEntrance, error) {
	var record acquiredEntrance
	err := e.readRecord(filepath.Join(e.stateRoot, "entrance-origins", key+".json"), &record)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &record, nil
}

// Acquisition writes only root-private ownership metadata. The original
// imported bytes and running configuration stay untouched until deployment.
func (e *Engine) importEntrance(ctx context.Context, r Request) (Result, error) {
	cfg, err := e.readEntrancePolicy()
	if err != nil {
		return Result{}, err
	}
	if !filepath.IsAbs(cfg.AdoptionRoot) || cfg.AdoptionRoot == "/" {
		return Result{}, ErrUnsupported
	}
	master, err := e.trustedFile(cfg.MasterFile)
	if err != nil {
		return Result{}, err
	}
	active, err := e.runner.Adapt(ctx, cfg.MasterFile)
	if err != nil {
		return Result{}, ErrValidation
	}
	if err = e.checkActive(ctx, policy{Registration: Registration{MasterFile: cfg.MasterFile}}); err != nil {
		return Result{}, err
	}
	sites, err := caddyconfig.Parse(active)
	if err != nil {
		return Result{}, ErrValidation
	}
	var target *caddyconfig.Site
	for i := range sites {
		if sites[i].ID == r.SiteKey {
			target = &sites[i]
			break
		}
	}
	if target == nil || target.ManagedKey != "" || target.DuplicateCount > 1 || protectedEntry(*target) || len(target.Hosts) == 0 || len(target.Listen) != 1 {
		return Result{}, ErrUnsupported
	}
	if _, err := os.Lstat(filepath.Join(e.registryRoot, r.SiteKey+".json")); !errors.Is(err, os.ErrNotExist) {
		return Result{}, ErrUnsupported
	}
	for _, host := range target.Hosts {
		if !cfg.permitsHost(host) {
			return Result{}, ErrPermission
		}
	}
	data, block, _, _, src, err := e.importedBlock(ctx, master, *target, sites)
	if err != nil || !withinDirectory(src, cfg.AdoptionRoot) || src == cfg.SourceFile || !filepath.IsAbs(src) {
		return Result{}, ErrUnsupported
	}
	if _, err := liveMasterTemplate(master, src); err != nil {
		return Result{}, ErrUnsupported
	}
	if _, err := liveMasterTemplate(master, cfg.SourceFile); err != nil {
		return Result{}, ErrUnsupported
	}
	for _, other := range sites {
		if other.ID != target.ID && blockMatches(*block, other) {
			return Result{}, ErrUnsupported
		}
	}
	before, err := sourceTokens(data[:block.start])
	if err != nil {
		return Result{}, err
	}
	after, err := sourceTokens(data[block.end:])
	if err != nil {
		return Result{}, err
	}
	for _, token := range append(before, after...) {
		if token.text != "\n" {
			return Result{}, ErrUnsupported
		}
	}
	kind := string(target.Kind)
	key := ManagedSiteKey(kind, r.SiteID)
	if key == "" {
		return Result{}, ErrUnsupported
	}
	record := acquiredEntrance{DiscoveryKey: r.SiteKey, SourceFile: src, Original: data, StaticRoot: target.Root}
	record.Entrance, err = parseImportedEntrance(data, *block, *target, cfg)
	if err != nil {
		return Result{}, err
	}
	if kind == "static" && !cfg.permitsStaticRoot(target.Root) {
		return Result{}, ErrPermission
	}
	p, err := e.managedPolicy(key, kind)
	if err != nil {
		return Result{}, err
	}
	if p.origin != nil && !reflect.DeepEqual(*p.origin, record) {
		return Result{}, ErrConflict
	}
	if e.runner.Validate(ctx, cfg.MasterFile) != nil {
		return Result{}, ErrValidation
	}
	// Exercise the same finite renderer used for all subsequent address edits.
	settings, _ := NormalizeSettings(Settings{Entrance: &record.Entrance})
	if _, err = e.renderSite(p, settings, ""); err != nil {
		return Result{}, err
	}
	claim := filepath.Join(e.stateRoot, "entrance-claims", Digest([]byte(src))+".json")
	var claimant string
	if err = e.readRecord(claim, &claimant); err == nil && claimant != key {
		return Result{}, ErrConflict
	} else if err != nil && !errors.Is(err, os.ErrNotExist) {
		return Result{}, err
	}
	out := Result{Registered: true, SourceDigest: Digest(data), Settings: settings}
	if r.Operation == "entrance-candidate" {
		return out, nil
	}
	if r.ExpectedDigest != Digest(data) {
		return Result{}, ErrConflict
	}
	current, err := e.trustedFile(src)
	if err != nil || !bytes.Equal(current, data) {
		return Result{}, ErrConflict
	}
	if err = e.writeRecord(claim, key); err != nil {
		return Result{}, err
	}
	if err = e.writeRecord(filepath.Join(e.stateRoot, "entrance-origins", key+".json"), record); err != nil {
		return Result{}, err
	}
	return out, nil
}

func parseImportedEntrance(data []byte, block sourceBlock, site caddyconfig.Site, policy entrancePolicy) (Entrance, error) {
	v := Entrance{Enabled: true, Hosts: append([]string{}, site.Hosts...)}
	sort.Strings(v.Hosts)
	tokens, err := sourceTokens(data[block.open:block.end])
	if err != nil {
		return v, err
	}
	var args []string
	lines := map[string][]string{}
	for _, token := range tokens {
		if token.text == "{" {
			return v, ErrUnsupported
		}
		if token.text == "\n" || token.text == "}" {
			if len(args) > 0 {
				if _, ok := lines[args[0]]; ok {
					return v, ErrUnsupported
				}
				lines[args[0]] = args[1:]
				args = nil
			}
			if token.text == "}" {
				break
			}
			continue
		}
		args = append(args, token.text)
	}
	bind := "*"
	if param, ok := lines["bind"]; ok {
		if len(param) != 1 {
			return v, ErrUnsupported
		}
		bind = param[0]
		delete(lines, "bind")
	}
	for _, address := range block.addresses {
		if !strings.Contains(address, "://") {
			address = "https://" + address
		}
		u, err := url.Parse(address)
		if err != nil || !policy.permitsHost(u.Hostname()) {
			return v, ErrUnsupported
		}
		port := u.Port()
		if port == "" {
			if u.Scheme == "http" {
				port = "80"
			} else {
				port = "443"
			}
		}
		matching := ""
		for _, l := range policy.Listeners {
			if l.IP == bind && strconv.Itoa(l.Port) == port && l.Protocol == u.Scheme {
				if matching != "" {
					return v, ErrUnsupported
				}
				matching = l.ID
			}
		}
		if matching == "" || (v.Listener != "" && matching != v.Listener) {
			return v, ErrUnsupported
		}
		v.Listener = matching
	}
	switch site.Kind {
	case caddyconfig.KindStatic:
		if len(lines) != 2 {
			return v, ErrUnsupported
		}
		root, ok := lines["root"]
		if !ok || !((len(root) == 1 && root[0] == site.Root) || (len(root) == 2 && root[0] == "*" && root[1] == site.Root)) {
			return v, ErrUnsupported
		}
		if args, ok := lines["file_server"]; !ok || len(args) != 0 {
			return v, ErrUnsupported
		}
	case caddyconfig.KindRedirect:
		args := lines["redir"]
		if len(lines) != 1 || len(args) < 1 || len(args) > 2 || site.Redirect == nil || site.Redirect.TargetRedacted {
			return v, ErrUnsupported
		}
		v.RedirectURL = args[0]
		v.KeepURI = strings.HasSuffix(v.RedirectURL, "{uri}")
		v.RedirectURL = strings.TrimSuffix(v.RedirectURL, "{uri}")
		v.RedirectStatus = site.Redirect.StatusCode
		if strings.ContainsAny(v.RedirectURL, "?#") {
			return v, ErrUnsupported
		}
	case caddyconfig.KindReverseProxy:
		args := lines["reverse_proxy"]
		if len(lines) != 1 || len(args) != 1 {
			return v, ErrUnsupported
		}
		target := args[0]
		if !strings.Contains(target, "://") {
			target = "http://" + target
		}
		for id, upstream := range policy.Upstreams {
			if upstream == target {
				if v.Upstream != "" {
					return v, ErrUnsupported
				}
				v.Upstream = id
			}
		}
		if v.Upstream == "" {
			return v, ErrPermission
		}
	default:
		return v, ErrUnsupported
	}
	return v, nil
}
