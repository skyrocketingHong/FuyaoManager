package server

import (
	"context"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

type caddyProbe struct {
	OriginURL  string   `json:"originUrl"`
	Status     string   `json:"status"`
	HTTPStatus int      `json:"httpStatus,omitempty"`
	DNSStatus  string   `json:"dnsStatus"`
	Addresses  []string `json:"addresses"`
}

func (a *API) handleCaddyProbe(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	id, ok := parseSiteID(w, r)
	if !ok || !a.entranceAvailable(w) {
		return
	}
	site, err := a.store.Sites.GetForUser(r.Context(), id, auth.User.ID)
	if err != nil {
		writeSiteLookupError(w, err)
		return
	}
	if site.Role != model.RoleOwner || auth.User.PlatformRole != model.PlatformRoleAdmin {
		a.caddyError(w, r, store.ErrOperatorForbidden)
		return
	}
	c, err := a.store.GetCaddySite(r.Context(), id, auth.User.ID)
	if err != nil {
		a.caddyError(w, r, err)
		return
	}
	if caddymanage.ManagedSiteKind(c.SourceKey) == "" || !c.Present {
		a.caddyError(w, r, caddymanage.ErrUnsupported)
		return
	}
	m, err := a.store.GetCaddyManagement(r.Context(), id)
	if err != nil {
		a.caddyError(w, r, err)
		return
	}
	root, err := a.cfg.CaddyControl(r.Context(), caddymanage.Request{Operation: "inspect", SiteKey: c.SourceKey})
	if err != nil {
		a.caddyError(w, r, err)
		return
	}
	if m == nil || !root.Registered || root.Drifted || root.RuntimeUncertain || root.SourceDigest != m.SourceDigest || root.RootRevisionID != m.RootRevisionID {
		a.caddyError(w, r, caddymanage.ErrConflict)
		return
	}
	result, err := probeCaddyEntrance(r.Context(), root.OriginURL, c.Kind, root.Settings.Entrance, root.AppliedListener)
	if err != nil {
		a.caddyError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httprequest.WriteJSON(w, http.StatusOK, result)
}

func probeCaddyEntrance(ctx context.Context, origin, kind string, entry *caddymanage.Entrance, listener *caddymanage.EntranceListener) (caddyProbe, error) {
	result := caddyProbe{OriginURL: origin, Status: "unreachable", DNSStatus: "unresolved", Addresses: []string{}}
	if entry == nil || !entry.Enabled || listener == nil || listener.ID != entry.Listener || len(entry.Hosts) == 0 {
		return result, caddymanage.ErrUnsupported
	}
	listenIP := listener.IP
	if listenIP == "*" {
		listenIP = "127.0.0.1"
	}
	ip, ipErr := netip.ParseAddr(listenIP)
	u, urlErr := url.Parse(origin)
	if ipErr != nil || ip.Zone() != "" || listener.Port < 1 || listener.Port > 65535 || urlErr != nil || u.User != nil || u.Hostname() != entry.Hosts[0] || u.Scheme != listener.Protocol || (u.Scheme != "http" && u.Scheme != "https") {
		return result, caddymanage.ErrValidation
	}
	port := strconv.Itoa(listener.Port)
	if u.Port() != port && !(u.Port() == "" && ((u.Scheme == "https" && port == "443") || (u.Scheme == "http" && port == "80"))) {
		return result, caddymanage.ErrValidation
	}
	if ip.IsUnspecified() {
		if ip.Is4() {
			ip = netip.MustParseAddr("127.0.0.1")
		} else {
			ip = netip.IPv6Loopback()
		}
	}
	if _, err := netip.ParseAddr(u.Hostname()); err == nil {
		result.DNSStatus = "ip"
	} else {
		dnsCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		addresses, err := net.DefaultResolver.LookupNetIP(dnsCtx, "ip", u.Hostname())
		cancel()
		if err == nil && len(addresses) > 0 {
			result.DNSStatus = "resolved"
			for _, address := range addresses[:min(len(addresses), 16)] {
				result.Addresses = append(result.Addresses, address.String())
			}
		}
	}
	u.Path = "/"
	u.RawPath, u.RawQuery, u.Fragment = "", "", ""
	if kind == "redirect" && entry.KeepURI {
		u.Path, u.RawQuery = "/fuyao-route-check", "verify=1"
	}
	dial := net.Dialer{}
	transport := &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return dial.DialContext(ctx, "tcp", net.JoinHostPort(ip.String(), port))
	}}
	defer transport.CloseIdleConnections()
	client := http.Client{Transport: transport, Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return result, caddymanage.ErrValidation
	}
	res, err := client.Do(req)
	if err != nil {
		return result, nil
	}
	defer res.Body.Close()
	result.HTTPStatus = res.StatusCode
	result.Status = "unexpected"
	if kind == "redirect" {
		want := entry.RedirectURL
		if entry.KeepURI {
			want = strings.TrimSuffix(want, "/") + u.RequestURI()
		}
		if res.StatusCode == entry.RedirectStatus && res.Header.Get("Location") == want {
			result.Status = "verified"
		}
	} else if res.StatusCode >= 200 && res.StatusCode < 300 {
		result.Status = "verified"
	}
	return result, nil
}
