//go:build !windows && !(darwin && cgo)

package biometric

type unavailableProvider struct{}

func platformProvider() Provider {
	return unavailableProvider{}
}

func (unavailableProvider) Available() bool {
	return false
}

func (unavailableProvider) Platform() string {
	return ""
}

func (unavailableProvider) PlatformLabel() string {
	return ""
}

func (unavailableProvider) Enroll(prompt string) ([]byte, Credential, error) {
	_ = prompt
	return nil, Credential{}, ErrUnavailable
}

func (unavailableProvider) Unlock(prompt string, credential Credential) ([]byte, error) {
	_ = prompt
	_ = credential
	return nil, ErrUnavailable
}

func (unavailableProvider) Delete(credential Credential) error {
	_ = credential
	return nil
}
