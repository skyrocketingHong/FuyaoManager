package staticpackage

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
)

// SnapshotOriginal uses the static-package identity for an existing, served
// website. A read-only pass as the web server and a copy as the app account
// must produce the same identity before the build is recorded.
func SnapshotOriginal(ctx context.Context, source, destination string) (Identity, error) {
	if source == "/" {
		return Identity{}, ErrInvalid
	}
	if destination != "" {
		parent, err := filepath.EvalSymlinks(filepath.Dir(destination))
		if err != nil {
			return Identity{}, err
		}
		relative, err := filepath.Rel(source, filepath.Join(parent, filepath.Base(destination)))
		if err != nil || (relative != ".." && !strings.HasPrefix(relative, ".."+string(os.PathSeparator))) {
			return Identity{}, ErrInvalid
		}
	}
	dir, err := publicationmedia.OpenDirectory(source)
	if err != nil {
		return Identity{}, err
	}
	defer dir.Close()
	root, err := os.OpenRoot(source)
	if err != nil {
		return Identity{}, err
	}
	defer root.Close()
	anchored, err := dir.Stat()
	if err != nil {
		return Identity{}, err
	}
	actual, err := root.Stat(".")
	if err != nil || !os.SameFile(anchored, actual) {
		return Identity{}, ErrInvalid
	}
	if destination != "" {
		if err := os.Mkdir(destination, 0700); err != nil {
			return Identity{}, err
		}
	}
	tree := sha256.New()
	var total int64
	var files, entries int
	var index bool
	err = fs.WalkDir(root.FS(), ".", func(name string, d fs.DirEntry, readErr error) error {
		if readErr != nil {
			return readErr
		}
		if err := ctx.Err(); err != nil || name == "." {
			return err
		}
		entries++
		if entries > publicationmedia.MaxFiles || !validName(name) {
			return ErrInvalid
		}
		if d.IsDir() {
			if destination != "" {
				return os.Mkdir(filepath.Join(destination, filepath.FromSlash(name)), 0700)
			}
			return nil
		}
		before, err := d.Info()
		if err != nil || !before.Mode().IsRegular() || before.Size() > publicationmedia.MaxFileBytes {
			return ErrInvalid
		}
		stat, ok := before.Sys().(*syscall.Stat_t)
		if !ok || stat.Nlink != 1 {
			return ErrInvalid
		}
		total += before.Size()
		if total > publicationmedia.MaxTreeBytes {
			return ErrInvalid
		}
		in, err := root.OpenFile(name, os.O_RDONLY|syscall.O_NONBLOCK|syscall.O_NOFOLLOW, 0)
		if err != nil {
			return err
		}
		defer in.Close()
		observed, err := in.Stat()
		if err != nil || !os.SameFile(before, observed) {
			return ErrInvalid
		}
		hash := sha256.New()
		var writer io.Writer = hash
		var output *os.File
		if destination != "" {
			output, err = os.OpenFile(filepath.Join(destination, filepath.FromSlash(name)), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
			if err != nil {
				return err
			}
			writer = io.MultiWriter(hash, output)
		}
		n, err := io.Copy(writer, io.LimitReader(in, before.Size()+1))
		if output != nil {
			closeErr := output.Close()
			if err == nil {
				err = closeErr
			}
		}
		if err != nil {
			return err
		}
		after, err := in.Stat()
		if err != nil || before.Size() != n || after.Size() != n || !after.ModTime().Equal(before.ModTime()) {
			return ErrInvalid
		}
		if name == "index.html" && n > 0 {
			index = true
		}
		files++
		_, err = fmt.Fprintf(tree, "%s%c%x%c", name, 0, hash.Sum(nil), 0)
		return err
	})
	if err != nil {
		return Identity{}, err
	}
	if !index {
		return Identity{}, ErrInvalid
	}
	return Identity{TreeDigest: hex.EncodeToString(tree.Sum(nil)), FileCount: files}, nil
}
