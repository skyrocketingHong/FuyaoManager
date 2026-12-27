package content

import (
	"bytes"
	"errors"
	"testing"
)

func TestPaymentIdentityAndProjection(t *testing.T) {
	s, site := prepareIdentityStores(t)
	raw := []byte(`- {name: First, url: 'https://example.org/test', color: '#112233', icon: alipay, note: private}
- {name: Second, url: 'wxp://synthetic', color: '#345678', icon: wechat}
`)
	if _, err := s.WriteFile(site, RootContent, paymentFile, raw); err != nil {
		t.Fatal(err)
	}
	rows, etag, err := s.GetPayments(site)
	if err != nil {
		t.Fatal(err)
	}
	rows[0], rows[1] = rows[1], rows[0]
	off := false
	rows[0].Enabled = &off
	rows[1].URL = "https://example.org/new"
	rows[1].NameZh = "测试"
	saved, next, err := s.SavePayments(site, rows, etag)
	if err != nil || saved[1].Extra["note"] != "private" || etag == next {
		t.Fatalf("identity or private data lost: %v", err)
	}
	if _, _, err := s.SavePayments(site, rows, etag); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale write: %v", err)
	}
	raw, _, err = s.ReadFile(site, RootContent, paymentFile)
	if err != nil {
		t.Fatal(err)
	}
	public, err := PublicRecordYAML("payments", raw)
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"_fuyaoUuid", "private", "synthetic", "enabled"} {
		if bytes.Contains(public, []byte(s)) {
			t.Fatalf("leaked field %s", s)
		}
	}
	if !bytes.Contains(public, []byte("测试")) || !bytes.Contains(public, []byte("https://example.org/new")) {
		t.Fatal("missing public fields")
	}
}

func TestPaymentURLs(t *testing.T) {
	for _, link := range []string{"javascript:alert(1)", "data:,x", "//example.org", "https://user@example.org", "http://example.org", "wxp://synthetic", "https://a\\@b", "https://example.org/\n"} {
		p := Payment{Name: "Test", URL: link, Icon: "qq", Color: "#112233"}
		if p.valid() {
			t.Errorf("accepted invalid scheme or authority: %q", link)
		}
	}
}

func TestDuplicatePaymentIdentity(t *testing.T) {
	row := Payment{Name: "One", URL: "https://example.org/pay", Color: "#112233", Icon: "qq"}
	if validatePayments([]Payment{row, row}) == nil {
		t.Fatal("duplicate channel accepted")
	}
}
