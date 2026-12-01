package content

import (
	"errors"
	"fmt"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"gopkg.in/yaml.v3"
)

// i18nMap is the zh-CN/en-US string map the theme requires for profile
// roles and quotes.
type i18nMap struct {
	ZhCN string `json:"zh-CN" yaml:"zh-CN"`
	EnUS string `json:"en-US" yaml:"en-US"`
}

// SiteConfigDoc mirrors the theme's site.yaml exactly (schema.ts). Only the
// amap security code is treated as a secret: reads never return it and
// writes preserve the stored value when the request omits it.
type SiteConfigDoc struct {
	SchemaVersion int `json:"schemaVersion" yaml:"schemaVersion"`
	Site          struct {
		Name          string `json:"name" yaml:"name"`
		URL           string `json:"url" yaml:"url"`
		StartDate     string `json:"startDate" yaml:"startDate"`
		StartYear     int    `json:"startYear" yaml:"startYear"`
		DefaultLocale string `json:"defaultLocale" yaml:"defaultLocale"`
	} `json:"site" yaml:"site"`
	Profile struct {
		Name      string  `json:"name" yaml:"name"`
		BirthDate string  `json:"birthDate" yaml:"birthDate"`
		AvatarURL string  `json:"avatarUrl" yaml:"avatarUrl"`
		Roles     i18nMap `json:"roles" yaml:"roles"`
		Quotes    i18nMap `json:"quotes" yaml:"quotes"`
	} `json:"profile" yaml:"profile"`
	Repository struct {
		Name  string `json:"name" yaml:"name"`
		URL   string `json:"url" yaml:"url"`
		Owner string `json:"owner" yaml:"owner"`
	} `json:"repository" yaml:"repository"`
	SEO struct {
		Author      string   `json:"author" yaml:"author"`
		Description string   `json:"description" yaml:"description"`
		Keywords    []string `json:"keywords" yaml:"keywords"`
		TwitterID   string   `json:"twitterId,omitempty" yaml:"twitterId,omitempty"`
	} `json:"seo" yaml:"seo"`
	Services struct {
		Wallpaper struct {
			DefaultURL     string `json:"defaultUrl" yaml:"defaultUrl"`
			APIURL         string `json:"apiUrl,omitempty" yaml:"apiUrl,omitempty"`
			MetadataAPIURL string `json:"metadataApiUrl,omitempty" yaml:"metadataApiUrl,omitempty"`
		} `json:"wallpaper" yaml:"wallpaper"`
		Amap struct {
			BrowserKey   string `json:"browserKey,omitempty" yaml:"browserKey,omitempty"`
			SecurityCode string `json:"-" yaml:"securityCode,omitempty"` // secret: write-only through the API
			ServiceHost  string `json:"serviceHost,omitempty" yaml:"serviceHost,omitempty"`
		} `json:"amap" yaml:"amap"`
		AI struct {
			// Format is the provider's request shape: "openai" or "anthropic".
			Format  string `json:"format,omitempty" yaml:"format,omitempty"`
			BaseURL string `json:"baseUrl,omitempty" yaml:"baseUrl,omitempty"`
			Model   string `json:"model,omitempty" yaml:"model,omitempty"`
			APIKey  string `json:"-" yaml:"apiKey,omitempty"` // secret: write-only through the API
		} `json:"ai" yaml:"ai"`
		GitHubProxyURL          string `json:"githubProxyUrl,omitempty" yaml:"githubProxyUrl,omitempty"`
		AnalyticsProxyURL       string `json:"analyticsProxyUrl,omitempty" yaml:"analyticsProxyUrl,omitempty"`
		CodingActivityProxyURL  string `json:"codingActivityProxyUrl,omitempty" yaml:"codingActivityProxyUrl,omitempty"`
		CodingLanguagesProxyURL string `json:"codingLanguagesProxyUrl,omitempty" yaml:"codingLanguagesProxyUrl,omitempty"`
	} `json:"services" yaml:"services"`
}

// amapSecurityCodeRequest is the write-only channel for the secret.
type amapSecurityCodeRequest struct {
	SecurityCode *string `json:"securityCode"`
}

// GetSiteConfig reads config/site.yaml, redacting the amap security code.
// The ETag covers the raw file bytes, so a save that only rewrites the
// secret still conflicts correctly against a stale reader.
func (s *Store) GetSiteConfig(siteID uuid.UUID) (doc SiteConfigDoc, securityCodeSet bool, digest string, err error) {
	data, digest, err := s.ReadFile(siteID, RootConfig, "site.yaml")
	if err != nil {
		return SiteConfigDoc{}, false, "", err
	}
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return SiteConfigDoc{}, false, "", fmt.Errorf("site.yaml is not valid YAML: %w", err)
	}
	return doc, doc.Services.Amap.SecurityCode != "", digest, nil
}

// SaveSiteConfig validates and writes config/site.yaml under If-Match
// semantics. The digest comparison, secret preservation, and the write run
// inside one exclusive lock; the returned document and digest describe
// exactly the bytes this call wrote. The amap security code keeps its
// stored value unless the request supplies a non-nil replacement through
// securityCode (empty string clears it).
func (s *Store) SaveSiteConfig(siteID uuid.UUID, doc SiteConfigDoc, securityCode *string, expectedDigest string) (SiteConfigDoc, string, error) {
	if err := validateSiteConfig(&doc); err != nil {
		return SiteConfigDoc{}, "", err
	}
	var saved SiteConfigDoc
	var newDigest string
	err := s.withFileLock(siteID, "config", "site.yaml", func() error {
		existing, _, currentDigest, err := s.GetSiteConfig(siteID)
		if err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
		if expectedDigest != "" {
			if err != nil {
				return err
			}
			if currentDigest != expectedDigest {
				return ErrConflict
			}
			// Preserve the stored secret unless explicitly replaced.
			doc.Services.Amap.SecurityCode = existing.Services.Amap.SecurityCode
		}
		if securityCode != nil {
			doc.Services.Amap.SecurityCode = *securityCode
		}
		existingRaw, _, readErr := s.ReadFile(siteID, RootConfig, "site.yaml")
		if readErr != nil && !errors.Is(readErr, ErrNotFound) {
			return readErr
		}
		out, err := marshalSiteConfig(&doc, existingRaw)
		if err != nil {
			return err
		}
		newDigest, err = s.WriteFile(siteID, RootConfig, "site.yaml", out)
		if err != nil {
			return err
		}
		saved, _, _, err = s.GetSiteConfig(siteID)
		return err
	})
	return saved, newDigest, err
}

// validateSiteConfig enforces the fields the theme's production-mode schema
// requires as non-empty (placeholder patterns like example.com would fail
// the theme build; surface them here with precise errors).
func validateSiteConfig(doc *SiteConfigDoc) error {
	if strings.TrimSpace(doc.Site.Name) == "" {
		return fieldError("site.name", "must not be empty")
	}
	if err := validHTTPURL(doc.Site.URL); err != nil {
		return fieldError("site.url", err.Error())
	}
	if strings.TrimSpace(doc.Profile.Name) == "" {
		return fieldError("profile.name", "must not be empty")
	}
	if err := validHTTPURL(doc.Profile.AvatarURL); err != nil {
		return fieldError("profile.avatarUrl", err.Error())
	}
	if strings.TrimSpace(doc.Repository.Name) == "" {
		return fieldError("repository.name", "must not be empty")
	}
	if err := validHTTPURL(doc.Repository.URL); err != nil {
		return fieldError("repository.url", err.Error())
	}
	if strings.TrimSpace(doc.Repository.Owner) == "" {
		return fieldError("repository.owner", "must not be empty")
	}
	if strings.TrimSpace(doc.SEO.Author) == "" {
		return fieldError("seo.author", "must not be empty")
	}
	if strings.TrimSpace(doc.SEO.Description) == "" {
		return fieldError("seo.description", "must not be empty")
	}
	if err := validHTTPURL(doc.Services.Wallpaper.DefaultURL); err != nil {
		return fieldError("services.wallpaper.defaultUrl", err.Error())
	}
	if doc.Site.DefaultLocale != "zh-CN" && doc.Site.DefaultLocale != "en-US" {
		return fieldError("site.defaultLocale", "must be zh-CN or en-US")
	}
	return validateAMap(doc.Services.Amap.BrowserKey, doc.Services.Amap.ServiceHost, doc.Services.Amap.SecurityCode)
}

// validAMapText accepts a key, code or host: bounded length and no whitespace
// or control characters, so a pasted value cannot carry a second YAML token.
func validAMapText(value string, limit int) bool {
	if len(value) > limit {
		return false
	}
	return strings.IndexFunc(value, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) == -1
}

// validateAMap checks the AMap keys shared by per-site and platform
// documents: an optional browser key and security code without whitespace,
// and a service host that is either empty or an absolute http(s) URL.
func validateAMap(browserKey, serviceHost, securityCode string) error {
	if !validAMapText(browserKey, 128) {
		return fieldError("services.amap.browserKey", "must be at most 128 characters without whitespace")
	}
	if !validAMapText(securityCode, 128) {
		return fieldError("services.amap.securityCode", "must be at most 128 characters without whitespace")
	}
	if serviceHost != "" && (!validAMapText(serviceHost, 512) || validHTTPURL(serviceHost) != nil) {
		return fieldError("services.amap.serviceHost", "must be empty or an absolute http(s) URL without whitespace")
	}
	return nil
}

// SaveAMapConfig rewrites only the AMap keys of config/site.yaml under
// If-Match semantics. The platform library's site.yaml carries map keys
// without the site fields a per-site document needs, so the AMap fields are
// validated on their own and every other key is kept as written. The
// security code keeps its stored value unless the request supplies a
// non-nil replacement through securityCode (empty string clears it).
func (s *Store) SaveAMapConfig(siteID uuid.UUID, browserKey, serviceHost string, securityCode *string, expectedDigest string) (SiteConfigDoc, string, error) {
	browserKey = strings.TrimSpace(browserKey)
	serviceHost = strings.TrimSpace(serviceHost)
	code := ""
	if securityCode != nil {
		code = strings.TrimSpace(*securityCode)
		securityCode = &code
	}
	if err := validateAMap(browserKey, serviceHost, code); err != nil {
		return SiteConfigDoc{}, "", err
	}
	var saved SiteConfigDoc
	var newDigest string
	err := s.withFileLock(siteID, "config", "site.yaml", func() error {
		doc, _, currentDigest, err := s.GetSiteConfig(siteID)
		if err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
		if expectedDigest != "" {
			if err != nil {
				return err
			}
			if currentDigest != expectedDigest {
				return ErrConflict
			}
		}
		if securityCode != nil {
			doc.Services.Amap.SecurityCode = code
		}
		doc.Services.Amap.BrowserKey = browserKey
		doc.Services.Amap.ServiceHost = serviceHost
		existingRaw, _, readErr := s.ReadFile(siteID, RootConfig, "site.yaml")
		if readErr != nil && !errors.Is(readErr, ErrNotFound) {
			return readErr
		}
		out, err := marshalSiteConfig(&doc, existingRaw)
		if err != nil {
			return err
		}
		newDigest, err = s.WriteFile(siteID, RootConfig, "site.yaml", out)
		if err != nil {
			return err
		}
		saved, _, _, err = s.GetSiteConfig(siteID)
		return err
	})
	return saved, newDigest, err
}

// validateAI checks the model configuration: an optional, bounded
// format, address, model and key without whitespace or control characters.
// An empty configuration (no model) is valid and simply disables the calls.
func validateAI(format, baseURL, model, apiKey string) error {
	if format != "" && format != "openai" && format != "anthropic" {
		return fieldError("services.ai.format", "must be openai or anthropic")
	}
	if !validAMapText(baseURL, 512) || (baseURL != "" && validHTTPURL(baseURL) != nil) {
		return fieldError("services.ai.baseUrl", "must be empty or an absolute http(s) URL without whitespace")
	}
	if !validAMapText(model, 200) {
		return fieldError("services.ai.model", "must be at most 200 characters without whitespace")
	}
	if !validAMapText(apiKey, 512) {
		return fieldError("services.ai.apiKey", "must be at most 512 characters without whitespace")
	}
	if (baseURL == "") != (model == "") {
		return fieldError("services.ai.model", "address and model are set together")
	}
	return nil
}

// SaveAIConfig rewrites only the model keys of config/site.yaml under
// If-Match semantics, keeping every other key as written. The API key
// keeps its stored value unless the request supplies a non-nil replacement
// through apiKey (empty string clears it).
func (s *Store) SaveAIConfig(siteID uuid.UUID, format, baseURL, model string, apiKey *string, expectedDigest string) (SiteConfigDoc, string, error) {
	format = strings.TrimSpace(format)
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	model = strings.TrimSpace(model)
	key := ""
	if apiKey != nil {
		key = strings.TrimSpace(*apiKey)
		apiKey = &key
	}
	if err := validateAI(format, baseURL, model, key); err != nil {
		return SiteConfigDoc{}, "", err
	}
	var saved SiteConfigDoc
	var newDigest string
	err := s.withFileLock(siteID, "config", "site.yaml", func() error {
		doc, _, currentDigest, err := s.GetSiteConfig(siteID)
		if err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
		if expectedDigest != "" {
			if err != nil {
				return err
			}
			if currentDigest != expectedDigest {
				return ErrConflict
			}
		}
		if apiKey != nil {
			doc.Services.AI.APIKey = key
		}
		doc.Services.AI.Format = format
		doc.Services.AI.BaseURL = baseURL
		doc.Services.AI.Model = model
		existingRaw, _, readErr := s.ReadFile(siteID, RootConfig, "site.yaml")
		if readErr != nil && !errors.Is(readErr, ErrNotFound) {
			return readErr
		}
		out, err := marshalSiteConfig(&doc, existingRaw)
		if err != nil {
			return err
		}
		newDigest, err = s.WriteFile(siteID, RootConfig, "site.yaml", out)
		if err != nil {
			return err
		}
		saved, _, _, err = s.GetSiteConfig(siteID)
		return err
	})
	return saved, newDigest, err
}

// UpdateSiteBaseURL rewrites only site.yaml's site.url (used when the
// managed entry changes, e.g. a visibility switch) under the config lock.
// The rewrite is skipped when the file already carries the target URL.
func (s *Store) UpdateSiteBaseURL(siteID uuid.UUID, url string) error {
	return s.withFileLock(siteID, "config", "site.yaml", func() error {
		data, _, err := s.ReadFile(siteID, RootConfig, "site.yaml")
		if err != nil {
			return err
		}
		var doc SiteConfigDoc
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return fmt.Errorf("site.yaml is not valid YAML: %w", err)
		}
		if doc.Site.URL == url {
			return nil
		}
		doc.Site.URL = url
		out, err := marshalSiteConfig(&doc, data)
		if err != nil {
			return err
		}
		_, err = s.WriteFile(siteID, RootConfig, "site.yaml", out)
		return err
	})
}
