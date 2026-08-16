package biometric

import "errors"

const (
	PlatformTouchID      = "touchid"
	PlatformWindowsHello = "windows_hello"

	KeySize = 32
)

var (
	ErrUnavailable     = errors.New("biometric unlock is not available")
	ErrCancelled       = errors.New("biometric authentication cancelled")
	ErrNotEnrolled     = errors.New("biometric unlock is not enrolled")
	ErrStaleEnrollment = errors.New("biometric enrollment is no longer valid")
	ErrFailed          = errors.New("biometric authentication failed")
)

// Status describes whether biometric unlock can be used on this device.
type Status struct {
	Available     bool   `json:"available"`
	Enabled       bool   `json:"enabled"`
	Platform      string `json:"platform"`
	PlatformLabel string `json:"platformLabel"`
	CanEnroll     bool   `json:"canEnroll"`
}

// Credential holds non-secret enrollment metadata persisted in vault.meta.json.
type Credential struct {
	Platform string
	// Payload is platform-specific (empty for macOS Keychain; protected-key metadata for Windows).
	Payload []byte
}

// Provider is the OS biometric unlock adapter.
type Provider interface {
	Available() bool
	Platform() string
	PlatformLabel() string
	// Enroll creates a biometric-bound unlock key and returns it with credential metadata.
	Enroll(prompt string) (unlockKey []byte, credential Credential, err error)
	// Unlock retrieves or derives the unlock key after biometric authentication.
	Unlock(prompt string, credential Credential) (unlockKey []byte, err error)
	// Delete removes platform-side biometric material when possible.
	Delete(credential Credential) error
}

// Default returns the platform biometric provider.
func Default() Provider {
	return platformProvider()
}
