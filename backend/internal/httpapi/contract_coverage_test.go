package httpapi

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

// repoRoot resolves the repository root from this test file's location.
func repoRoot(t *testing.T) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot locate the test file")
	}
	return filepath.Join(filepath.Dir(file), "..", "..", "..")
}

// TestRouteContractCoverage asserts the Go route table and the OpenAPI
// contract describe exactly the same operation set: every registered route
// has a path+method entry with a matching operationId in
// contracts/openapi/openapi.yaml, and the contract declares no operation
// the server does not register. Generating types and linting the file is not
// enough — an implemented route missing from the contract (or vice versa)
// fails here.
func TestRouteContractCoverage(t *testing.T) {
	contractOps := parseOpenAPIOperations(t, filepath.Join(repoRoot(t),
		"contracts", "openapi", "openapi.yaml"))

	routes := (&API{}).Routes()
	if len(routes) == 0 {
		t.Fatal("route table is empty")
	}
	seen := map[string]bool{}
	for _, route := range routes {
		key := route.Method + " " + route.Pattern
		op, ok := contractOps[key]
		if !ok {
			t.Errorf("route %s has no OpenAPI operation", key)
			continue
		}
		if op != route.OperationID {
			t.Errorf("route %s declares operationId %q but the contract says %q",
				key, route.OperationID, op)
		}
		if seen[key] {
			t.Errorf("route %s registered more than once", key)
		}
		seen[key] = true
	}
	for key := range contractOps {
		if !seen[key] {
			t.Errorf("OpenAPI operation %s has no registered route", key)
		}
	}
}

// Read Path Item objects rather than relying on indentation or key order.
// OpenAPI 3.2 adds QUERY and additionalOperations alongside standard methods.
func parseOpenAPIOperations(t *testing.T, path string) map[string]string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		OpenAPI string                          `yaml:"openapi"`
		Paths   map[string]map[string]yaml.Node `yaml:"paths"`
	}
	if err := yaml.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	if spec.OpenAPI != "3.2.1" {
		t.Fatalf("unexpected OpenAPI version %q", spec.OpenAPI)
	}
	ops := map[string]string{}
	for path, item := range spec.Paths {
		register := func(method string, node yaml.Node) {
			var operation struct {
				ID string `yaml:"operationId"`
			}
			key := strings.ToUpper(method) + " " + path
			if err := node.Decode(&operation); err != nil || operation.ID == "" || ops[key] != "" {
				t.Fatalf("invalid or duplicate OpenAPI operation %s", key)
			}
			ops[key] = operation.ID
		}
		for method, node := range item {
			switch method {
			case "get", "post", "put", "patch", "delete", "head", "options", "trace", "query":
				register(method, node)
			case "additionalOperations":
				var additional map[string]yaml.Node
				if err := node.Decode(&additional); err != nil {
					t.Fatal(err)
				}
				for verb, value := range additional {
					register(verb, value)
				}
			}
		}
	}
	return ops
}
