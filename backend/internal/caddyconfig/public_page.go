package caddyconfig

import (
	"net"
	"slices"
	"strings"
)

const PublicPageHost = "manager.fuyaoskyrocket.ing"
const PublicPageRoot = "/srv/fuyao-admin/static-page"

// IsPublicPage identifies the platform's public HTTPS route in the safe
// inventory. The private listener has the same host and proxies the console.
func IsPublicPage(site Site) bool {
	return publicPageStatic(site, ":443") && len(site.Hosts) == 1 && site.Hosts[0] == PublicPageHost
}

// IsPublicPageAlias identifies the direct public-IP HTTP routes serving the
// same page. They stay linked to the HTTPS route through the source snippet.
func IsPublicPageAlias(site Site) bool {
	if !publicPageStatic(site, ":80") || len(site.Hosts) == 0 {
		return false
	}
	for _, host := range site.Hosts {
		if net.ParseIP(host) == nil {
			return false
		}
	}
	return true
}

func publicPageStatic(site Site, listen string) bool {
	if site.Kind != KindStatic || site.Root != PublicPageRoot || site.RootHasPlaceholder ||
		site.DuplicateCount > 1 || len(site.Listen) != 1 || site.Listen[0] != listen {
		return false
	}
	reasons := strings.Split(site.Reason, ",")
	return !slices.Contains(reasons, "mixed_handlers") && !slices.Contains(reasons, "reverse_proxy_read_only")
}
