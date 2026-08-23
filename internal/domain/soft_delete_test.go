package domain

import (
	"testing"
	"time"
)

func TestSoftDeletedExpired(t *testing.T) {
	now := time.Date(2026, 8, 23, 12, 0, 0, 0, time.UTC)
	deleted31DaysAgo := now.Add(-31 * 24 * time.Hour).Format(time.RFC3339)
	deletedExactly30DaysAgo := now.Add(-SoftDeletedUnitRetention).Format(time.RFC3339)
	deleted29DaysAgo := now.Add(-29 * 24 * time.Hour).Format(time.RFC3339)

	if !SoftDeletedExpired(deleted31DaysAgo, now) {
		t.Fatal("expected a unit deleted 31 days ago to be expired")
	}
	if !SoftDeletedExpired(deletedExactly30DaysAgo, now) {
		t.Fatal("expected a unit deleted exactly 30 days ago to be expired")
	}
	if SoftDeletedExpired(deleted29DaysAgo, now) {
		t.Fatal("expected a unit deleted 29 days ago to still be recoverable")
	}
	if SoftDeletedExpired("", now) {
		t.Fatal("active units must not be treated as expired")
	}
	if SoftDeletedExpired("not-a-timestamp", now) {
		t.Fatal("unparseable timestamps must not be treated as expired")
	}
}