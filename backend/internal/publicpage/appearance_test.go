package publicpage

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConcurrentSavesPublishOneAppearance(t *testing.T) {
	dir := t.TempDir()
	s := New(dir)
	initial, initialDigest, err := s.Read()
	if err != nil || initial != defaults() || initialDigest == "" {
		t.Fatalf("read default = %+v, %q, %v", initial, initialDigest, err)
	}

	type result struct {
		appearance Appearance
		digest     string
		err        error
	}
	start := make(chan struct{})
	results := make(chan result, 2)
	for _, scheme := range []string{"light", "dark"} {
		go func() {
			<-start
			option := initial
			option.ColorScheme = scheme
			option.Background = "plain"
			appearance, digest, err := s.SavePage(option, initialDigest)
			results <- result{appearance, digest, err}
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
	raw, err := os.ReadFile(filepath.Join(dir, settingsFile))
	var published Appearance
	if err != nil || json.Unmarshal(raw, &published) != nil || published != first.appearance {
		t.Fatalf("published settings = %q, %v; want %+v", raw, err, first.appearance)
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || entries[0].Name() != settingsFile {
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

func TestLegacyStylesMigrateAndLegacyEditsPreserveContent(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, stylesheet)
	original := []byte(":root { color-scheme: dark; }\n.auth-atmosphere { display: none; }\n")
	if err := os.WriteFile(path, original, 0o644); err != nil {
		t.Fatal(err)
	}
	s := New(dir)
	initial, digest, err := s.Read()
	if err != nil || initial != (Appearance{
		ColorScheme: "dark", Background: "plain", Title: "FuyaoManager",
		NoticePreset: "internal-network", Template: "centered",
	}) {
		t.Fatalf("read legacy = %+v, %v", initial, err)
	}
	initial.Title = "  <管理台>  "
	initial.NoticePreset = "custom"
	initial.Notice = " <script>\n请联系管理员。 "
	initial.Template = "compact"
	saved, digest, err := s.SavePage(initial, digest)
	if err != nil || saved.Title != "<管理台>" || saved.Notice != "<script>\n请联系管理员。" {
		t.Fatalf("save page = %+v, %v", saved, err)
	}
	digest, err = s.Save(Appearance{ColorScheme: "light", Background: "aurora"}, digest)
	if err != nil {
		t.Fatal(err)
	}
	saved.ColorScheme, saved.Background = "light", "aurora"
	actual, actualDigest, err := s.Read()
	if err != nil || actual != saved || actualDigest != digest {
		t.Fatalf("read after legacy edit = %+v, %q, %v; want %+v, %q", actual, actualDigest, err, saved, digest)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != string(original) {
		t.Fatalf("legacy fallback changed: %q, %v", raw, err)
	}
	raw, err := os.ReadFile(filepath.Join(dir, settingsFile))
	if err != nil || strings.Contains(string(raw), "<script>") {
		t.Fatalf("published settings contained raw markup: %q, %v", raw, err)
	}
}

func TestPublicPageSettingsValidateAndClearInactiveNotice(t *testing.T) {
	s := New(t.TempDir())
	initial, digest, err := s.Read()
	if err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(*Appearance){
		"unknown template":  func(a *Appearance) { a.Template = "../../template" },
		"unknown preset":    func(a *Appearance) { a.NoticePreset = "missing" },
		"empty title":       func(a *Appearance) { a.Title = " " },
		"too many runes":    func(a *Appearance) { a.Title = strings.Repeat("站", 81) },
		"multiline title":   func(a *Appearance) { a.Title = "站\n点" },
		"empty custom text": func(a *Appearance) { a.NoticePreset = "custom" },
	} {
		t.Run(name, func(t *testing.T) {
			changed := initial
			change(&changed)
			if _, _, err := s.SavePage(changed, digest); !errors.Is(err, ErrInvalid) {
				t.Fatalf("save = %v; want invalid", err)
			}
		})
	}
	initial.Title = strings.Repeat("站", 80)
	initial.Notice = "先前输入的自定义提示"
	initial.NoticePreset = "restricted"
	saved, _, err := s.SavePage(initial, digest)
	if err != nil || saved.Title != initial.Title || saved.Notice != "" || saved.NoticePreset != "restricted" {
		t.Fatalf("save = %+v, %v", saved, err)
	}
}
