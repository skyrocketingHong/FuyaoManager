package buildrunner

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMakeTreeWritableLeavesDependencyLinksAlone(t *testing.T) {
	root, source := t.TempDir(), filepath.Join(t.TempDir(), "source")
	if err := os.WriteFile(source, []byte("fixture"), 0444); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"source", "missing"} {
		if err := os.Symlink(filepath.Join(filepath.Dir(source), name), filepath.Join(root, name)); err != nil {
			t.Fatal(err)
		}
	}
	if err := MakeTreeWritable(root); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(source); err != nil || info.Mode().Perm()&0222 != 0 {
		t.Fatal("changed file outside the build tree")
	}
}
