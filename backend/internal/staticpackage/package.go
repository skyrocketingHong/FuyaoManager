// Package staticpackage imports a prebuilt site without executing its contents.
package staticpackage

import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
)

const MaxUpload int64 = 64 << 20
const Kind = "static_package"
const Contract = "fuyao.static.release/v1"

var ErrInvalid = errors.New("invalid static website package")

type Release struct {
	SPAFallback   bool     `json:"spaFallback,omitempty"`
	Contract      string   `json:"contract"`
	SchemaVersion int      `json:"schemaVersion"`
	SiteID        string   `json:"siteId"`
	ReleaseID     string   `json:"releaseId"`
	Identity      Identity `json:"identity"`
	Reasons       []string `json:"reasons"`
}

type Identity struct {
	TreeDigest string `json:"treeDigest"`
	FileCount  int    `json:"fileCount"`
}

func validName(name string) bool {
	if name == "." || !fs.ValidPath(name) || !utf8.ValidString(name) || len(name) > 1024 || strings.ContainsAny(name, "\\:") || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return false
	}
	for _, part := range strings.Split(strings.ToLower(name), "/") {
		if len(part) > 255 || strings.TrimRight(part, " .") != part || (strings.HasPrefix(part, ".") && part != ".well-known") {
			return false
		}
	}
	switch strings.Split(strings.ToLower(name), "/")[0] {
	case "release.json", "__preview__", "__fuyao_preview__":
		return false
	}
	return true
}

func boundedDirectory(input io.ReaderAt, size int64) bool {
	const endSize = 22
	if size < endSize {
		return false
	}
	tail := make([]byte, min(size, endSize+65535))
	if _, err := input.ReadAt(tail, size-int64(len(tail))); err != nil {
		return false
	}
	marker := []byte{'P', 'K', 5, 6}
	for at := len(tail) - endSize; at >= 0; at-- {
		if !bytes.Equal(tail[at:at+4], marker) {
			continue
		}
		record := tail[at:]
		if int(binary.LittleEndian.Uint16(record[20:])) != len(record)-endSize {
			continue
		}
		files := int(binary.LittleEndian.Uint16(record[10:]))
		offset := int64(binary.LittleEndian.Uint32(record[16:]))
		directorySize := int64(binary.LittleEndian.Uint32(record[12:]))
		return binary.LittleEndian.Uint32(record[4:]) == 0 && int(binary.LittleEndian.Uint16(record[8:])) == files &&
			files > 0 && files <= publicationmedia.MaxFiles && directorySize <= 4<<20 && offset+directorySize == size-int64(len(record))
	}
	return false
}

// Extract accepts an archive rooted at the website or a single containing directory.
// The caller owns a new private directory and removes it on any failure.
func Extract(ctx context.Context, input io.ReaderAt, size int64, dest string) (Identity, error) {
	if size <= 0 || size > MaxUpload {
		return Identity{}, ErrInvalid
	}
	// archive/zip materializes its central directory in memory. Check its real
	// extent first so an upload cannot force unbounded per-entry allocation.
	if !boundedDirectory(input, size) {
		return Identity{}, ErrInvalid
	}
	z, err := zip.NewReader(input, size)
	if err != nil || len(z.File) == 0 || len(z.File) > publicationmedia.MaxFiles {
		return Identity{}, ErrInvalid
	}
	var prefix string
	// Pick exactly one index at the root or one level below; nested page indexes
	// remain normal assets once a root index has been identified.
	if fsInfo, err := fs.Stat(z, "index.html"); err != nil || !fsInfo.Mode().IsRegular() {
		for _, f := range z.File {
			if path.Base(f.Name) == "index.html" && strings.Count(f.Name, "/") == 1 {
				if prefix != "" {
					return Identity{}, ErrInvalid
				}
				prefix = strings.TrimSuffix(f.Name, "index.html")
			}
		}
		if prefix == "" {
			return Identity{}, ErrInvalid
		}
	}
	root, err := os.OpenRoot(dest)
	if err != nil {
		return Identity{}, err
	}
	defer root.Close()
	var total uint64
	names := map[string]bool{}
	for _, entry := range z.File {
		if err := ctx.Err(); err != nil {
			return Identity{}, err
		}
		raw := strings.TrimSuffix(entry.Name, "/")
		if !validName(raw) || entry.Flags&1 != 0 {
			return Identity{}, ErrInvalid
		}
		if prefix != "" && entry.Name == prefix && entry.Mode().IsDir() {
			continue
		}
		if !strings.HasPrefix(entry.Name, prefix) {
			return Identity{}, ErrInvalid
		}
		name := strings.TrimPrefix(raw, prefix)
		if !validName(name) || names[strings.ToLower(name)] {
			return Identity{}, ErrInvalid
		}
		names[strings.ToLower(name)] = true
		if entry.Mode().IsDir() {
			if err = root.MkdirAll(name, 0700); err != nil {
				return Identity{}, ErrInvalid
			}
			continue
		}
		if !entry.Mode().IsRegular() || entry.UncompressedSize64 > uint64(publicationmedia.MaxFileBytes) {
			return Identity{}, ErrInvalid
		}
		total += entry.UncompressedSize64
		if total > uint64(publicationmedia.MaxTreeBytes) {
			return Identity{}, ErrInvalid
		}
		if err = root.MkdirAll(path.Dir(name), 0700); err != nil {
			return Identity{}, ErrInvalid
		}
		out, e := root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if e != nil {
			return Identity{}, ErrInvalid
		}
		in, e := entry.Open()
		if e != nil {
			out.Close()
			return Identity{}, ErrInvalid
		}
		n, copyErr := io.Copy(out, io.LimitReader(in, int64(entry.UncompressedSize64)+1))
		closeErr := errors.Join(in.Close(), out.Close())
		if n != int64(entry.UncompressedSize64) || copyErr != nil || closeErr != nil {
			return Identity{}, ErrInvalid
		}
	}
	info, err := root.Stat("index.html")
	if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		return Identity{}, ErrInvalid
	}
	return Inspect(ctx, dest, false)
}

// Inspect hashes the normalized path and bytes of every regular file of a private
// tree in lexical order. Only the platform-created release metadata is excluded.
func Inspect(ctx context.Context, dir string, release bool) (Identity, error) {
	h := sha256.New()
	count := 0
	var total int64
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err = ctx.Err(); err != nil {
			return err
		}
		if p == dir {
			return nil
		}
		name, e := filepath.Rel(dir, p)
		if e != nil {
			return e
		}
		name = filepath.ToSlash(name)
		if release && name == "release.json" {
			return nil
		}
		if !validName(name) {
			return ErrInvalid
		}
		if d.IsDir() {
			return nil
		}
		if !d.Type().IsRegular() {
			return ErrInvalid
		}
		info, e := d.Info()
		if e != nil {
			return e
		}
		total += info.Size()
		count++
		if count > publicationmedia.MaxFiles || info.Size() > publicationmedia.MaxFileBytes || total > publicationmedia.MaxTreeBytes {
			return ErrInvalid
		}
		f, e := os.Open(p)
		if e != nil {
			return e
		}
		fileHash := sha256.New()
		n, e := io.Copy(fileHash, bufio.NewReader(f))
		e = errors.Join(e, f.Close())
		if e != nil || n != info.Size() {
			return ErrInvalid
		}
		_, e = fmt.Fprintf(h, "%s%c%x%c", name, 0, fileHash.Sum(nil), 0)
		return e
	})
	if err != nil {
		return Identity{}, err
	}
	return Identity{hex.EncodeToString(h.Sum(nil)), count}, nil
}
