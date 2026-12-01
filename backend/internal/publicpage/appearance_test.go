package publicpage

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestConcurrentSavesPublishOneAppearance(t *testing.T) {
	dir := t.TempDir()
	s := New(dir)
	initial, initialDigest, err := s.Read()
	if err != nil || initial != (Appearance{ColorScheme: "system", Background: "aurora"}) || initialDigest == "" {
		t.Fatalf("read default = %+v, %q, %v", initial, initialDigest, err)
	}

	type result struct {
		appearance Appearance
		digest     string
		err        error
	}
	start := make(chan struct{})
	results := make(chan result, 2)
	for _, option := range []Appearance{{ColorScheme: "light", Background: "plain"}, {ColorScheme: "dark", Background: "plain"}} {
		go func() {
			<-start
			digest, err := s.Save(option, initialDigest)
			results <- result{option, digest, err}
		}()
	}
	close(start)
	first, second := <-results, <-results
	if first.err != nil {
		first, second = second, first
	}
	if first.err != nil || !errors.Is(second.err, ErrStale) || first.digest == initialDigest {
		t.Fatalf("concurrent saves = %+v, %+v", first, second)
	}

	actual, currentDigest, err := New(dir).Read()
	if err != nil || actual != first.appearance || currentDigest != first.digest {
		t.Fatalf("reopened appearance = %+v, %q, %v", actual, currentDigest, err)
	}
	raw, err := os.ReadFile(filepath.Join(dir, stylesheet))
	want := ":root { color-scheme: " + first.appearance.ColorScheme + "; }\n.auth-atmosphere { display: none; }\n"
	if err != nil || string(raw) != want {
		t.Fatalf("published CSS = %q, %v; want %q", raw, err, want)
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || entries[0].Name() != stylesheet {
		t.Fatalf("publication left unexpected files: %v, %v", entries, err)
	}
}

func TestAppearanceRejectsUnexpectedPublicationFile(t *testing.T) {
	dir := t.TempDir()
	s := New(dir)
	_, digest, err := s.Read()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, stylesheet)
	original := []byte("unexpected configuration\n")
	if err := os.WriteFile(path, original, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Save(Appearance{ColorScheme: "light", Background: "aurora"}, digest); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("save with unexpected publication = %v, want unavailable", err)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != string(original) {
		t.Fatalf("unexpected publication was overwritten: %q, %v", raw, err)
	}
}
