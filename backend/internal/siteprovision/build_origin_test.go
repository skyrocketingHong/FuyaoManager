package siteprovision

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestManagedBuildOriginOnlyReplacesProvisionedDefault(t *testing.T) {
	config := t.TempDir()
	file := filepath.Join(config, "site.yaml")
	for _, test := range []struct{ initial, expected string }{
		{unassignedSiteURL, "http://example.test:8080"},
		{"https://custom.test/base", "https://custom.test/base"},
	} {
		doc := "site:\n  url: '" + test.initial + "'\n  custom: keep\n"
		if err := os.WriteFile(file, []byte(doc), 0640); err != nil {
			t.Fatal(err)
		}
		if err := UseManagedWebsiteOrigin(config, "http://example.test:8080"); err != nil {
			t.Fatal(err)
		}
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(data), test.expected) || !strings.Contains(string(data), "custom: keep") {
			t.Fatalf("Unexpected private config: %s", data)
		}
		if test.initial == test.expected && string(data) != doc {
			t.Fatal("An explicit URL caused the file to be rewritten")
		}
	}
}
