package contentmigration

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

// mergeTransferTree copies regular files into private staging and refuses to
// choose between different contents at the same public URL.
func mergeTransferTree(ctx context.Context, source, dest string) error {
	if _, err := os.Lstat(source); os.IsNotExist(err) {
		return nil
	} else if err != nil {
		return err
	}
	return filepath.WalkDir(source, func(name string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		rel, err := filepath.Rel(source, name)
		if err != nil {
			return err
		}
		target := filepath.Join(dest, rel)
		if entry.IsDir() {
			return os.MkdirAll(target, 0750)
		}
		if !entry.Type().IsRegular() {
			return fmt.Errorf("non-regular content at %s", name)
		}
		input, err := os.Open(name)
		if err != nil {
			return err
		}
		defer input.Close()
		out, err := os.OpenFile(target, os.O_WRONLY|os.O_EXCL|os.O_CREATE, 0640)
		if os.IsExist(err) {
			prior, err := os.Open(target)
			if err != nil {
				return err
			}
			defer prior.Close()
			a, b := sha256.New(), sha256.New()
			if _, err = io.Copy(a, input); err != nil {
				return err
			}
			if _, err = io.Copy(b, prior); err != nil {
				return err
			}
			if !bytes.Equal(a.Sum(nil), b.Sum(nil)) {
				return fmt.Errorf("content differs at %s", name)
			}
			return nil
		}
		if err != nil {
			return err
		}
		_, err = io.Copy(out, input)
		if err == nil {
			err = out.Sync()
		}
		closeErr := out.Close()
		if err != nil {
			return err
		}
		return closeErr
	})
}
