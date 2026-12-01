package server

import (
	"context"
	"encoding/json"
	"errors"
	"html/template"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/buildrunner"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

type previewWrapperIssuer interface {
	WrapperEnabled() bool
	WrapperHostname() string
	IssueWrapper(uuid.UUID, uuid.UUID, string) (string, time.Time, error)
	LookupWrapper(string, string) (buildrunner.PreviewLease, error)
	FrameWrapper(string, string, string) (buildrunner.PreviewFrame, error)
}

func (a *API) previewHost(ctx context.Context, siteID, userID uuid.UUID) (string, error) {
	site, err := a.store.Sites.GetForUser(ctx, siteID, userID)
	if err != nil {
		return "", err
	}
	entry, err := a.store.GetCaddySite(ctx, siteID, userID)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return "", err
	}
	if err == nil && entry.Present && caddymanage.ManagedSiteKind(entry.SourceKey) != "" && a.cfg.CaddyControl != nil {
		if state, readErr := a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "inspect", SiteKey: entry.SourceKey}); readErr == nil && !state.RuntimeUncertain && !state.Drifted {
			if address, err := url.Parse(state.OriginURL); err == nil && buildrunner.ValidPreviewHost(address.Hostname()) {
				return address.Hostname(), nil
			}
		}
	}
	if err == nil && entry.Present {
		var definition struct {
			Hosts []string `json:"hosts"`
		}
		if json.Unmarshal(entry.Definition, &definition) == nil {
			for _, host := range definition.Hosts {
				host = strings.ToLower(host)
				if buildrunner.ValidPreviewHost(host) {
					return host, nil
				}
			}
		}
	}
	return site.Site.Slug, nil
}

func (a *API) previewHostRoutes(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		wrappers, ok := a.previews.(previewWrapperIssuer)
		if ok && wrappers.WrapperEnabled() && previewRequestHost(r) == wrappers.WrapperHostname() && wrappers.WrapperHostname() != "" {
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				w.Header().Set("Allow", "GET, HEAD")
				http.Error(w, "method not allowed", 405)
				return
			}
			if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
				http.NotFound(w, r)
				return
			}
			a.handlePreviewWrapper(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func previewRequestHost(r *http.Request) string {
	if strings.ContainsAny(r.Host, "/\\@?# \t\r\n") {
		return ""
	}
	parsed, err := url.Parse("http://" + r.Host)
	if err != nil {
		return ""
	}
	return strings.ToLower(parsed.Hostname())
}

func (a *API) handlePreviewWrapper(w http.ResponseWriter, r *http.Request) {
	wrappers, ok := a.previews.(previewWrapperIssuer)
	if !ok || !wrappers.WrapperEnabled() {
		http.NotFound(w, r)
		return
	}
	if previewRequestHost(r) == "" || previewRequestHost(r) != wrappers.WrapperHostname() {
		http.NotFound(w, r)
		return
	}
	parts := strings.SplitN(strings.TrimPrefix(r.URL.Path, "/"), "/", 2)
	host := parts[0]
	leaseToken := r.URL.Query().Get("lease")
	_, err := wrappers.LookupWrapper(leaseToken, host)
	if err != nil {
		httprequest.WriteProblem(w, 410, "preview_closed", "This preview lease is closed or expired. Open a new preview explicitly.")
		return
	}
	if r.URL.Query().Get("__fuyao_status") == "1" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	next := "/"
	if len(parts) == 2 {
		next += parts[1]
	}
	query := r.URL.Query()
	query.Del("lease")
	query.Del("__fuyao_status")
	if len(query) > 0 {
		next += "?" + query.Encode()
	}
	frame, err := wrappers.FrameWrapper(leaseToken, host, next)
	if err != nil {
		httprequest.WriteProblem(w, 410, "preview_closed", "This preview lease is closed or expired.")
		return
	}
	nonce, err := buildrunner.NewPreviewToken()
	if err != nil {
		httprequest.WriteProblem(w, 500, "internal_error", "Preview wrapper could not be rendered.")
		return
	}
	probe := "/" + host + "/?" + url.Values{"lease": {leaseToken}, "__fuyao_status": {"1"}}.Encode()
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; frame-src "+frame.Origin+"; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Cache-Control", "no-store")
	if err := previewWrapperTemplate.Execute(w, struct{ Host, Nonce, Origin, Entry, Probe, Instance, Prefix string }{host, nonce, frame.Origin, frame.EntryURL, probe, frame.InstanceID, "/" + host}); err != nil {
		a.logger.Error("render preview wrapper", "error", err)
	}
}

var previewWrapperTemplate = template.Must(template.New("preview-wrapper").Parse(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Fuyao Manager - {{.Host}}</title>
<style>
:root { color-scheme: light dark; }
html, body { margin: 0; block-size: 100%; }
body { display: grid; grid-template-rows: auto minmax(0, 1fr); background: Canvas; color: CanvasText; font: 14px system-ui; }
#notice { grid-row: 1; margin: 0; }
#notice:not(:empty) { padding: 12px 16px; border-block-end: 1px solid GrayText; }
#preview { grid-row: 2; display: block; inline-size: 100%; block-size: 100%; min-inline-size: 0; min-block-size: 0; border: 0; }
</style>
</head>
<body>
<p id="notice" role="status" tabindex="-1"></p>
<iframe id="preview" title="{{.Host}}" sandbox="allow-scripts allow-same-origin"></iframe>
<script nonce="{{.Nonce}}">
(() => {
	const frame = document.getElementById('preview');
	const notice = document.getElementById('notice');
	const origin = {{.Origin}}, instance = {{.Instance}}, prefix = {{.Prefix}}, probe = {{.Probe}};
	const chinese = navigator.language.startsWith('zh');
	document.documentElement.lang = chinese ? 'zh-CN' : 'en';
	let closed = false, busy = false, failures = 0, timer = 0;

	function finish() {
		closed = true;
		clearInterval(timer);
		const focusWasInFrame = document.activeElement === frame;
		frame.remove();
		notice.textContent = chinese ? '预览已关闭，请返回管理台重新开启。'
			: 'Preview closed. Return to the manager to open another preview.';
		if (focusWasInFrame) notice.focus({ preventScroll: true });
	}

	function showInterrupted() {
		if (++failures === 2) {
			notice.textContent = chinese ? '暂时无法确认预览状态。当前页面保留，正在重新连接。'
				: 'Cannot verify the preview right now. The page remains open while reconnecting.';
		}
	}

	async function check() {
		if (closed || busy) return;
		busy = true;
		const request = new AbortController();
		const timeout = setTimeout(() => request.abort(), 2500);
		try {
			const response = await fetch(probe, { credentials: 'same-origin', cache: 'no-store', signal: request.signal });
			if (response.status === 204) {
				if (failures >= 2) notice.textContent = '';
				failures = 0;
			} else if ([401, 403, 404, 410].includes(response.status)) {
				finish();
			} else {
				showInterrupted();
			}
		} catch {
			showInterrupted();
		} finally {
			clearTimeout(timeout);
			busy = false;
		}
	}

	addEventListener('message', (event) => {
		if (closed || event.source !== frame.contentWindow || event.origin !== origin ||
			event.data?.type !== 'fuyao-preview-route' || event.data?.instance !== instance ||
			typeof event.data.path !== 'string' || event.data.path.length > 4096) return;
		try {
			const url = new URL(event.data.path, origin);
			if (url.origin !== origin || !url.pathname.startsWith('/') || url.pathname.startsWith('//')) return;
			const own = new URL(location.href);
			const query = new URLSearchParams(url.search);
			query.delete('__fuyao_status');
			query.set('lease', own.searchParams.get('lease'));
			history.replaceState(null, '', prefix + url.pathname + '?' + query + url.hash);
		} catch {}
	});

	function start() {
		if (closed) return;
		clearInterval(timer);
		timer = setInterval(check, 1500);
		void check();
	}

	addEventListener('pagehide', () => clearInterval(timer));
	addEventListener('pageshow', start);
	const entry = new URL({{.Entry}});
	entry.hash = location.hash;
	frame.src = entry.href;
	start();
})();
</script>
</body>
</html>`))
