package hostinfo

import (
	"context"
	"testing"
)

func TestSnapshotAndUnavailableMeasurements(t *testing.T) {
	one := ticks("cpu  10 0 10 76 4 0 0 0 9 0\ncpu0 999")
	two := ticks("cpu  20 0 10 86 4 0 0 0 16 0")
	if pct := busy(one, two); pct == nil || *pct != 50 {
		t.Fatal("wrong cpu delta")
	}
	if busy(two, one) != nil || busy(ticks("invalid"), two) != nil {
		t.Fatal("reset CPU counter treated as a real sample")
	}
	if v := kib("MemFree: 123 kB\nMemAvailable: 0 kB", "MemAvailable"); v == nil || *v != 0 || kib("", "MemTotal") != nil {
		t.Fatal("unknown and zero memory collapsed")
	}
	before := interfaces("lo: 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n  eth0: 200 0 0 0 0 0 0 0 5 0 0 0 0 0 0 0")
	after := interfaces("eth0: 100 0 0 0 0 0 0 0 45 0 0 0 0 0 0 0")
	rates(before, after, 0.5)
	if len(before) != 1 || len(after) != 1 || after[0].ReceiveRate != nil || after[0].SendRate == nil || *after[0].SendRate != 80 {
		t.Fatal(after)
	}
	dir := t.TempDir()
	s, err := Sample(t.Context(), dir, dir)
	if err != nil || s.LogicalCPUs < 1 || s.GoVersion == "" || len(s.Disks) == 0 || s.SampledAt.IsZero() {
		t.Fatal(err, s)
	}
	var found bool
	for _, disk := range s.Disks {
		if disk.Used > disk.Total || disk.Available > disk.Total-disk.Used {
			t.Fatal(disk)
		}
		for i, role := range disk.Roles {
			if role == "builds" && i+1 < len(disk.Roles) && disk.Roles[i+1] == "releases" {
				found = true
			}
		}
	}
	if !found {
		t.Fatal("did not deduplicate shared filesystems")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := Sample(ctx, dir, dir); err != context.Canceled {
		t.Fatal("ignores cancellation")
	}
}
