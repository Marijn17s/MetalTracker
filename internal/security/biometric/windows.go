//go:build windows

package biometric

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	windowsCredentialVersion = 1

	nCryptAllowDecryptFlag          = 0x00000001
	nCryptPadPKCS1Flag              = 0x00000002
	nCryptSilentFlag                = 0x00000040
	nCryptAuthenticationMandatory  = 0x00000001
	windowsHelloKeyLength           = 2048
	windowsHelloEncryptedKeyLength  = windowsHelloKeyLength / 8
	windowsHelloKeyNameRandomLength = 16
)

const (
	statusErrorCancelled           = 0x800704C7
	statusNTEBadKeyset             = 0x80090016
	statusNTEInvalidHandle         = 0x80090026
	statusNTENoKey                 = 0x8009000D
	statusNTENotSupported          = 0x80090029
	statusNTEDeviceNotReady        = 0x80090030
	statusNTEUserCancelled         = 0x80090036
	statusBiometricProtectionError = 0x80098046
)

type windowsCredentialPayload struct {
	Version      int    `json:"version"`
	KeyName      string `json:"keyName"`
	EncryptedKey []byte `json:"encryptedKey"`
}

type windowsProvider struct{}

func platformProvider() Provider {
	return windowsProvider{}
}

func (windowsProvider) Available() bool {
	if !windowsHelloUserVerificationAvailable() {
		return false
	}

	providerHandle, status := openWindowsHelloProvider()
	if status != 0 {
		return false
	}
	freeNCryptObject(providerHandle)
	return true
}

func (windowsProvider) Platform() string {
	return PlatformWindowsHello
}

func (windowsProvider) PlatformLabel() string {
	return "Windows Hello"
}

func (provider windowsProvider) Enroll(prompt string) ([]byte, Credential, error) {
	if !provider.Available() {
		return nil, Credential{}, ErrUnavailable
	}

	unlockKey := make([]byte, KeySize)
	if _, err := io.ReadFull(rand.Reader, unlockKey); err != nil {
		return nil, Credential{}, err
	}

	keyName, err := newWindowsHelloKeyName()
	if err != nil {
		clearSensitiveBytes(unlockKey)
		return nil, Credential{}, err
	}

	encryptedKey, err := createWindowsHelloKey(keyName, prompt, unlockKey)
	if err != nil {
		clearSensitiveBytes(unlockKey)
		return nil, Credential{}, err
	}

	payload := windowsCredentialPayload{
		Version:      windowsCredentialVersion,
		KeyName:      keyName,
		EncryptedKey: encryptedKey,
	}
	credentialPayload, err := json.Marshal(payload)
	if err != nil {
		clearSensitiveBytes(unlockKey)
		_ = deleteWindowsHelloKey(keyName)
		return nil, Credential{}, err
	}

	return unlockKey, Credential{
		Platform: PlatformWindowsHello,
		Payload:  credentialPayload,
	}, nil
}

func (windowsProvider) Unlock(prompt string, credential Credential) ([]byte, error) {
	payload, err := parseWindowsCredential(credential)
	if err != nil {
		return nil, err
	}
	return decryptWithWindowsHello(prompt, payload)
}

func (windowsProvider) Delete(credential Credential) error {
	payload, err := parseWindowsCredential(credential)
	if err != nil {
		// Legacy PRF enrollments have no CNG key to remove.
		return nil
	}
	return deleteWindowsHelloKey(payload.KeyName)
}

var (
	webAuthnDLL       = windows.NewLazySystemDLL("webauthn.dll")
	procedureIsUVPAA  = webAuthnDLL.NewProc("WebAuthNIsUserVerifyingPlatformAuthenticatorAvailable")
	nCryptDLL         = windows.NewLazySystemDLL("ncrypt.dll")
	procedureOpenKSP  = nCryptDLL.NewProc("NCryptOpenStorageProvider")
	procedureCreate   = nCryptDLL.NewProc("NCryptCreatePersistedKey")
	procedureOpenKey  = nCryptDLL.NewProc("NCryptOpenKey")
	procedureSetValue = nCryptDLL.NewProc("NCryptSetProperty")
	procedureFinalize = nCryptDLL.NewProc("NCryptFinalizeKey")
	procedureEncrypt  = nCryptDLL.NewProc("NCryptEncrypt")
	procedureDecrypt  = nCryptDLL.NewProc("NCryptDecrypt")
	procedureDelete   = nCryptDLL.NewProc("NCryptDeleteKey")
	procedureFree     = nCryptDLL.NewProc("NCryptFreeObject")
)

func windowsHelloUserVerificationAvailable() bool {
	if err := webAuthnDLL.Load(); err != nil {
		return false
	}

	var available int32
	status, _, _ := procedureIsUVPAA.Call(uintptr(unsafe.Pointer(&available)))
	return status == 0 && available != 0
}

func openWindowsHelloProvider() (uintptr, uintptr) {
	if err := nCryptDLL.Load(); err != nil {
		return 0, statusNTENotSupported
	}

	providerName, err := windows.UTF16PtrFromString("Microsoft Passport Key Storage Provider")
	if err != nil {
		return 0, statusNTENotSupported
	}

	var providerHandle uintptr
	status, _, _ := procedureOpenKSP.Call(
		uintptr(unsafe.Pointer(&providerHandle)),
		uintptr(unsafe.Pointer(providerName)),
		0,
	)
	return providerHandle, status
}

func newWindowsHelloKeyName() (string, error) {
	randomValue := make([]byte, windowsHelloKeyNameRandomLength)
	if _, err := io.ReadFull(rand.Reader, randomValue); err != nil {
		return "", err
	}

	processToken, err := windows.OpenCurrentProcessToken()
	if err != nil {
		return "", err
	}
	defer processToken.Close()

	processUser, err := processToken.GetTokenUser()
	if err != nil {
		return "", err
	}
	userSID := processUser.User.Sid.String()
	if userSID == "" {
		return "", ErrUnavailable
	}

	return userSID + "//MetalTracker//Biometric-" + hex.EncodeToString(randomValue), nil
}

func createWindowsHelloKey(keyName, prompt string, unlockKey []byte) ([]byte, error) {
	providerHandle, status := openWindowsHelloProvider()
	if status != 0 {
		return nil, mapNCryptError(status, ErrUnavailable)
	}
	defer freeNCryptObject(providerHandle)

	algorithm, err := windows.UTF16PtrFromString("RSA")
	if err != nil {
		return nil, err
	}
	encodedKeyName, err := windows.UTF16PtrFromString(keyName)
	if err != nil {
		return nil, err
	}

	var keyHandle uintptr
	status, _, _ = procedureCreate.Call(
		providerHandle,
		uintptr(unsafe.Pointer(&keyHandle)),
		uintptr(unsafe.Pointer(algorithm)),
		uintptr(unsafe.Pointer(encodedKeyName)),
		0,
		0,
	)
	if status != 0 {
		return nil, mapNCryptError(status, ErrUnavailable)
	}

	deleteKey := true
	defer func() {
		if deleteKey {
			deleteNCryptKey(keyHandle)
			return
		}
		freeNCryptObject(keyHandle)
	}()

	keyLength := uint32(windowsHelloKeyLength)
	if status = setNCryptProperty(keyHandle, "Length", unsafe.Pointer(&keyLength), unsafe.Sizeof(keyLength)); status != 0 {
		return nil, mapNCryptError(status, ErrFailed)
	}

	keyUsage := uint32(nCryptAllowDecryptFlag)
	if status = setNCryptProperty(keyHandle, "Key Usage", unsafe.Pointer(&keyUsage), unsafe.Sizeof(keyUsage)); status != 0 {
		return nil, mapNCryptError(status, ErrFailed)
	}

	authenticationRequired := uint32(nCryptAuthenticationMandatory)
	status = setNCryptProperty(keyHandle, "NgcCacheType", unsafe.Pointer(&authenticationRequired), unsafe.Sizeof(authenticationRequired))
	if status != 0 {
		status = setNCryptProperty(keyHandle, "NgcCacheTypeProperty", unsafe.Pointer(&authenticationRequired), unsafe.Sizeof(authenticationRequired))
	}
	if status != 0 {
		return nil, mapNCryptError(status, ErrUnavailable)
	}

	setWindowsHelloPrompt(keyHandle, prompt)
	status, _, _ = procedureFinalize.Call(keyHandle, 0)
	if status != 0 {
		return nil, mapNCryptError(status, ErrUnavailable)
	}

	encryptedKey := make([]byte, windowsHelloEncryptedKeyLength)
	var encryptedLength uint32
	status, _, _ = procedureEncrypt.Call(
		keyHandle,
		uintptr(unsafe.Pointer(&unlockKey[0])),
		uintptr(len(unlockKey)),
		0,
		uintptr(unsafe.Pointer(&encryptedKey[0])),
		uintptr(len(encryptedKey)),
		uintptr(unsafe.Pointer(&encryptedLength)),
		nCryptPadPKCS1Flag,
	)
	if status != 0 {
		return nil, mapNCryptError(status, ErrFailed)
	}
	if encryptedLength == 0 || encryptedLength > uint32(len(encryptedKey)) {
		return nil, ErrFailed
	}

	deleteKey = false
	return encryptedKey[:encryptedLength], nil
}

func decryptWithWindowsHello(prompt string, payload windowsCredentialPayload) ([]byte, error) {
	providerHandle, status := openWindowsHelloProvider()
	if status != 0 {
		return nil, mapNCryptError(status, ErrUnavailable)
	}
	defer freeNCryptObject(providerHandle)

	encodedKeyName, err := windows.UTF16PtrFromString(payload.KeyName)
	if err != nil {
		return nil, ErrStaleEnrollment
	}

	var keyHandle uintptr
	status, _, _ = procedureOpenKey.Call(
		providerHandle,
		uintptr(unsafe.Pointer(&keyHandle)),
		uintptr(unsafe.Pointer(encodedKeyName)),
		0,
		0,
	)
	if status != 0 {
		return nil, mapNCryptError(status, ErrStaleEnrollment)
	}
	defer freeNCryptObject(keyHandle)

	setWindowsHelloPrompt(keyHandle, prompt)
	authenticationRequired := uint32(nCryptAuthenticationMandatory)
	status = setNCryptProperty(keyHandle, "PinCacheIsGestureRequired", unsafe.Pointer(&authenticationRequired), unsafe.Sizeof(authenticationRequired))
	if status != 0 {
		return nil, mapNCryptError(status, ErrUnavailable)
	}

	decryptedKey := make([]byte, windowsHelloEncryptedKeyLength)
	var decryptedLength uint32
	status, _, _ = procedureDecrypt.Call(
		keyHandle,
		uintptr(unsafe.Pointer(&payload.EncryptedKey[0])),
		uintptr(len(payload.EncryptedKey)),
		0,
		uintptr(unsafe.Pointer(&decryptedKey[0])),
		uintptr(len(decryptedKey)),
		uintptr(unsafe.Pointer(&decryptedLength)),
		nCryptPadPKCS1Flag,
	)
	if status != 0 {
		clearSensitiveBytes(decryptedKey)
		return nil, mapNCryptError(status, ErrFailed)
	}
	if decryptedLength != KeySize {
		clearSensitiveBytes(decryptedKey)
		return nil, ErrStaleEnrollment
	}
	return decryptedKey[:decryptedLength], nil
}

func deleteWindowsHelloKey(keyName string) error {
	providerHandle, status := openWindowsHelloProvider()
	if status != 0 {
		return mapNCryptError(status, ErrUnavailable)
	}
	defer freeNCryptObject(providerHandle)

	encodedKeyName, err := windows.UTF16PtrFromString(keyName)
	if err != nil {
		return ErrStaleEnrollment
	}

	var keyHandle uintptr
	status, _, _ = procedureOpenKey.Call(
		providerHandle,
		uintptr(unsafe.Pointer(&keyHandle)),
		uintptr(unsafe.Pointer(encodedKeyName)),
		0,
		nCryptSilentFlag,
	)
	if status == statusNTENoKey || status == statusNTEBadKeyset {
		return nil
	}
	if status != 0 {
		return mapNCryptError(status, ErrFailed)
	}

	status, _, _ = procedureDelete.Call(keyHandle, 0)
	if status != 0 {
		freeNCryptObject(keyHandle)
		return mapNCryptError(status, ErrFailed)
	}
	return nil
}

func parseWindowsCredential(credential Credential) (windowsCredentialPayload, error) {
	if credential.Platform != PlatformWindowsHello || len(credential.Payload) == 0 {
		return windowsCredentialPayload{}, ErrStaleEnrollment
	}

	var payload windowsCredentialPayload
	if err := json.Unmarshal(credential.Payload, &payload); err != nil {
		return windowsCredentialPayload{}, ErrStaleEnrollment
	}
	if payload.Version != windowsCredentialVersion ||
		payload.KeyName == "" ||
		len(payload.EncryptedKey) != windowsHelloEncryptedKeyLength {
		return windowsCredentialPayload{}, ErrStaleEnrollment
	}
	return payload, nil
}

func setWindowsHelloPrompt(keyHandle uintptr, prompt string) {
	windowHandle := uintptr(windows.GetForegroundWindow())
	if windowHandle != 0 {
		_ = setNCryptProperty(keyHandle, "HWND Handle", unsafe.Pointer(&windowHandle), unsafe.Sizeof(windowHandle))
	}

	encodedPrompt, err := windows.UTF16FromString(prompt)
	if err == nil {
		_ = setNCryptProperty(
			keyHandle,
			"Use Context",
			unsafe.Pointer(&encodedPrompt[0]),
			uintptr(len(encodedPrompt)*2),
		)
	}
}

func setNCryptProperty(handle uintptr, propertyName string, value unsafe.Pointer, valueLength uintptr) uintptr {
	encodedPropertyName, err := windows.UTF16PtrFromString(propertyName)
	if err != nil {
		return statusNTENotSupported
	}

	status, _, _ := procedureSetValue.Call(
		handle,
		uintptr(unsafe.Pointer(encodedPropertyName)),
		uintptr(value),
		valueLength,
		0,
	)
	return status
}

func deleteNCryptKey(keyHandle uintptr) {
	if keyHandle == 0 {
		return
	}
	status, _, _ := procedureDelete.Call(keyHandle, 0)
	if status != 0 {
		freeNCryptObject(keyHandle)
	}
}

func freeNCryptObject(handle uintptr) {
	if handle != 0 {
		procedureFree.Call(handle)
	}
}

func mapNCryptError(status uintptr, fallback error) error {
	switch uint32(status) {
	case statusErrorCancelled, statusNTEUserCancelled:
		return ErrCancelled
	case statusNTENoKey, statusNTEBadKeyset, statusNTEInvalidHandle, statusBiometricProtectionError:
		if fallback == ErrStaleEnrollment {
			return ErrStaleEnrollment
		}
	case statusNTENotSupported, statusNTEDeviceNotReady:
		return ErrUnavailable
	}
	return fmt.Errorf("%w: Windows Hello status 0x%08X", fallback, uint32(status))
}

func clearSensitiveBytes(values []byte) {
	for index := range values {
		values[index] = 0
	}
}