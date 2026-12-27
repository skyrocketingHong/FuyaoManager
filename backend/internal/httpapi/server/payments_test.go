package server

import "testing"

func TestPaymentOwnerAndETag(t *testing.T) {
	env, c, siteID := contentWorld(t)
	path := "/api/v1/sites/" + siteID + "/content/payments"
	status, h, _ := c.do("GET", path, nil, nil)
	if status != 200 || h.Get("ETag") == "" || h.Get("Cache-Control") != "no-store" {
		t.Fatalf("get: %d", status)
	}
	update := map[string]any{"payments": []map[string]string{{"name": "Test", "color": "#123456", "icon": "wechat", "url": "wxp://synthetic"}}}
	match := map[string]string{"If-Match": h.Get("ETag")}
	if status, _, _ := c.do("PUT", path, update, nil); status != 428 {
		t.Fatalf("missing etag: %d", status)
	}
	if status, _, _ := c.do("PUT", path, update, match); status != 200 {
		t.Fatalf("save: %d", status)
	}
	if status, _, _ := c.do("PUT", path, update, match); status != 412 {
		t.Fatalf("stale etag: %d", status)
	}
	user, token, csrf := env.createUserSession("other-editor")
	if _, err := env.pool.Exec(t.Context(), `INSERT INTO site_memberships (site_id, user_id, role) VALUES ($1,$2,'editor')`, mustUUID(siteID), user.ID); err != nil {
		t.Fatal(err)
	}
	other := env.clientFor(token, csrf)
	if status, _, _ := other.do("GET", path, nil, nil); status != 403 {
		t.Fatalf("editor read: %d", status)
	}
	if status, _, _ := other.do("PUT", path, update, match); status != 403 {
		t.Fatalf("editor write: %d", status)
	}
}
