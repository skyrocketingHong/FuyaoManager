package staticpackage

import (
	"regexp"
	"strings"
)

// Both Caddy and the authenticated preview use this expression when the
// operator explicitly enables single-page navigation for an upload.
const ResourcePath = `(?i)^/(api|_amapservice|assets|_app|js|css|font|fonts|images|wp-content|media|data|favicon)(/|$)|(^|/)[^/]*[.][^/]*(/|$)`

var resourcePath = regexp.MustCompile(ResourcePath)

func NavigationRequest(path, accept string) bool {
	return strings.Contains(strings.ToLower(accept), "text/html") && !resourcePath.MatchString(path)
}
