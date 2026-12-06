// Package radar exposes the operator-installed AppleWatchChallengeRadar capability.
package radar

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"slices"
	"time"
	"unicode/utf8"

	"golang.org/x/sys/unix"
)

const maxCalendarBytes = 2 << 20

var (
	ErrBusy       = errors.New("radar operation in progress")
	ErrRejected   = errors.New("radar operation rejected")
	ErrTooLarge   = errors.New("radar file too large")
	calendarFiles = []string{"all.ics", "cn.ics", "global.ics", "history.ics", "upcoming.ics", "us.ics"}
)

type Status struct {
	Configured  bool   `json:"configured"`
	State       string `json:"state"`
	Image       string `json:"image,omitempty"`
	StagedImage string `json:"stagedImage,omitempty"`
	Deployment  string `json:"deployment"`
	Operation   string `json:"operation,omitempty"`
}

type Logs struct {
	Text      string `json:"text"`
	Truncated bool   `json:"truncated"`
}

type File struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Kind string `json:"kind"`
	Size int64  `json:"size"`
}

type Files struct {
	Path    string  `json:"path"`
	Entries []File  `json:"entries"`
	Text    *string `json:"text,omitempty"`
}

type Request struct {
	Op     string `json:"op"`
	Action string `json:"action,omitempty"`
	Source string `json:"source,omitempty"`
	Tail   int    `json:"tail,omitempty"`
}

type Result struct {
	Status *Status `json:"status,omitempty"`
	Logs   *Logs   `json:"logs,omitempty"`
	Error  string  `json:"error,omitempty"`
}

func ValidAction(action string) bool {
	switch action {
	case "deploy", "start", "stop", "restart":
		return true
	}
	return false
}

// Control uses one root-owned, zero-argument capability. ASVS 1.2.5 and 2.2.1:
// no browser-supplied executable, Docker endpoint, unit or command argument.
func Control(ctx context.Context, request Request) (Result, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	input, err := json.Marshal(request)
	if err != nil {
		return Result{}, err
	}
	cmd := exec.CommandContext(ctx, "/usr/bin/sudo", "-n", "/usr/local/sbin/fuyao-radar-control")
	cmd.Stdin = bytes.NewReader(input)
	output, err := cmd.Output()
	if err != nil {
		return Result{}, err
	}
	var result Result
	if err := json.Unmarshal(output, &result); err != nil {
		return Result{}, err
	}
	switch result.Error {
	case "busy":
		return Result{}, ErrBusy
	case "rejected":
		return Result{}, ErrRejected
	case "":
		return result, nil
	default:
		return Result{}, errors.New("radar control unavailable")
	}
}

func ReadFiles(directory, path string) (Files, error) {
	files := Files{Path: path, Entries: []File{}}
	if path != "" && !slices.Contains(calendarFiles, path) {
		return Files{}, fs.ErrNotExist
	}
	root, err := os.Open(directory)
	if errors.Is(err, fs.ErrNotExist) && path == "" {
		return files, nil
	}
	if err != nil {
		return Files{}, err
	}
	defer root.Close()
	if path != "" {
		// ASVS 5.3: never follow links or block on special files in the writable public output.
		fd, err := unix.Openat(int(root.Fd()), path, unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
		if errors.Is(err, unix.ELOOP) {
			return Files{}, fs.ErrNotExist
		}
		if err != nil {
			return Files{}, err
		}
		file := os.NewFile(uintptr(fd), path)
		defer file.Close()
		info, err := file.Stat()
		if err != nil {
			return Files{}, err
		}
		if !info.Mode().IsRegular() {
			return Files{}, fs.ErrNotExist
		}
		if info.Size() > maxCalendarBytes {
			return Files{}, ErrTooLarge
		}
		data, err := io.ReadAll(io.LimitReader(file, maxCalendarBytes+1))
		if err != nil {
			return Files{}, err
		}
		if len(data) > maxCalendarBytes {
			return Files{}, ErrTooLarge
		}
		if !utf8.Valid(data) {
			return Files{}, fmt.Errorf("invalid UTF-8 calendar")
		}
		text := string(data)
		files.Text = &text
		return files, nil
	}
	for _, name := range calendarFiles {
		var info unix.Stat_t
		err := unix.Fstatat(int(root.Fd()), name, &info, unix.AT_SYMLINK_NOFOLLOW)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return Files{}, err
		}
		if info.Mode&unix.S_IFMT == unix.S_IFREG {
			files.Entries = append(files.Entries, File{Name: name, Path: name, Kind: "file", Size: info.Size})
		}
	}
	return files, nil
}
