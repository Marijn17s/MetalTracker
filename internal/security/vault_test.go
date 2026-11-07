package security

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func lowerArgonCostForTest(t *testing.T) {
	t.Helper()
	restore := SetArgonParametersForTest(1, 8*1024)
	t.Cleanup(restore)
}

func newTestVault(t *testing.T) *Vault {
	t.Helper()
	lowerArgonCostForTest(t)
	vault, err := NewVault(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return vault
}

func TestNewVaultRemovesStaleSessionDatabase(t *testing.T) {
	dataDirectory := t.TempDir()
	sessionPath := filepath.Join(dataDirectory, "vault.session.db")
	if err := os.WriteFile(sessionPath, []byte("stale plaintext"), 0o600); err != nil {
		t.Fatal(err)
	}

	if _, err := NewVault(dataDirectory); err != nil {
		t.Fatal(err)
	}

	if _, err := os.Stat(sessionPath); !os.IsNotExist(err) {
		t.Fatalf("expected stale session database to be removed at startup")
	}
}

func TestLockUnlockRoundTripPreservesSessionData(t *testing.T) {
	vault := newTestVault(t)
	if _, err := vault.Setup("123456"); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(vault.PlainDBPath(), []byte("holdings-database"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := vault.Persist(); err != nil {
		t.Fatal(err)
	}
	if err := vault.Lock(); err != nil {
		t.Fatal(err)
	}
	if vault.IsUnlocked() {
		t.Fatalf("expected vault to be locked")
	}
	if err := vault.Unlock("123456"); err != nil {
		t.Fatalf("unlock after lock failed: %v", err)
	}

	plain, err := os.ReadFile(vault.PlainDBPath())
	if err != nil {
		t.Fatal(err)
	}
	if string(plain) != "holdings-database" {
		t.Fatalf("expected session data to survive lock/unlock, got %q", plain)
	}
	// A leftover temporary file would mean the atomic write left debris.
	leftoverTemp := vault.EncDBPath() + ".tmp"
	if _, err := os.Stat(leftoverTemp); !os.IsNotExist(err) {
		t.Fatalf("expected no leftover temporary encrypted database")
	}
}

func TestUnlockRejectsCorruptEncryptedDatabase(t *testing.T) {
	vault := newTestVault(t)
	if _, err := vault.Setup("123456"); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(vault.PlainDBPath(), []byte("holdings-database"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := vault.Persist(); err != nil {
		t.Fatal(err)
	}
	if err := vault.Lock(); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(vault.EncDBPath(), []byte("corrupted-ciphertext"), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := vault.Unlock("123456"); err == nil {
		t.Fatalf("expected unlock to fail on a corrupted encrypted database")
	}
	if vault.IsUnlocked() {
		t.Fatalf("expected vault to stay locked after a failed decrypt")
	}
}

func TestFailedPINAttemptsSetAndResetLockout(t *testing.T) {
	vault := newTestVault(t)
	if _, err := vault.Setup("123456"); err != nil {
		t.Fatal(err)
	}
	if err := vault.Lock(); err != nil {
		t.Fatal(err)
	}

	if err := vault.Unlock("654321"); !errors.Is(err, ErrInvalidPIN) {
		t.Fatalf("expected ErrInvalidPIN, got %v", err)
	}

	meta, err := readMetaFile(t, vault.MetaPath())
	if err != nil {
		t.Fatal(err)
	}
	if meta.FailedAttempts != 1 {
		t.Fatalf("expected 1 failed attempt, got %d", meta.FailedAttempts)
	}
	if meta.LockUntilUnix <= time.Now().Unix()-1 {
		t.Fatalf("expected a lockout deadline in the future")
	}

	// Skip the short delay, then verify a correct PIN resets the counters.
	meta.LockUntilUnix = 0
	if err := writeMetaFile(t, vault.MetaPath(), meta); err != nil {
		t.Fatal(err)
	}
	if err := vault.Unlock("123456"); err != nil {
		t.Fatalf("correct PIN rejected after clearing lockout: %v", err)
	}

	meta, err = readMetaFile(t, vault.MetaPath())
	if err != nil {
		t.Fatal(err)
	}
	if meta.FailedAttempts != 0 || meta.LockUntilUnix != 0 {
		t.Fatalf("expected failed attempts to reset on success, got %d / %d", meta.FailedAttempts, meta.LockUntilUnix)
	}
}

func TestSessionDatabaseIsEncryptedWhenUnlockedDataPersists(t *testing.T) {
	vault := newTestVault(t)
	if _, err := vault.Setup("123456"); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(vault.PlainDBPath(), []byte("holdings-database"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := vault.Persist(); err != nil {
		t.Fatal(err)
	}

	encrypted, err := os.ReadFile(vault.EncDBPath())
	if err != nil {
		t.Fatal(err)
	}
	if string(encrypted) == "holdings-database" {
		t.Fatalf("encrypted database file contains plaintext")
	}
}

func readMetaFile(t *testing.T, path string) (VaultMeta, error) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		return VaultMeta{}, err
	}
	var meta VaultMeta
	if err := json.Unmarshal(data, &meta); err != nil {
		return VaultMeta{}, err
	}
	return meta, nil
}

func writeMetaFile(t *testing.T, path string, meta VaultMeta) error {
	t.Helper()
	data, err := json.Marshal(meta)
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o600)
}
