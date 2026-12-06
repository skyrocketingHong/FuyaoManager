package radar

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
)

func TestPublishedCalendarScope(t *testing.T) {
	root := t.TempDir()
	const calendar = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"
	for name, text := range map[string]string{"all.ics": calendar, "config.yaml": "internal", "secret.txt": "secret"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(text), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for name, target := range map[string]string{"cn.ics": "secret.txt", "us.ics": "../private"} {
		if err := os.Symlink(target, filepath.Join(root, name)); err != nil {
			t.Fatal(err)
		}
	}
	files, err := ReadFiles(root, "")
	if err != nil || len(files.Entries) != 1 || files.Entries[0].Path != "all.ics" {
		t.Fatalf("unexpected files: %+v %v", files, err)
	}
	files, err = ReadFiles(root, "all.ics")
	if err != nil || files.Text == nil || *files.Text != calendar {
		t.Fatalf("unexpected preview: %+v %v", files, err)
	}
	for _, name := range []string{"config.yaml", "../private", "cn.ics", "us.ics", "global.ics", "/all.ics"} {
		if _, err := ReadFiles(root, name); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("%q returned %v", name, err)
		}
	}
	file, err := os.Create(filepath.Join(root, "global.ics"))
	if err != nil {
		t.Fatal(err)
	}
	if err := file.Truncate(maxCalendarBytes + 1); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadFiles(root, "global.ics"); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("oversized preview returned %v", err)
	}
	files, err = ReadFiles(filepath.Join(root, "missing"), "")
	if err != nil || files.Entries == nil || len(files.Entries) != 0 {
		t.Fatalf("missing publication directory: %+v %v", files, err)
	}
}
