// A managed entrance occupies one marked block in a root-owned import. The
// registration grants address ranges and named proxy targets once per host.
package caddymanage

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

type Entrance struct {
	Enabled        bool     `json:"enabled"`
	Hosts          []string `json:"hosts"`
	Listener       string   `json:"listener"`
	RedirectURL    string   `json:"redirectUrl,omitempty"`
	RedirectStatus int      `json:"redirectStatus,omitempty"`
	KeepURI        bool     `json:"keepUri,omitempty"`
	Upstream       string   `json:"upstream,omitempty"`
}

type EntranceListener struct {
	ID       string `json:"id"`
	IP       string `json:"ip"`
	Port     int    `json:"port"`
	Protocol string `json:"protocol"`
}

type EntranceOptions struct {
	Domains   []string           `json:"domains"`
	Listeners []EntranceListener `json:"listeners"`
	Upstreams []string           `json:"upstreams"`
}

// Paths and upstream dial addresses are never returned by the control helper.
type entrancePolicy struct {
	AdoptionRoot       string             `json:"adoptionRoot,omitempty"`
	AdoptStaticRoots   []string           `json:"adoptStaticRoots,omitempty"`
	MasterFile         string             `json:"masterFile"`
	SourceFile         string             `json:"sourceFile"`
	Domains            []string           `json:"domains"`
	Listeners          []EntranceListener `json:"listeners"`
	Upstreams          map[string]string  `json:"upstreams"`
	ReleasesRoot       string             `json:"releasesRoot"`
	BuildsRoot         string             `json:"buildsRoot"`
	SourceUID          uint32             `json:"sourceUid"`
	AllowedThemes      []string           `json:"allowedThemes"`
	AllowStaticPackage bool               `json:"allowStaticPackage"`
}

func ManagedSiteKey(kind, id string) string {
	if !canonicalUUID(id) || !oneOf(kind, "static", "redirect", "reverse_proxy") {
		return ""
	}
	return "managed-" + kind + "-" + id
}

func ManagedSiteKind(key string) string {
	for _, kind := range []string{"static", "redirect", "reverse_proxy"} {
		prefix := "managed-" + kind + "-"
		if rest, ok := strings.CutPrefix(key, prefix); ok && canonicalUUID(rest) {
			return kind
		}
	}
	return ""
}

var dnsName = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)

func validHost(s string) bool {
	if ip, err := netip.ParseAddr(s); err == nil {
		return ip.Zone() == "" && ip.String() == s && !ip.IsUnspecified() && !ip.IsMulticast()
	}
	return len(s) > 0 && len(s) <= 253 && dnsName.MatchString(s)
}

func (p entrancePolicy) permitsHost(host string) bool {
	if !validHost(host) || host == caddyconfig.PublicPageHost || strings.HasSuffix(host, "."+caddyconfig.PublicPageHost) {
		return false
	}
	for _, entry := range p.Domains {
		if entry == host {
			return true
		}
		if suffix, wildcard := strings.CutPrefix(entry, "*."); wildcard && strings.HasSuffix(host, "."+suffix) && !strings.Contains(strings.TrimSuffix(host, "."+suffix), ".") {
			return true
		}
	}
	return false
}

func (e *Engine) readEntrancePolicy() (entrancePolicy, error) {
	var p entrancePolicy
	err := e.readRecord(filepath.Join(filepath.Dir(e.registryRoot), "entrances.json"), &p)
	if errors.Is(err, os.ErrNotExist) {
		return p, ErrNotRegistered
	}
	if err != nil {
		return p, err
	}
	if !filepath.IsAbs(p.MasterFile) || !filepath.IsAbs(p.SourceFile) || p.MasterFile == p.SourceFile || filepath.Ext(p.SourceFile) != ".caddy" || len(p.Domains) == 0 || len(p.Domains) > 256 || len(p.Listeners) == 0 || len(p.Listeners) > 64 || len(p.Upstreams) > 128 {
		return p, ErrPermission
	}
	for _, domain := range p.Domains {
		if !validHost(strings.TrimPrefix(domain, "*.")) {
			return p, ErrPermission
		}
	}
	seen := map[string]bool{}
	for _, l := range p.Listeners {
		ip, err := netip.ParseAddr(l.IP)
		if (l.IP != "*" && (err != nil || ip.Zone() != "" || ip.String() != l.IP || ip.IsMulticast())) || !keyPattern.MatchString(l.ID) || seen[l.ID] || l.Port < 1 || l.Port > 65535 || !oneOf(l.Protocol, "http", "https") {
			return p, ErrPermission
		}
		seen[l.ID] = true
	}
	for id, target := range p.Upstreams {
		u, err := url.Parse(target)
		if !keyPattern.MatchString(id) || err != nil || !oneOf(u.Scheme, "http", "https") || !validHost(u.Hostname()) || u.Port() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || strings.ContainsAny(target, "{}\x24\x60\\\r\n\t ") {
			return p, ErrPermission
		}
		if forbiddenUpstream(u.Hostname(), u.Port()) {
			return p, ErrPermission
		}
		port, err := strconv.Atoi(u.Port())
		if err != nil || port < 1 || port > 65535 {
			return p, ErrPermission
		}
	}
	return p, nil
}

func (p *entrancePolicy) options() *EntranceOptions {
	upstreams := make([]string, 0, len(p.Upstreams))
	for id := range p.Upstreams {
		upstreams = append(upstreams, id)
	}
	sort.Strings(upstreams)
	return &EntranceOptions{Domains: p.Domains, Listeners: p.Listeners, Upstreams: upstreams}
}

func (e *Engine) managedPolicy(key, kind string) (policy, error) {
	p := policy{}
	config, err := e.readEntrancePolicy()
	if err != nil {
		return p, err
	}
	p.entrance = &config
	p.Kind = kind
	p.SiteKey = key
	p.MasterFile = config.MasterFile
	p.SourceFile = config.SourceFile
	p.origin, err = e.loadAcquisition(key)
	if err != nil {
		return p, err
	}
	if p.origin != nil {
		if !withinDirectory(p.origin.SourceFile, config.AdoptionRoot) || (kind == "static" && !config.permitsStaticRoot(p.origin.StaticRoot)) {
			return p, ErrPermission
		}
		p.SourceFile = p.origin.SourceFile
	}
	p.master, err = e.trustedFile(p.MasterFile)
	if err != nil {
		return p, err
	}
	p.masterTemplate, err = liveMasterTemplate(p.master, p.SourceFile)
	if err != nil {
		return p, err
	}
	file, err := e.trustedFile(p.SourceFile)
	if err != nil {
		return p, err
	}
	p.before, p.source, p.after, err = entranceBlock(file, key)
	if err != nil {
		return p, err
	}
	p.InitialDigest = Digest(nil)
	if p.origin != nil {
		p.source = file
		p.before = nil
		p.after = nil
		p.InitialDigest = Digest(p.origin.Original)
	}
	if kind == "static" {
		p.StaticRoot = filepath.Join(e.stateRoot, "empty")
		if err = e.ensureDir(p.StaticRoot, 0750); err != nil {
			return p, err
		}
		if p.origin != nil {
			p.StaticRoot = p.origin.StaticRoot
		}
		p.Capabilities = Capabilities{Compression: true, CacheControl: true, SecurityHeaders: true}
		p.base = []byte("__FUYAO_COMPRESSION__\n__FUYAO_CACHE_CONTROL__\n__FUYAO_SECURITY_HEADERS__\nroot * __FUYAO_PUBLISH_SITE__\n" + PublicationFallbackMarker + "\nfile_server\n")
		if len(config.AllowedThemes) > 0 || config.AllowStaticPackage {
			p.Publication = &Publication{SiteID: strings.TrimPrefix(key, "managed-static-"), SourceUID: config.SourceUID, ReleasesRoot: config.ReleasesRoot, BuildsRoot: config.BuildsRoot, AllowedThemes: config.AllowedThemes, AllowStaticPackage: config.AllowStaticPackage, FallbackMarker: PublicationFallbackMarker, Paths: []PublishPath{{Marker: "__FUYAO_PUBLISH_SITE__", Preserve: strconv.Quote(p.StaticRoot)}}}
			if err = validatePublication(p.Publication); err != nil {
				return p, err
			}
		} else {
			p.base = bytes.ReplaceAll(p.base, []byte("__FUYAO_PUBLISH_SITE__"), []byte(strconv.Quote(p.StaticRoot)))
			p.base = bytes.ReplaceAll(p.base, []byte(PublicationFallbackMarker), nil)
		}
	}
	raw, err := json.Marshal(config)
	if err != nil {
		return p, err
	}
	p.digest = Digest(append(raw, p.master...))
	return p, nil
}

// Blocks contain only our generated directives; markers line up at line starts.
func entranceBlock(file []byte, key string) (before, body, after []byte, err error) {
	head := []byte("# begin " + key + "\n")
	tail := []byte("# end " + key + "\n")
	start := bytes.Index(file, head)
	end := bytes.Index(file, tail)
	if start < 0 && end < 0 {
		if len(file) > 0 && file[len(file)-1] != '\n' {
			return nil, nil, nil, ErrConflict
		}
		return file, nil, nil, nil
	}
	if bytes.Count(file, head) != 1 || bytes.Count(file, tail) != 1 || start < 0 || end < start+len(head) || (start > 0 && file[start-1] != '\n') || file[end-1] != '\n' {
		return nil, nil, nil, ErrConflict
	}
	return file[:start], file[start+len(head) : end], file[end+len(tail):], nil
}

func (p policy) fileContent(body []byte) []byte {
	if p.entrance == nil || p.origin != nil {
		return body
	}
	if len(body) == 0 {
		return bytes.Join([][]byte{p.before, p.after}, nil)
	}
	return bytes.Join([][]byte{p.before, []byte("# begin " + p.SiteKey + "\n"), body, []byte("# end " + p.SiteKey + "\n"), p.after}, nil)
}

func (e *Engine) renderSite(p policy, settings Settings, release string) ([]byte, error) {
	if p.entrance == nil {
		if settings.Entrance != nil {
			return nil, ErrUnsupported
		}
		return e.renderPublication(p, settings, release)
	}
	if p.Kind != "static" && (settings.Compression != "preserve" || settings.CacheControl != "preserve" || settings.SecurityHeaders != "preserve") {
		return nil, ErrUnsupported
	}
	v := settings.Entrance
	if v == nil {
		return nil, nil
	}
	config := p.entrance
	var l EntranceListener
	for _, listener := range config.Listeners {
		if listener.ID == v.Listener {
			l = listener
		}
	}
	if l.ID == "" || len(v.Hosts) == 0 || len(v.Hosts) > 16 {
		return nil, ErrInvalidRequest
	}
	seen := map[string]bool{}
	var addresses []string
	for _, host := range v.Hosts {
		if seen[host] || !config.permitsHost(host) {
			return nil, ErrPermission
		}
		seen[host] = true
		addresses = append(addresses, l.Protocol+"://"+net.JoinHostPort(host, strconv.Itoa(l.Port)))
	}
	var directives string
	switch p.Kind {
	case "static":
		if v.RedirectURL != "" || v.RedirectStatus != 0 || v.KeepURI || v.Upstream != "" {
			return nil, ErrInvalidRequest
		}
		body, err := e.renderPublication(p, settings, release)
		if err != nil {
			return nil, err
		}
		directives = string(body)
	case "redirect":
		u, err := url.Parse(v.RedirectURL)
		if err != nil || u.User != nil || !oneOf(u.Scheme, "http", "https") || !validHost(u.Hostname()) || len(v.RedirectURL) > 2048 || strings.ContainsAny(v.RedirectURL, "\x00\r\n\t \x22\x60\\{}\x24") || v.Upstream != "" || (v.RedirectStatus != 301 && v.RedirectStatus != 302 && v.RedirectStatus != 307 && v.RedirectStatus != 308) {
			return nil, ErrInvalidRequest
		}
		if u.Port() != "" {
			n, err := strconv.Atoi(u.Port())
			if err != nil || n < 1 || n > 65535 {
				return nil, ErrInvalidRequest
			}
		}
		target := v.RedirectURL
		if v.KeepURI {
			if (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery {
				return nil, ErrInvalidRequest
			}
			target = strings.TrimSuffix(target, "/") + "{uri}"
		}
		if seen[u.Hostname()] && u.Scheme == l.Protocol && (u.Port() == strconv.Itoa(l.Port) || (u.Port() == "" && ((l.Protocol == "https" && l.Port == 443) || (l.Protocol == "http" && l.Port == 80)))) {
			return nil, ErrInvalidRequest
		}
		directives = fmt.Sprintf("redir %s %d\n", strconv.Quote(target), v.RedirectStatus)
	case "reverse_proxy":
		target, ok := config.Upstreams[v.Upstream]
		if !ok || v.RedirectURL != "" || v.RedirectStatus != 0 || v.KeepURI {
			return nil, ErrInvalidRequest
		}
		directives = "reverse_proxy " + strconv.Quote(target) + "\n"
	default:
		return nil, ErrUnsupported
	}
	if !v.Enabled {
		return nil, nil
	}
	if p.origin != nil && release == "" && settings.Compression == "preserve" && settings.SecurityHeaders == "preserve" && settings.CacheControl == "preserve" && reflect.DeepEqual(v, &p.origin.Entrance) {
		return p.origin.Original, nil
	}
	bind := ""
	if l.IP != "*" {
		bind = "bind " + l.IP + "\n"
	}
	return []byte(strings.Join(addresses, ", ") + " {\n" + bind + "vars fuyao_managed_site " + p.SiteKey + "\n" + directives + "}\n"), nil
}

func entranceConflict(config []byte, p policy, change *Entrance) error {
	if p.entrance == nil || change == nil || !change.Enabled {
		return nil
	}
	var listener EntranceListener
	for _, l := range p.entrance.Listeners {
		if l.ID == change.Listener {
			listener = l
		}
	}
	sites, err := caddyconfig.Parse(config)
	if err != nil {
		return ErrValidation
	}
	for _, site := range sites {
		if site.ManagedKey == p.SiteKey || (p.origin != nil && bytes.Equal(p.source, p.origin.Original) && site.ID == p.origin.DiscoveryKey) {
			continue
		}
		for _, binding := range site.Listen {
			network, address, found := strings.Cut(binding, "/")
			if !found {
				address = binding
			} else if !oneOf(network, "tcp", "tcp4", "tcp6") {
				continue
			}
			ip, port, err := net.SplitHostPort(address)
			if err != nil {
				return ErrValidation
			}
			if port != strconv.Itoa(listener.Port) {
				continue
			}
			anyIP := func(s string) bool { return s == "*" || s == "" || s == "0.0.0.0" || s == "::" }
			if !anyIP(ip) && !anyIP(listener.IP) && ip != listener.IP {
				continue
			}
			if len(site.Hosts) == 0 {
				return ErrConflict
			}
			for _, h := range change.Hosts {
				for _, taken := range site.Hosts {
					if taken == h || taken == "*" || (strings.HasPrefix(taken, "*.") && strings.HasSuffix(h, taken[1:])) {
						return ErrConflict
					}
				}
			}
		}
	}
	return nil
}

func (p policy) listenerFor(v *Entrance) *EntranceListener {
	if v == nil || p.entrance == nil {
		return nil
	}
	for _, l := range p.entrance.Listeners {
		if l.ID == v.Listener {
			return &l
		}
	}
	return nil
}

func entranceURL(v *Entrance, l *EntranceListener) string {
	if v == nil || !v.Enabled || len(v.Hosts) == 0 || l == nil || !oneOf(l.Protocol, "http", "https") || !validHost(v.Hosts[0]) || l.ID != v.Listener {
		return ""
	}
	host := v.Hosts[0]
	if (l.Protocol == "http" && l.Port != 80) || (l.Protocol == "https" && l.Port != 443) {
		host = net.JoinHostPort(host, strconv.Itoa(l.Port))
	} else if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	return (&url.URL{Scheme: l.Protocol, Host: host}).String()
}

func forbiddenUpstream(host, port string) bool {
	if host == caddyconfig.PublicPageHost || strings.HasSuffix(host, "."+caddyconfig.PublicPageHost) {
		return true
	}
	ip, err := netip.ParseAddr(host)
	if err == nil && (ip.IsLinkLocalUnicast() || ip.IsMulticast() || ip.IsUnspecified()) {
		return true
	}
	return (host == "localhost" || strings.HasSuffix(host, ".localhost") || ip.IsLoopback()) && (port == "2019" || port == "8787")
}
