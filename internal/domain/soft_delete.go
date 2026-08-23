package domain

import "time"

// SoftDeletedUnitRetention is how long a unit stays recoverable after soft delete.
const SoftDeletedUnitRetention = 30 * 24 * time.Hour

// SoftDeletedExpired reports whether a unit has been soft-deleted long enough
// to be permanently removed.
func SoftDeletedExpired(deletedAt string, now time.Time) bool {
	if deletedAt == "" {
		return false
	}
	parsed, err := time.Parse(time.RFC3339, deletedAt)
	if err != nil {
		return false
	}
	return !now.Before(parsed.Add(SoftDeletedUnitRetention))
}