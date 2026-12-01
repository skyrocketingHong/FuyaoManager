package caddymanage

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyconfig"
)

type publicRegistrationRunner struct {
	registrationRunner
	configs map[string][]byte
}

func (r *publicRegistrationRunner) Adapt(_ context.Context, path string) ([]byte, error) {
	config, ok := r.configs[path]
	if !ok {
		return nil, ErrValidation
	}
	return config, nil
}

func TestPublicPageSourceSeparatesSameHostPrivateImport(t *testing.T) {
	const publicServer = `{"listen":[":443"],"routes":[{"match":[{"host":["manager.fuyaoskyrocket.ing"]}],"handle":[{"handler":"vars","root":"/srv/fuyao-admin/static-page"},{"handler":"file_server"}]}]}`
	const privateServer = `{"listen":["100.64.0.2:443"],"routes":[{"match":[{"host":["manager.fuyaoskyrocket.ing"]}],"handle":[{"handler":"reverse_proxy"}]}]}`
	const publicConfig = `{"apps":{"http":{"servers":{"public":` + publicServer + `}}}}`
	const combinedConfig = `{"apps":{"http":{"servers":{"public":` + publicServer + `,"private":` + privateServer + `}}}}`
	sites, err := caddyconfig.Parse([]byte(combinedConfig))
	if err != nil || len(sites) != 2 {
		t.Fatal("invalid inventory fixture", err)
	}
	public, private := sites[0], sites[1]
	if caddyconfig.IsPublicPage(private) {
		public, private = private, public
	}
	if !caddyconfig.IsPublicPage(public) || private.Kind != caddyconfig.KindReverseProxy {
		t.Fatal("fixture does not separate the public and private listeners")
	}

	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	publicPath := filepath.Join(dir, "public.caddy")
	privatePath := filepath.Join(dir, "private.caddy")
	publicSource := []byte(`(fuyao_manager_public_static) {
	root * /srv/fuyao-admin/static-page
	file_server
}
manager.fuyaoskyrocket.ing {
	import fuyao_manager_public_static
	encode gzip
}
`)
	privateSource := []byte(`manager.fuyaoskyrocket.ing {
	bind 100.64.0.2
	reverse_proxy 127.0.0.1:8787
}
`)
	for path, source := range map[string][]byte{publicPath: publicSource, privatePath: privateSource} {
		if err := os.WriteFile(path, source, 0600); err != nil {
			t.Fatal(err)
		}
	}
	runner := &publicRegistrationRunner{configs: map[string][]byte{publicPath: []byte(publicConfig)}}
	engine := &Engine{runner: runner, ownerUID: uint32(os.Geteuid())}
	publicImport, privateImport := QuotedImport(publicPath), QuotedImport(privatePath)
	for _, master := range []string{publicImport + privateImport, privateImport + publicImport} {
		document, block, start, end, source, err := engine.importedBlock(t.Context(), []byte(master), public, sites)
		if err != nil || source != publicPath || !bytes.Equal(document, publicSource) || master[start:end] != publicImport {
			t.Fatal("failed to isolate the directly imported public source", err)
		}
		if !blockMatches(*block, private) {
			t.Fatal("fixture did not exercise the ambiguous host-and-port match")
		}
		if master[:start]+master[end:] != privateImport {
			t.Fatal("source extraction changed the private import")
		}
	}
	runner.configs[publicPath] = []byte(combinedConfig)
	if _, _, _, _, _, err := engine.importedBlock(t.Context(), []byte(publicImport+privateImport), public, sites); !errors.Is(err, ErrUnsupported) {
		t.Fatal("a source owning the private listener was accepted", err)
	}
}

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
	for _, adjacent := range []string{
		"manager.fuyaoskyrocket.ing {\nbind 100.64.0.2\nreverse_proxy 127.0.0.1:8787\n}\n",
		"import another.caddy\n",
	} {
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
