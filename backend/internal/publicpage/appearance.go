// Package publicpage publishes settings for the platform's public entrance.
package publicpage

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

const (
	settingsFile = "page-settings.json"
	stylesheet   = "appearance.css"
)

var (
	ErrUnavailable = errors.New("public page publication is unavailable")
	ErrInvalid     = errors.New("invalid public page settings")
	ErrStale       = errors.New("public page settings have changed")
)

type Appearance struct {
	ColorScheme  string `json:"colorScheme"`
	Background   string `json:"background"`
	Title        string `json:"title"`
	NoticePreset string `json:"noticePreset"`
	Notice       string `json:"notice"`
	Template     string `json:"template"`
}

func defaults() Appearance {
	return Appearance{
		ColorScheme:  "system",
		Background:   "aurora",
		Title:        "FuyaoManager",
		NoticePreset: "internal-network",
		Template:     "centered",
	}
}

func (a Appearance) normalized() (Appearance, error) {
	a.Title = strings.TrimSpace(a.Title)
	a.Notice = strings.TrimSpace(a.Notice)
	if a.ColorScheme != "system" && a.ColorScheme != "light" && a.ColorScheme != "dark" {
		return Appearance{}, ErrInvalid
	}
	if a.Background != "aurora" && a.Background != "plain" {
		return Appearance{}, ErrInvalid
	}
	if a.Template != "centered" && a.Template != "compact" {
		return Appearance{}, ErrInvalid
	}
	if a.Title == "" || !utf8.ValidString(a.Title) || utf8.RuneCountInString(a.Title) > 80 || strings.ContainsFunc(a.Title, unicode.IsControl) {
		return Appearance{}, ErrInvalid
	}
	switch a.NoticePreset {
	case "internal-network", "restricted":
		a.Notice = ""
	case "custom":
		if a.Notice == "" || !utf8.ValidString(a.Notice) || utf8.RuneCountInString(a.Notice) > 500 ||
			strings.ContainsFunc(a.Notice, func(r rune) bool {
				return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
			}) {
			return Appearance{}, ErrInvalid
		}
	default:
		return Appearance{}, ErrInvalid
	}
	return a, nil
}

func (a Appearance) legacyCSS() string {
	scheme := a.ColorScheme
	if scheme == "system" {
		scheme = "light dark"
	}
	css := ":root { color-scheme: " + scheme + "; }\n"
	if a.Background == "plain" {
		css += ".auth-atmosphere { display: none; }\n"
	}
	return css
}

type Store struct {
	dir string
	mu  sync.Mutex
}

// New uses a dedicated, already provisioned directory. An empty directory
// setting leaves publication disabled.
func New(dir string) *Store {
	if dir == "" {
		return nil
	}
	return &Store{dir: dir}
}

func (s *Store) open() (*os.Root, error) {
	if s == nil {
		return nil, ErrUnavailable
	}
	root, err := os.OpenRoot(s.dir)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return root, nil
}

func (s *Store) Read() (Appearance, string, error) {
	root, err := s.open()
	if err != nil {
		return Appearance{}, "", err
	}
	defer root.Close()
	return read(root)
}

func read(root *os.Root) (Appearance, string, error) {
	raw, err := readFile(root, settingsFile, 4096)
	if errors.Is(err, fs.ErrNotExist) {
		return readLegacy(root)
	}
	if err != nil {
		return Appearance{}, "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	var appearance Appearance
	if err := json.Unmarshal(raw, &appearance); err != nil {
		return Appearance{}, "", fmt.Errorf("%w: unexpected published settings", ErrUnavailable)
	}
	normalized, err := appearance.normalized()
	if err != nil {
		return Appearance{}, "", fmt.Errorf("%w: unexpected published settings", ErrUnavailable)
	}
	canonical, err := json.Marshal(normalized)
	if err != nil || !bytes.Equal(raw, canonical) {
		return Appearance{}, "", fmt.Errorf("%w: unexpected published settings", ErrUnavailable)
	}
	return normalized, content.Digest(raw), nil
}

func readFile(root *os.Root, name string, maxSize int64) ([]byte, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > maxSize {
		return nil, errors.New("unexpected publication file")
	}
	return root.ReadFile(name)
}

func readLegacy(root *os.Root) (Appearance, string, error) {
	appearance := defaults()
	raw, err := readFile(root, stylesheet, 128)
	if errors.Is(err, fs.ErrNotExist) {
		return appearance, content.Digest([]byte(appearance.legacyCSS())), nil
	}
	if err != nil {
		return Appearance{}, "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	for _, scheme := range []string{"system", "light", "dark"} {
		for _, background := range []string{"aurora", "plain"} {
			appearance.ColorScheme, appearance.Background = scheme, background
			if string(raw) == appearance.legacyCSS() {
				return appearance, content.Digest(raw), nil
			}
		}
	}
	return Appearance{}, "", fmt.Errorf("%w: unexpected stylesheet contents", ErrUnavailable)
}

func (s *Store) Save(appearance Appearance, expected string) (string, error) {
	_, digest, err := s.save(appearance, expected, true)
	return digest, err
}

func (s *Store) SavePage(appearance Appearance, expected string) (Appearance, string, error) {
	return s.save(appearance, expected, false)
}

func (s *Store) save(appearance Appearance, expected string, legacy bool) (Appearance, string, error) {
	root, err := s.open()
	if err != nil {
		return Appearance{}, "", err
	}
	defer root.Close()

	s.mu.Lock()
	defer s.mu.Unlock()
	saved, current, err := read(root)
	if err != nil {
		return Appearance{}, "", err
	}
	if current != expected {
		return Appearance{}, "", ErrStale
	}
	if legacy {
		saved.ColorScheme, saved.Background = appearance.ColorScheme, appearance.Background
		appearance = saved
	}
	appearance, err = appearance.normalized()
	if err != nil {
		return Appearance{}, "", err
	}
	raw, err := json.Marshal(appearance)
	if err != nil {
		return Appearance{}, "", err
	}
	if err := publish(root, raw); err != nil {
		return Appearance{}, "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return appearance, content.Digest(raw), nil
}

func publish(root *os.Root, data []byte) error {
	tmp := ".page-settings-" + rand.Text()
	file, err := root.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer root.Remove(tmp)
	if _, err = file.Write(data); err == nil {
		err = file.Chmod(0o644)
	}
	if err == nil {
		err = file.Sync()
	}
	if err := errors.Join(err, file.Close()); err != nil {
		return err
	}
	return root.Rename(tmp, settingsFile)
}
