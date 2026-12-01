package caddymanage

import (
	"bytes"
	"errors"
	"strings"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

func TestPublicPageRegistrationScopesEditableCompression(t *testing.T) {
	const publicSnippet = `(fuyao_manager_public_static) {
	root * /srv/fuyao-admin/static-page
	handle / {
		file_server
	}
	handle {
		respond 404
	}
	header Cache-Control no-store
}
`
	const publicHost = `manager.fuyaoskyrocket.ing {
	import fuyao_manager_public_static
	encode gzip
}
`
	const publicAliases = `http://192.0.2.1, http://[2001:db8::1] {
	import fuyao_manager_public_static
}
`
	source := []byte(publicSnippet + publicHost + publicAliases)
	aliases := caddyconfig.Site{
		Kind: caddyconfig.KindStatic, Hosts: []string{"192.0.2.1", "2001:db8::1"},
		Listen: []string{":80"}, Root: caddyconfig.PublicPageRoot,
	}
	blocks, err := extractBlocks(source)
	if err != nil || len(blocks) != 3 || !publicPageImport(source, blocks, blocks[1], []caddyconfig.Site{aliases}) {
		t.Fatal("dedicated source with the public IP aliases was rejected", err)
	}
	for _, adjacent := range []string{"other.example {\nreverse_proxy localhost:8787\n}\n", "import another.caddy\n"} {
		combined := append([]byte(publicSnippet+publicHost+publicAliases), adjacent...)
		blocks, err := extractBlocks(combined)
		if err != nil || publicPageImport(combined, blocks, blocks[1], []caddyconfig.Site{aliases}) {
			t.Fatal("shared source with an unrelated definition was accepted", err)
		}
	}

	template, original, err := publicPageTemplate(source, blocks[1].open, blocks[1].end)
	if err != nil {
		t.Fatal(err)
	}
	reg := Registration{
		Kind: publicPageRegistration, Capabilities: Capabilities{Compression: true},
		Preserve: Preserve{Compression: original},
	}
	preserved, err := Render(reg, Settings{}, template)
	if err != nil || !bytes.Equal(preserved, source) {
		t.Fatal("taking over the public page changed its source", err)
	}
	changed, err := Render(reg, Settings{Compression: "zstd"}, template)
	expected := publicSnippet + strings.Replace(publicHost, "\tencode gzip", "encode zstd", 1) + publicAliases
	if err != nil || string(changed) != expected {
		t.Fatal("compression patch changed other public rules", err)
	}
	for _, settings := range []Settings{{CacheControl: "no_store"}, {SecurityHeaders: "baseline"}} {
		if _, err := Render(reg, settings, template); !errors.Is(err, ErrUnsupported) {
			t.Fatal("protected settings were editable", err)
		}
	}
}
