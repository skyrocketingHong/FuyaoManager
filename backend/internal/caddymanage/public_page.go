package caddymanage

import (
	"bytes"
	"context"
	"fmt"
	"slices"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

const publicPageRegistration = "public_page"
const publicPageSnippet = "fuyao_manager_public_static"

// The standalone source owns the shared snippet, HTTPS host and IP aliases.
// Keep unrelated virtual hosts in their original, separate imports.
func publicPageImport(data []byte, blocks []sourceBlock, selected sourceBlock, sites []caddyconfig.Site) bool {
	ownsSnippet := false
	offset := 0
	for _, block := range blocks {
		outside, err := sourceTokens(data[offset:block.start])
		if err != nil || slices.ContainsFunc(outside, func(token sourceToken) bool { return token.text != "\n" }) {
			return false
		}
		offset = block.end
		if len(block.addresses) == 1 && block.addresses[0] == "("+publicPageSnippet+")" {
			ownsSnippet = true
			continue
		}
		if !usesPublicPageSnippet(data[block.open:block.end]) {
			return false
		}
		if block.start == selected.start {
			continue
		}
		if !slices.ContainsFunc(sites, func(site caddyconfig.Site) bool {
			return caddyconfig.IsPublicPageAlias(site) && blockMatches(block, site)
		}) {
			return false
		}
	}
	outside, err := sourceTokens(data[offset:])
	return ownsSnippet && err == nil && !slices.ContainsFunc(outside, func(token sourceToken) bool { return token.text != "\n" })
}

func usesPublicPageSnippet(body []byte) bool {
	tokens, err := sourceTokens(body)
	if err != nil {
		return false
	}
	depth := 0
	for index, token := range tokens {
		switch token.text {
		case "{":
			depth++
		case "}":
			depth--
		case "import":
			if depth == 0 && (index == 0 || tokens[index-1].text == "\n") && index+2 < len(tokens) &&
				tokens[index+1].text == publicPageSnippet && tokens[index+2].text == "\n" {
				return true
			}
		}
	}
	return false
}

// Adapt the dedicated source independently. Its actual listener identities
// must match the public HTTPS route and aliases in the complete configuration.
func (e *Engine) verifyPublicPageSource(ctx context.Context, path string, target caddyconfig.Site, sites []caddyconfig.Site) error {
	adapted, err := e.runner.Adapt(ctx, path)
	if err != nil {
		return fmt.Errorf("public page source could not be adapted independently: %w", ErrValidation)
	}
	sourceSites, err := caddyconfig.Parse(adapted)
	if err != nil {
		return ErrValidation
	}
	var primary bool
	for _, site := range sourceSites {
		if site.ID == target.ID && caddyconfig.IsPublicPage(site) {
			primary = true
			continue
		}
		if !caddyconfig.IsPublicPageAlias(site) || !slices.ContainsFunc(sites, func(other caddyconfig.Site) bool {
			return other.ID == site.ID && caddyconfig.IsPublicPageAlias(other)
		}) {
			return fmt.Errorf("dedicated public source contains another listener boundary: %w", ErrUnsupported)
		}
	}
	if !primary {
		return fmt.Errorf("dedicated public source does not own the public HTTPS listener: %w", ErrUnsupported)
	}
	return nil
}

// The sole editable directive is compression inside the HTTPS block. The
// shared resource allowlist, roots, response headers and aliases stay fixed.
func publicPageTemplate(source []byte, open, end int) ([]byte, string, error) {
	tokens, err := sourceTokens(source[open:end])
	if err != nil {
		return nil, "", err
	}
	depth := 0
	start, stop := 0, 0
	for index, token := range tokens {
		switch token.text {
		case "{":
			depth++
		case "}":
			depth--
		case "encode":
			if depth != 0 || index == 0 || tokens[index-1].text != "\n" {
				continue
			}
			line := index + 1
			for line < len(tokens) && oneOf(tokens[line].text, "gzip", "zstd") {
				line++
			}
			if stop != 0 || line == index+1 || line > index+3 || line == len(tokens) || tokens[line].text != "\n" {
				return nil, "", fmt.Errorf("public page HTTPS compression must be a single built-in directive: %w", ErrUnsupported)
			}
			start, stop = open+tokens[index-1].end, open+tokens[line].end
		}
	}
	if stop == 0 {
		return nil, "", fmt.Errorf("public page HTTPS compression directive is missing: %w", ErrUnsupported)
	}
	base := bytes.Join([][]byte{source[:start], []byte("__FUYAO_COMPRESSION__"), source[stop:]}, nil)
	return base, string(source[start:stop]), nil
}
