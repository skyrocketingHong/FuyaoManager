package content

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"gopkg.in/yaml.v3"
)

const paymentFile = "data/payments.yaml"

// Payment retains unknown fields only in the owner's source document. Legacy
// rows default to enabled with a QR code and an explicit open action.
type Payment struct {
	UUID          string         `json:"uuid,omitempty" yaml:"_fuyaoUuid,omitempty"`
	Name          string         `json:"name" yaml:"name"`
	NameZh        string         `json:"nameZh,omitempty" yaml:"nameZh,omitempty"`
	NameEn        string         `json:"nameEn,omitempty" yaml:"nameEn,omitempty"`
	URL           string         `json:"url" yaml:"url"`
	Color         string         `json:"color" yaml:"color"`
	Icon          string         `json:"icon" yaml:"icon"`
	Description   string         `json:"description,omitempty" yaml:"description,omitempty"`
	DescriptionEn string         `json:"descriptionEn,omitempty" yaml:"descriptionEn,omitempty"`
	Mode          string         `json:"mode,omitempty" yaml:"mode,omitempty"`
	Enabled       *bool          `json:"enabled,omitempty" yaml:"enabled,omitempty"`
	Extra         map[string]any `json:"-" yaml:",inline"`
}

var paymentColor = regexp.MustCompile(`^#[a-fA-F0-9]{6}$`)
var paymentIcon = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,48}$`)

func (p Payment) valid() bool {
	if strings.TrimSpace(p.Name) == "" || !paymentColor.MatchString(p.Color) || !paymentIcon.MatchString(p.Icon) ||
		(p.Mode != "" && p.Mode != "qr" && p.Mode != "both") {
		return false
	}
	if len(p.URL) > 2048 || strings.Contains(p.URL, "\\") || strings.IndexFunc(p.URL, func(r rune) bool { return unicode.IsControl(r) || unicode.IsSpace(r) }) >= 0 {
		return false
	}
	u, err := url.Parse(p.URL)
	if err != nil || u.User != nil || u.Hostname() == "" || u.Opaque != "" {
		return false
	}
	return u.Scheme == "https" || (p.Icon == "wechat" && u.Scheme == "wxp")
}

// The public wallet keys rows by the visible channel, name and destination.
func validatePayments(rows []Payment) error {
	seen := map[[3]string]bool{}
	for i, row := range rows {
		if !row.valid() {
			return fieldError("payments", fmt.Sprintf("invalid payment entry %d", i+1))
		}
		if row.Enabled != nil && !*row.Enabled {
			continue
		}
		key := [3]string{row.Name, row.Icon, row.URL}
		if seen[key] {
			return fieldError("payments", "duplicate public channel")
		}
		seen[key] = true
	}
	return nil
}

func paymentIDs(rows []Payment) []recordIdentity {
	ids := make([]recordIdentity, len(rows))
	seen := map[string]int{}
	for i := range rows {
		key := rows[i].URL
		ids[i] = recordIdentity{key + "\x00" + strconv.Itoa(seen[key]), &rows[i].UUID}
		seen[key]++
	}
	return ids
}

func (s *Store) GetPayments(siteID uuid.UUID) ([]Payment, string, error) {
	data, digest, err := s.ReadFile(siteID, RootContent, paymentFile)
	if errors.Is(err, ErrNotFound) {
		return []Payment{}, Digest(nil), nil
	}
	if err != nil {
		return nil, "", err
	}
	rows := []Payment{}
	if err := yaml.Unmarshal(data, &rows); err != nil {
		return nil, "", errors.New("invalid payments.yaml")
	}
	if rows == nil {
		rows = []Payment{}
	}
	if err := loadIdentities(siteID, "payments", paymentIDs(rows)); err != nil {
		return nil, "", err
	}
	return rows, digest, nil
}

func (s *Store) SavePayments(siteID uuid.UUID, rows []Payment, expected string) ([]Payment, string, error) {
	if rows == nil {
		return nil, "", fieldError("payments", "expected an array")
	}
	rows = slices.Clone(rows)
	if err := validatePayments(rows); err != nil {
		return nil, "", err
	}
	var digest string
	err := s.withFileLock(siteID, "data", paymentFile, func() error {
		prior, current, err := s.GetPayments(siteID)
		if err != nil {
			return err
		}
		if current != expected {
			return ErrConflict
		}
		if _, err := reconcileIdentities("payments", paymentIDs(prior), paymentIDs(rows)); err != nil {
			return err
		}
		extras := make(map[string]map[string]any, len(prior))
		for _, row := range prior {
			extras[row.UUID] = row.Extra
		}
		for i := range rows {
			rows[i].Extra = extras[rows[i].UUID]
		}
		data, err := yaml.Marshal(rows)
		if err != nil {
			return err
		}
		digest, err = s.WriteFile(siteID, RootContent, paymentFile, data)
		return err
	})
	return rows, digest, err
}

func publicPayments(raw []byte) ([]byte, error) {
	var rows []Payment
	if err := yaml.Unmarshal(raw, &rows); err != nil {
		return nil, errors.New("invalid payments.yaml")
	}
	published := []Payment{}
	for _, row := range rows {
		if row.Enabled != nil && !*row.Enabled {
			continue
		}
		row.UUID, row.Extra, row.Enabled = "", nil, nil
		published = append(published, row)
	}
	if err := validatePayments(published); err != nil {
		return nil, err
	}
	return yaml.Marshal(published)
}
