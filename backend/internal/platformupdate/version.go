package platformupdate

import (
	"regexp"
	"strings"

	"golang.org/x/mod/semver"
)

var buildNumberPattern = regexp.MustCompile(`^[1-9][0-9]*[A-Z]+[1-9][0-9]*$`)

// Call after productVersion validation. Keep suffixes intact in user-facing labels.
func displayProductVersion(version string) string {
	if strings.ContainsAny(version, "-+") {
		return version
	}
	return strings.TrimSuffix(strings.TrimSuffix(version, ".0"), ".0")
}

func productVersion(value string) (string, bool) {
	// x/mod also accepts abbreviated versions. Require a complete source version here.
	v := "v" + value
	if !semver.IsValid(v) || semver.Canonical(v)+semver.Build(v) != v {
		return "", false
	}
	return v, true
}

func compareProductVersions(left, right string) int {
	a, _ := productVersion(left)
	b, _ := productVersion(right)
	return semver.Compare(a, b)
}

func newerProductVersion(candidate, current string) bool {
	_, known := productVersion(current)
	return known && compareProductVersions(candidate, current) > 0
}
