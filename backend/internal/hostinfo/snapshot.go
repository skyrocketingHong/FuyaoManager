// Package hostinfo reads a bounded, non-privileged snapshot of the machine
// running the manager. No client paths, environment or process arguments.
package hostinfo

import (
	"context"
	"io"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"runtime/metrics"
	"slices"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sys/unix"
)

var started = time.Now()

type Disk struct {
	Roles     []string `json:"roles"`
	Total     uint64   `json:"total"`
	Used      uint64   `json:"used"`
	Available uint64   `json:"available"`
	Files     uint64   `json:"files"`
	FreeFiles uint64   `json:"freeFiles"`
}

type Network struct {
	Name        string   `json:"name"`
	Received    uint64   `json:"received"`
	Sent        uint64   `json:"sent"`
	ReceiveRate *float64 `json:"receiveRate,omitempty"`
	SendRate    *float64 `json:"sendRate,omitempty"`
}

type Snapshot struct {
	SampledAt        time.Time `json:"sampledAt"`
	Platform         string    `json:"platform"`
	Architecture     string    `json:"architecture"`
	OS               string    `json:"os,omitempty"`
	Kernel           string    `json:"kernel,omitempty"`
	Uptime           *uint64   `json:"uptime,omitempty"`
	CPUModel         string    `json:"cpuModel,omitempty"`
	LogicalCPUs      int       `json:"logicalCPUs"`
	CPUPercent       *float64  `json:"cpuPercent,omitempty"`
	Load             []float64 `json:"load,omitempty"`
	MemoryTotal      *uint64   `json:"memoryTotal,omitempty"`
	MemoryAvailable  *uint64   `json:"memoryAvailable,omitempty"`
	SwapTotal        *uint64   `json:"swapTotal,omitempty"`
	SwapFree         *uint64   `json:"swapFree,omitempty"`
	Disks            []Disk    `json:"disks"`
	Networks         []Network `json:"networks"`
	ProcessUptime    uint64    `json:"processUptime"`
	GoVersion        string    `json:"goVersion"`
	MaxProcs         int       `json:"maxProcs"`
	Goroutines       int       `json:"goroutines"`
	HeapBytes        uint64    `json:"heapBytes"`
	RSS              *uint64   `json:"rss,omitempty"`
	GroupMemory      *uint64   `json:"groupMemory,omitempty"`
	GroupMemoryLimit *uint64   `json:"groupMemoryLimit,omitempty"`
	GroupCPUs        *float64  `json:"groupCPUs,omitempty"`
}

func read(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()
	const maxBytes = 1 << 20
	data, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	if err != nil || len(data) > maxBytes {
		return ""
	}
	return strings.TrimSpace(string(data))
}
func field(text, prefix string) string {
	for line := range strings.SplitSeq(text, "\n") {
		if v, ok := strings.CutPrefix(line, prefix); ok {
			return strings.TrimSpace(v)
		}
	}
	return ""
}
func count(raw string) *uint64 {
	v, err := strconv.ParseUint(raw, 10, 64)
	if err != nil {
		return nil
	}
	return &v
}
func kib(text, key string) *uint64 {
	fields := strings.Fields(field(text, key+":"))
	if len(fields) != 2 || fields[1] != "kB" {
		return nil
	}
	n := count(fields[0])
	if n == nil || *n > math.MaxUint64/1024 {
		return nil
	}
	return new(*n * 1024)
}

type cpuTicks struct{ total, idle uint64 }

func ticks(stat string) cpuTicks {
	line, _, _ := strings.Cut(stat, "\n")
	fields := strings.Fields(line)
	if len(fields) < 5 || fields[0] != "cpu" {
		return cpuTicks{}
	}
	var t cpuTicks
	// guest and guest_nice are already included in user and nice.
	for i, field := range fields[1:min(len(fields), 9)] {
		v := count(field)
		if v == nil {
			return cpuTicks{}
		}
		t.total += *v
		if i == 3 || i == 4 {
			t.idle += *v
		}
	}
	return t
}
func busy(before, after cpuTicks) *float64 {
	if before.total == 0 || after.total <= before.total || after.idle < before.idle {
		return nil
	}
	total, idle := after.total-before.total, after.idle-before.idle
	if idle > total {
		return nil
	}
	return new(100 * float64(total-idle) / float64(total))
}
func interfaces(raw string) []Network {
	items := []Network{}
	for line := range strings.SplitSeq(raw, "\n") {
		name, values, ok := strings.Cut(line, ":")
		name = strings.TrimSpace(name)
		if !ok || name == "" || name == "lo" || len(name) > 64 {
			continue
		}
		f := strings.Fields(values)
		if len(f) < 16 {
			continue
		}
		rx, tx := count(f[0]), count(f[8])
		if rx == nil || tx == nil {
			continue
		}
		items = append(items, Network{Name: name, Received: *rx, Sent: *tx})
	}
	slices.SortFunc(items, func(a, b Network) int { return strings.Compare(a.Name, b.Name) })
	return items
}
func rates(before, after []Network, seconds float64) {
	if seconds <= 0 {
		return
	}
	last := make(map[string]Network, len(before))
	for _, n := range before {
		last[n.Name] = n
	}
	for i, n := range after {
		prev, ok := last[n.Name]
		if !ok {
			continue
		}
		if n.Received >= prev.Received {
			after[i].ReceiveRate = new(float64(n.Received-prev.Received) / seconds)
		}
		if n.Sent >= prev.Sent {
			after[i].SendRate = new(float64(n.Sent-prev.Sent) / seconds)
		}
	}
}

// Only report known mount roles. Several data directories often share one
// filesystem; count it once, using unprivileged available blocks for free space.
func disks(builds, releases string) []Disk {
	executable, _ := os.Executable()
	devices := map[uint64]int{}
	out := []Disk{}
	for _, entry := range []struct{ role, path string }{
		{"system", "/"}, {"manager", executable}, {"builds", builds}, {"releases", releases}, {"docker", "/var/lib/docker"},
	} {
		var st unix.Stat_t
		var fs unix.Statfs_t
		if entry.path == "" || unix.Stat(entry.path, &st) != nil {
			continue
		}
		dev := uint64(st.Dev)
		if i, ok := devices[dev]; ok {
			out[i].Roles = append(out[i].Roles, entry.role)
			continue
		}
		if unix.Statfs(entry.path, &fs) != nil || fs.Bsize <= 0 || fs.Blocks == 0 || fs.Bfree > fs.Blocks {
			continue
		}
		size := uint64(fs.Bsize)
		devices[dev] = len(out)
		available := uint64(fs.Bavail)
		if available > fs.Bfree {
			available = 0
		}
		out = append(out, Disk{Roles: []string{entry.role}, Total: fs.Blocks * size, Used: (fs.Blocks - fs.Bfree) * size, Available: available * size, Files: fs.Files, FreeFiles: fs.Ffree})
	}
	return out
}

func (s *Snapshot) linux() {
	s.OS = strings.Trim(field(read("/etc/os-release"), "PRETTY_NAME="), "\"")
	s.Kernel = read("/proc/sys/kernel/osrelease")
	if value, _, _ := strings.Cut(read("/proc/uptime"), "."); value != "" {
		s.Uptime = count(value)
	}
	info := read("/proc/cpuinfo")
	for _, key := range []string{"model name", "Hardware", "Processor"} {
		if v, found := strings.CutPrefix(field(info, key), ":"); found {
			s.CPUModel = strings.TrimSpace(v)
			break
		}
	}
	mem := read("/proc/meminfo")
	s.MemoryTotal = kib(mem, "MemTotal")
	s.MemoryAvailable = kib(mem, "MemAvailable")
	s.SwapTotal = kib(mem, "SwapTotal")
	s.SwapFree = kib(mem, "SwapFree")
	s.RSS = kib(read("/proc/self/status"), "VmRSS")
	if parts := strings.Fields(read("/proc/loadavg")); len(parts) >= 3 {
		for _, raw := range parts[:3] {
			v, err := strconv.ParseFloat(raw, 64)
			if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
				s.Load = nil
				break
			}
			s.Load = append(s.Load, v)
		}
	}
	// Cgroup v2 reports the service's own scope, not the host-wide totals.
	group := field(read("/proc/self/cgroup"), "0::")
	if filepath.IsAbs(group) && filepath.Clean(group) == group {
		dir := filepath.Join("/sys/fs/cgroup", group)
		s.GroupMemory = count(read(filepath.Join(dir, "memory.current")))
		s.GroupMemoryLimit = count(read(filepath.Join(dir, "memory.max")))
		if quota := strings.Fields(read(filepath.Join(dir, "cpu.max"))); len(quota) == 2 {
			n, period := count(quota[0]), count(quota[1])
			if n != nil && period != nil && *period != 0 {
				s.GroupCPUs = new(float64(*n) / float64(*period))
			}
		}
	}
}

func Sample(ctx context.Context, builds, releases string) (Snapshot, error) {
	s := Snapshot{Platform: runtime.GOOS, Architecture: runtime.GOARCH, LogicalCPUs: runtime.NumCPU(), MaxProcs: runtime.GOMAXPROCS(0), GoVersion: runtime.Version(), Goroutines: runtime.NumGoroutine(), Networks: []Network{}}
	if runtime.GOOS == "linux" {
		s.linux()
		first := ticks(read("/proc/stat"))
		networks := interfaces(read("/proc/net/dev"))
		at := time.Now()
		select {
		case <-ctx.Done():
			return Snapshot{}, ctx.Err()
		case <-time.After(200 * time.Millisecond):
		}
		s.CPUPercent = busy(first, ticks(read("/proc/stat")))
		s.Networks = interfaces(read("/proc/net/dev"))
		rates(networks, s.Networks, time.Since(at).Seconds())
	}
	s.Disks = disks(builds, releases)
	sample := []metrics.Sample{{Name: "/memory/classes/heap/objects:bytes"}}
	metrics.Read(sample)
	s.HeapBytes = sample[0].Value.Uint64()
	s.ProcessUptime = uint64(time.Since(started) / time.Second)
	s.SampledAt = time.Now().UTC()
	return s, ctx.Err()
}
