package biometric_test

import (
	"errors"
	"testing"

	"MetalTracker/internal/security"
	"MetalTracker/internal/security/biometric"
)

func TestBiometricErrorsAreDistinct(t *testing.T) {
	cases := []error{
		biometric.ErrUnavailable,
		biometric.ErrCancelled,
		biometric.ErrNotEnrolled,
		biometric.ErrStaleEnrollment,
		biometric.ErrFailed,
	}
	for index, left := range cases {
		for otherIndex, right := range cases {
			if index == otherIndex {
				continue
			}
			if errors.Is(left, right) {
				t.Fatalf("expected %v and %v to be distinct", left, right)
			}
		}
	}
}

func TestVaultBiometricEnrollmentRoundTrip(t *testing.T) {
	restore := security.SetArgonParametersForTest(1, 8*1024)
	defer restore()

	temporaryDirectory := t.TempDir()
	vault, err := security.NewVault(temporaryDirectory)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := vault.Setup("123456"); err != nil {
		t.Fatal(err)
	}

	unlockKey, err := security.GenerateDEK()
	if err != nil {
		t.Fatal(err)
	}
	if err := vault.EnableBiometricUnlock("123456", unlockKey, biometric.PlatformTouchID, nil); err != nil {
		t.Fatal(err)
	}

	platform, payload, enabled, err := vault.BiometricEnrollment()
	if err != nil {
		t.Fatal(err)
	}
	if !enabled || platform != biometric.PlatformTouchID {
		t.Fatalf("expected touchid enrollment, got enabled=%v platform=%q", enabled, platform)
	}
	if len(payload) != 0 {
		t.Fatalf("expected empty payload for touchid")
	}

	if err := vault.Lock(); err != nil {
		t.Fatal(err)
	}
	if err := vault.UnlockWithBiometric(unlockKey); err != nil {
		t.Fatal(err)
	}
	if !vault.IsUnlocked() {
		t.Fatalf("expected vault unlocked")
	}

	if err := vault.ClearBiometricUnlock(); err != nil {
		t.Fatal(err)
	}
	_, _, enabled, err = vault.BiometricEnrollment()
	if err != nil {
		t.Fatal(err)
	}
	if enabled {
		t.Fatalf("expected biometric enrollment cleared")
	}
}

func TestUnlockWithBiometricDoesNotAffectPinLockout(t *testing.T) {
	restore := security.SetArgonParametersForTest(1, 8*1024)
	defer restore()

	temporaryDirectory := t.TempDir()
	vault, err := security.NewVault(temporaryDirectory)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := vault.Setup("123456"); err != nil {
		t.Fatal(err)
	}
	unlockKey, err := security.GenerateDEK()
	if err != nil {
		t.Fatal(err)
	}
	if err := vault.EnableBiometricUnlock("123456", unlockKey, biometric.PlatformTouchID, nil); err != nil {
		t.Fatal(err)
	}
	if err := vault.Lock(); err != nil {
		t.Fatal(err)
	}

	wrongKey, err := security.GenerateDEK()
	if err != nil {
		t.Fatal(err)
	}
	if err := vault.UnlockWithBiometric(wrongKey); err == nil {
		t.Fatalf("expected biometric unlock failure")
	}
	if err := vault.Unlock("123456"); err != nil {
		t.Fatalf("PIN unlock should still work after biometric failure: %v", err)
	}
}
