//go:build darwin && cgo

package biometric

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework LocalAuthentication -framework Security -framework Foundation
#include "darwin_native.h"
#include <stdlib.h>
*/
import "C"

import (
	"bytes"
	"crypto/rand"
	"fmt"
	"io"
	"unsafe"
)

// Keychain status codes that need distinct handling on the Go side.
const (
	statusSuccess             = 0
	statusUserCanceled        = -128
	statusItemNotFound        = -25300
	statusNotAvailable        = -25291
	statusAuthFailed          = -25293
	statusInteractionNotAllow = -25308
	statusMissingEntitlement  = -34018
	statusDuplicateItem       = -25299
)

type darwinProvider struct{}

func platformProvider() Provider {
	return darwinProvider{}
}

func (provider darwinProvider) Available() bool {
	return C.mtBiometricAvailable() == 1
}

func (provider darwinProvider) Platform() string {
	return PlatformTouchID
}

func (provider darwinProvider) PlatformLabel() string {
	return "Touch ID"
}

func (provider darwinProvider) Enroll(prompt string) ([]byte, Credential, error) {
	if !provider.Available() {
		return nil, Credential{}, ErrUnavailable
	}

	unlockKey := make([]byte, KeySize)
	if _, err := io.ReadFull(rand.Reader, unlockKey); err != nil {
		return nil, Credential{}, err
	}

	if status := int(C.mtBiometricStore((*C.uint8_t)(unsafe.Pointer(&unlockKey[0])), C.size_t(len(unlockKey)))); status != statusSuccess {
		return nil, Credential{}, mapKeychainStatus(status)
	}

	// Reading the key back proves the biometric access control works and gives
	// the user the confirmation prompt that completes enrollment.
	storedKey, err := loadUnlockKey(prompt)
	if err != nil {
		_ = provider.Delete(Credential{Platform: PlatformTouchID})
		return nil, Credential{}, err
	}
	if !bytes.Equal(storedKey, unlockKey) {
		_ = provider.Delete(Credential{Platform: PlatformTouchID})
		return nil, Credential{}, ErrFailed
	}

	return unlockKey, Credential{Platform: PlatformTouchID}, nil
}

func (provider darwinProvider) Unlock(prompt string, credential Credential) ([]byte, error) {
	_ = credential
	if !provider.Available() {
		return nil, ErrUnavailable
	}
	return loadUnlockKey(prompt)
}

func (provider darwinProvider) Delete(credential Credential) error {
	_ = credential
	if status := int(C.mtBiometricDelete()); status != statusSuccess {
		return mapKeychainStatus(status)
	}
	return nil
}

func loadUnlockKey(prompt string) ([]byte, error) {
	cPrompt := C.CString(prompt)
	defer C.free(unsafe.Pointer(cPrompt))

	buffer := make([]byte, KeySize)
	var length C.size_t

	// The keychain prompt blocks until the user responds, so keep it off the
	// caller's goroutine stack expectations by isolating the cgo call.
	resultChannel := make(chan error, 1)
	go func() {
		status := int(C.mtBiometricLoad(cPrompt, (*C.uint8_t)(unsafe.Pointer(&buffer[0])), C.size_t(len(buffer)), &length))
		resultChannel <- mapKeychainStatus(status)
	}()
	if err := <-resultChannel; err != nil {
		return nil, err
	}
	if int(length) != KeySize {
		return nil, ErrStaleEnrollment
	}
	return buffer, nil
}

func mapKeychainStatus(status int) error {
	switch status {
	case statusSuccess:
		return nil
	case statusUserCanceled:
		return ErrCancelled
	case statusItemNotFound:
		return ErrStaleEnrollment
	case statusAuthFailed:
		return ErrFailed
	case statusNotAvailable, statusInteractionNotAllow, statusMissingEntitlement:
		return ErrUnavailable
	case statusDuplicateItem:
		return fmt.Errorf("%w: keychain item already exists", ErrFailed)
	default:
		return fmt.Errorf("%w: keychain status %d", ErrFailed, status)
	}
}
