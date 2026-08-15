package service

import (
	"errors"

	"MetalTracker/internal/apperr"
	"MetalTracker/internal/security"
	"MetalTracker/internal/security/biometric"
)

type BiometricStatus struct {
	Available     bool   `json:"available"`
	Enabled       bool   `json:"enabled"`
	Platform      string `json:"platform"`
	PlatformLabel string `json:"platformLabel"`
	CanEnroll     bool   `json:"canEnroll"`
}

func (services *AppServices) GetBiometricStatus() (BiometricStatus, error) {
	provider := biometric.Default()
	status := BiometricStatus{
		Available:     provider.Available(),
		Platform:      provider.Platform(),
		PlatformLabel: provider.PlatformLabel(),
	}

	platform, _, enabled, err := services.vault.BiometricEnrollment()
	if err != nil && !errors.Is(err, security.ErrVaultMissing) {
		return status, mapError(err)
	}
	status.Enabled = enabled && platform == provider.Platform()
	if status.Enabled {
		status.Platform = platform
		status.PlatformLabel = provider.PlatformLabel()
	}
	status.CanEnroll = status.Available && services.vault.IsUnlocked()
	return status, nil
}

func (services *AppServices) EnableBiometricUnlock(pin string) error {
	services.mu.Lock()
	defer services.mu.Unlock()

	if err := services.requireUnlockedLocked(); err != nil {
		return mapError(err)
	}
	provider := biometric.Default()
	if !provider.Available() {
		return apperr.New(apperr.CodeBiometricUnavailable, "Biometric unlock is not available on this device")
	}
	if err := services.vault.VerifyPIN(pin); err != nil {
		return mapError(err)
	}

	prompt := "Enable biometric unlock for MetalTracker"
	unlockKey, credential, err := provider.Enroll(prompt)
	if err != nil {
		return mapBiometricError(err)
	}
	if err := services.vault.EnableBiometricUnlock(pin, unlockKey, credential.Platform, credential.Payload); err != nil {
		_ = provider.Delete(credential)
		return mapError(err)
	}
	zeroBytes(unlockKey)
	return nil
}

func (services *AppServices) DisableBiometricUnlock() error {
	services.mu.Lock()
	defer services.mu.Unlock()

	if err := services.requireUnlockedLocked(); err != nil {
		return mapError(err)
	}
	services.clearBiometricLocked()
	return nil
}

func (services *AppServices) UnlockWithBiometric() error {
	services.mu.Lock()
	defer services.mu.Unlock()

	platform, payload, enabled, err := services.vault.BiometricEnrollment()
	if err != nil {
		return mapError(err)
	}
	if !enabled {
		return apperr.New(apperr.CodeBiometricUnavailable, "Biometric unlock is not enabled")
	}

	provider := biometric.Default()
	if !provider.Available() {
		return apperr.New(apperr.CodeBiometricUnavailable, "Biometric unlock is not available on this device")
	}

	prompt := "Unlock MetalTracker"
	if provider.PlatformLabel() != "" {
		prompt = "Unlock MetalTracker with " + provider.PlatformLabel()
	}
	unlockKey, err := provider.Unlock(prompt, biometric.Credential{
		Platform: platform,
		Payload:  payload,
	})
	if err != nil {
		if errors.Is(err, biometric.ErrStaleEnrollment) || errors.Is(err, biometric.ErrNotEnrolled) {
			services.clearBiometricLocked()
		}
		return mapBiometricError(err)
	}
	if err := services.vault.UnlockWithBiometric(unlockKey); err != nil {
		zeroBytes(unlockKey)
		if errors.Is(err, security.ErrBiometric) {
			services.clearBiometricLocked()
			return apperr.New(apperr.CodeBiometricStale, "Biometric unlock needs to be set up again")
		}
		return mapError(err)
	}
	zeroBytes(unlockKey)

	if err := services.openVaultDBLocked(); err != nil {
		_ = services.vault.Lock()
		return mapError(err)
	}
	if err := services.applySettingsToPriceLayerLocked(); err != nil {
		return err
	}
	_, _ = services.vaultDB.DeleteOrphanInvestments()
	services.startAutoLockLocked()
	return nil
}

func (services *AppServices) clearBiometricLocked() {
	platform, payload, enabled, err := services.vault.BiometricEnrollment()
	if err == nil && enabled {
		_ = biometric.Default().Delete(biometric.Credential{
			Platform: platform,
			Payload:  payload,
		})
	}
	_ = services.vault.ClearBiometricUnlock()
}

func mapBiometricError(err error) error {
	switch {
	case errors.Is(err, biometric.ErrCancelled):
		return apperr.Cancelled()
	case errors.Is(err, biometric.ErrUnavailable):
		return apperr.New(apperr.CodeBiometricUnavailable, "Biometric unlock is not available on this device")
	case errors.Is(err, biometric.ErrStaleEnrollment), errors.Is(err, biometric.ErrNotEnrolled):
		return apperr.New(apperr.CodeBiometricStale, "Biometric unlock needs to be set up again")
	case errors.Is(err, biometric.ErrFailed):
		// Keep the underlying detail for UI when it is a short keychain/status hint.
		message := err.Error()
		if message != "" && message != biometric.ErrFailed.Error() {
			return apperr.New(apperr.CodeBiometricFailed, message)
		}
		return apperr.New(apperr.CodeBiometricFailed, "Biometric authentication failed")
	default:
		return mapError(err)
	}
}

func zeroBytes(values []byte) {
	for index := range values {
		values[index] = 0
	}
}
