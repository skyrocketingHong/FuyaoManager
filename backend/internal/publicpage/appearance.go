// Package publicpage stores the public entrance's appearance as a stylesheet
// that Caddy can serve independently of the management application.
package publicpage

import (
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"sync"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
)

const stylesheet = "appearance.css"

var (
	ErrUnavailable = errors.New("public page publication is unavailable")
	ErrInvalid     = errors.New("invalid public page appearance")
	ErrStale       = errors.New("public page appearance has changed")
)

type Appearance struct {
	ColorScheme string `json:"colorScheme"`
	Background  string `json:"background"`
}

func (a Appearance) css() (string, error) {
	scheme := a.ColorScheme
	switch scheme {
	case "system":
		scheme = "light dark"
	case "light", "dark":
	default:
		return "", ErrInvalid
	}
	css := ":root { color-scheme: " + scheme + "; }\n"
	switch a.Background {
	case "aurora":
		return css, nil
	case "plain":
		return css + ".auth-atmosphere { display: none; }\n", nil
	default:
		return "", ErrInvalid
	}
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
	info, err := root.Lstat(stylesheet)
	if errors.Is(err, fs.ErrNotExist) {
		appearance := Appearance{ColorScheme: "system", Background: "aurora"}
		css, _ := appearance.css()
		return appearance, content.Digest([]byte(css)), nil
	}
	if err != nil {
		return Appearance{}, "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	if !info.Mode().IsRegular() || info.Size() > 128 {
		return Appearance{}, "", fmt.Errorf("%w: unexpected publication file", ErrUnavailable)
	}
	raw, err := root.ReadFile(stylesheet)
	if err != nil {
		return Appearance{}, "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	// Match canonical CSS so one file is both the settings record and the
	// public artifact. Never interpret arbitrary CSS as a saved setting.
	for _, scheme := range []string{"system", "light", "dark"} {
		for _, background := range []string{"aurora", "plain"} {
			appearance := Appearance{ColorScheme: scheme, Background: background}
			css, _ := appearance.css()
			if string(raw) == css {
				return appearance, content.Digest(raw), nil
			}
		}
	}
	return Appearance{}, "", fmt.Errorf("%w: unexpected stylesheet contents", ErrUnavailable)
}

func (s *Store) Save(appearance Appearance, expected string) (string, error) {
	css, err := appearance.css()
	if err != nil {
		return "", err
	}
	root, err := s.open()
	if err != nil {
		return "", err
	}
	defer root.Close()

	s.mu.Lock()
	defer s.mu.Unlock()
	_, current, err := read(root)
	if err != nil {
		return "", err
	}
	if current != expected {
		return "", ErrStale
	}
	if err := publish(root, css); err != nil {
		return "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return content.Digest([]byte(css)), nil
}

func publish(root *os.Root, css string) error {
	tmp := ".appearance-" + rand.Text()
	file, err := root.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer root.Remove(tmp)
	if _, err = file.WriteString(css); err == nil {
		err = file.Chmod(0o644)
	}
	if err == nil {
		err = file.Sync()
	}
	if err := errors.Join(err, file.Close()); err != nil {
		return err
	}
	return root.Rename(tmp, stylesheet)
}
