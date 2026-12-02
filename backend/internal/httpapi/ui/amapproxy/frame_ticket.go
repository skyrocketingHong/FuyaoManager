package amapproxy

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const frameTicketLifetime = time.Hour

// The expiration and random nonce are authenticated for this console origin.
// A process-local key invalidates old tickets when the service restarts.
type frameTicketKey [32]byte

func (key *frameTicketKey) signature(origin string, payload []byte) []byte {
	mac := hmac.New(sha256.New, key[:])
	mac.Write([]byte(origin))
	mac.Write(payload)
	return mac.Sum(nil)
}

func (key *frameTicketKey) issue(origin string, now time.Time) string {
	var payload [8 + 16]byte
	binary.BigEndian.PutUint64(payload[:8], uint64(now.Add(frameTicketLifetime).Unix()))
	rand.Read(payload[8:])
	return base64.RawURLEncoding.EncodeToString(append(payload[:], key.signature(origin, payload[:])...))
}

func (key *frameTicketKey) valid(ticket, origin string, now time.Time) bool {
	const payloadSize = 8 + 16
	if len(ticket) != base64.RawURLEncoding.EncodedLen(payloadSize+sha256.Size) {
		return false
	}
	signed, err := base64.RawURLEncoding.Strict().DecodeString(ticket)
	if err != nil || len(signed) != payloadSize+sha256.Size {
		return false
	}
	return hmac.Equal(key.signature(origin, signed[:payloadSize]), signed[payloadSize:]) &&
		int64(binary.BigEndian.Uint64(signed[:8])) > now.Unix()
}

func (key *frameTicketKey) serveTicket(w http.ResponseWriter, r *http.Request, origin string) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	origins := r.Header.Values("Origin")
	if len(origins) != 1 || origins[0] != origin {
		http.Error(w, "forbidden origin", http.StatusForbidden)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(struct {
		Ticket    string `json:"ticket"`
		ExpiresIn int    `json:"expiresIn"`
	}{key.issue(origin, time.Now()), int(frameTicketLifetime / time.Second)})
}

// Opaque documents normally omit Referer. JSONP script loads can also omit
// Origin, in which case the browser still identifies a cross-site script load.
func allowedTicketSource(r *http.Request, origin string) bool {
	referer := r.Referer()
	if referer != "" {
		parsed, err := url.Parse(referer)
		if err != nil || originOf(parsed) != origin {
			return false
		}
	}
	origins := r.Header.Values("Origin")
	if len(origins) > 0 {
		return len(origins) == 1 && (origins[0] == "null" || (referer != "" && origins[0] == origin))
	}
	return referer != "" || (r.Header.Get("Sec-Fetch-Site") == "cross-site" &&
		r.Header.Get("Sec-Fetch-Mode") == "no-cors" && r.Header.Get("Sec-Fetch-Dest") == "script")
}

func consoleOrigin(r *http.Request, configured string) string {
	if configured != "" {
		return configured
	}
	// The loopback development proxy preserves the browser-facing Host.
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}

func (key *frameTicketKey) servicePath(w http.ResponseWriter, r *http.Request, configured string) (string, bool) {
	origin := consoleOrigin(r, configured)
	resource := strings.TrimPrefix(r.URL.Path, PathPrefix)
	if framed, ok := strings.CutPrefix(resource, "frame/"); ok {
		ticket, path, found := strings.Cut(framed, "/")
		if !found || !key.valid(ticket, origin, time.Now()) || !allowedTicketSource(r, origin) {
			http.Error(w, "forbidden map frame", http.StatusForbidden)
			return "", false
		}
		if r.Header.Get("Origin") == "null" {
			w.Header().Set("Access-Control-Allow-Origin", "null")
		}
		return "/" + path, true
	}

	referer, _ := url.Parse(r.Referer())
	if configured != "" && originOf(referer) != configured {
		http.Error(w, "forbidden referer", http.StatusForbidden)
		return "", false
	}
	if isMapFrameRequest(r, referer, origin) {
		w.Header().Set("Access-Control-Allow-Origin", "null")
	}
	return "/" + resource, true
}
