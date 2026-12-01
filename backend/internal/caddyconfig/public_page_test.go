package caddyconfig

import "testing"

func TestPublicPageInventoryIdentity(t *testing.T) {
	public := Site{
		Kind: KindStatic, Hosts: []string{PublicPageHost}, Listen: []string{":443"},
		Root: PublicPageRoot, Reason: "conditional_matcher,multiple_responses",
	}
	if !IsPublicPage(public) {
		t.Fatal("dedicated public HTTPS route was not identified")
	}
	for name, change := range map[string]func(*Site){
		"private listener": func(site *Site) { site.Listen = []string{"100.64.0.2:443"} },
		"private proxy":    func(site *Site) { site.Kind = KindReverseProxy },
		"nested proxy":     func(site *Site) { site.Reason += ",reverse_proxy_read_only,mixed_handlers" },
		"duplicate":        func(site *Site) { site.DuplicateCount = 2 },
		"other root":       func(site *Site) { site.Root = "/srv/another-site" },
		"other domain":     func(site *Site) { site.Hosts = []string{"example.test"} },
	} {
		t.Run(name, func(t *testing.T) {
			candidate := public
			change(&candidate)
			if IsPublicPage(candidate) {
				t.Fatal("another site matched the public HTTPS route")
			}
		})
	}
	aliases := public
	aliases.Hosts = []string{"192.0.2.1", "2001:db8::1"}
	aliases.Listen = []string{":80"}
	if !IsPublicPageAlias(aliases) || IsPublicPage(aliases) {
		t.Fatal("public IP aliases were not distinguished from the primary site")
	}
}
