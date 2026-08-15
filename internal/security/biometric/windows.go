//go:build windows

package biometric

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	webAuthnAPIVersion8 = 8

	webAuthnAttestationNone                   = 1
	webAuthnAuthenticatorAttachmentPlatform   = 1
	webAuthnUserVerificationRequired          = 1
	webAuthnCOSEAlgorithmES256                = -7
	webAuthnCTAPHMACSecretLength              = 32
	webAuthnAuthenticatorHMACSecretValuesFlag = 0x00100000
	webAuthnCredentialTypePublicKey           = 1
)

type windowsCredentialPayload struct {
	CredentialID []byte `json:"credentialId"`
	Salt         []byte `json:"salt"`
}

type windowsProvider struct{}

func platformProvider() Provider {
	return windowsProvider{}
}

func (windowsProvider) Available() bool {
	return webAuthnAvailable()
}

func (windowsProvider) Platform() string {
	return PlatformWindowsHello
}

func (windowsProvider) PlatformLabel() string {
	return "Windows Hello"
}

func (windowsProvider) Enroll(prompt string) ([]byte, Credential, error) {
	if !webAuthnAvailable() {
		return nil, Credential{}, ErrUnavailable
	}
	salt := make([]byte, webAuthnCTAPHMACSecretLength)
	if _, err := io.ReadFull(rand.Reader, salt); err != nil {
		return nil, Credential{}, err
	}
	challenge := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, challenge); err != nil {
		return nil, Credential{}, err
	}
	userID := make([]byte, 16)
	if _, err := io.ReadFull(rand.Reader, userID); err != nil {
		return nil, Credential{}, err
	}

	credentialID, unlockKey, err := webAuthnMakeCredential(prompt, challenge, userID, salt)
	if err != nil {
		return nil, Credential{}, err
	}
	if len(unlockKey) != KeySize {
		return nil, Credential{}, ErrFailed
	}

	payload, err := json.Marshal(windowsCredentialPayload{
		CredentialID: credentialID,
		Salt:         salt,
	})
	if err != nil {
		return nil, Credential{}, err
	}
	return unlockKey, Credential{
		Platform: PlatformWindowsHello,
		Payload:  payload,
	}, nil
}

func (windowsProvider) Unlock(prompt string, credential Credential) ([]byte, error) {
	if credential.Platform != PlatformWindowsHello || len(credential.Payload) == 0 {
		return nil, ErrStaleEnrollment
	}
	var payload windowsCredentialPayload
	if err := json.Unmarshal(credential.Payload, &payload); err != nil {
		return nil, ErrStaleEnrollment
	}
	if len(payload.CredentialID) == 0 || len(payload.Salt) != webAuthnCTAPHMACSecretLength {
		return nil, ErrStaleEnrollment
	}
	challenge := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, challenge); err != nil {
		return nil, err
	}
	unlockKey, err := webAuthnGetAssertion(prompt, challenge, payload.CredentialID, payload.Salt)
	if err != nil {
		return nil, err
	}
	if len(unlockKey) != KeySize {
		return nil, ErrStaleEnrollment
	}
	return unlockKey, nil
}

func (windowsProvider) Delete(credential Credential) error {
	_ = credential
	// Platform credentials are not deleted via WebAuthn from unpackaged apps.
	return nil
}

var (
	webAuthnDLL              = windows.NewLazySystemDLL("webauthn.dll")
	procGetAPIVersion        = webAuthnDLL.NewProc("WebAuthNGetApiVersionNumber")
	procIsUVPAA              = webAuthnDLL.NewProc("WebAuthNIsUserVerifyingPlatformAuthenticatorAvailable")
	procMakeCredential       = webAuthnDLL.NewProc("WebAuthNAuthenticatorMakeCredential")
	procGetAssertion         = webAuthnDLL.NewProc("WebAuthNAuthenticatorGetAssertion")
	procFreeCredentialResult = webAuthnDLL.NewProc("WebAuthNFreeCredentialAttestation")
	procFreeAssertion        = webAuthnDLL.NewProc("WebAuthNFreeAssertion")
	procGetErrorName         = webAuthnDLL.NewProc("WebAuthNGetErrorName")
)

func webAuthnAvailable() bool {
	if err := webAuthnDLL.Load(); err != nil {
		return false
	}
	version, _, _ := procGetAPIVersion.Call()
	if version < webAuthnAPIVersion8 {
		return false
	}
	var available int32
	hr, _, _ := procIsUVPAA.Call(uintptr(unsafe.Pointer(&available)))
	if hr != 0 || available == 0 {
		return false
	}
	return true
}

type rawRPEntity struct {
	cbSize   uintptr
	pwszID   *uint16
	pwszName *uint16
	pwszIcon *uint16
}

type rawUserEntity struct {
	cbSize          uintptr
	cbId            uint32
	pbId            *byte
	pwszName        *uint16
	pwszIcon        *uint16
	pwszDisplayName *uint16
}

type rawCOSECredentialParameter struct {
	dwVersion          uint32
	pwszCredentialType *uint16
	lAlg               int32
}

type rawCOSECredentialParameters struct {
	cCredentialParameters uint32
	pCredentialParameters *rawCOSECredentialParameter
}

type rawClientData struct {
	dwVersion        uint32
	cbClientDataJSON uint32
	pbClientDataJSON *byte
	pwszHashAlgId    *uint16
}

type rawHMACSecretSalt struct {
	cbFirst  uint32
	pbFirst  *byte
	cbSecond uint32
	pbSecond *byte
}

type rawMakeCredentialOptions struct {
	dwVersion             uint32
	dwTimeoutMilliseconds uint32
	CredentialList        struct {
		cCredentials uint32
		pCredentials uintptr
	}
	Extensions struct {
		cExtensions uint32
		pExtensions uintptr
	}
	dwAuthenticatorAttachment                uint32
	bRequireResidentKey                      int32
	dwUserVerificationRequirement            uint32
	dwAttestationConveyancePreference        uint32
	dwFlags                                  uint32
	pCancellationId                          uintptr
	pExcludeCredentialList                   uintptr
	dwEnterpriseAttestation                  uint32
	dwLargeBlobSupport                       uint32
	bPreferResidentKey                       int32
	bBrowserInPrivateMode                    int32
	bEnablePrf                               int32
	pLinkedDevice                            uintptr
	cbJsonExt                                uint32
	pbJsonExt                                uintptr
	pPRFGlobalEval                           *rawHMACSecretSalt
	cCredentialHints                         uint32
	ppwszCredentialHints                     uintptr
	bThirdPartyPayment                       int32
	pwszRemoteWebOrigin                      uintptr
	cbPublicKeyCredentialCreationOptionsJSON uint32
	pbPublicKeyCredentialCreationOptionsJSON uintptr
	cbAuthenticatorId                        uint32
	pbAuthenticatorId                        uintptr
}

type rawCredentialAttestation struct {
	pwszFormatType          *uint16
	cbAuthenticatorData     uint32
	pbAuthenticatorData     *byte
	cbAttestation           uint32
	pbAttestation           *byte
	dwAttestationDecodeType uint32
	pvAttestationDecode     uintptr
	cbAttestationObject     uint32
	pbAttestationObject     *byte
	cbCredentialId          uint32
	pbCredentialId          *byte
	Extensions              struct {
		cExtensions uint32
		pExtensions uintptr
	}
	dwUsedTransport            uint32
	bEpAtt                     int32
	bLargeBlobSupported        int32
	bResidentKey               int32
	bPrfEnabled                int32
	cbUnsignedExtensionOutputs uint32
	pbUnsignedExtensionOutputs *byte
	pHmacSecret                *rawHMACSecretSalt
	bThirdPartyPayment         int32
}

type rawCredential struct {
	dwVersion          uint32
	cbId               uint32
	pbId               *byte
	pwszCredentialType *uint16
}

type rawCredentials struct {
	cCredentials uint32
	pCredentials *rawCredential
}

type rawHMACSecretSaltValues struct {
	pGlobalHmacSalt             *rawHMACSecretSalt
	cCredWithHmacSecretSaltList uint32
	pCredWithHmacSecretSaltList uintptr
}

type rawGetAssertionOptions struct {
	dwVersion             uint32
	dwTimeoutMilliseconds uint32
	CredentialList        rawCredentials
	Extensions            struct {
		cExtensions uint32
		pExtensions uintptr
	}
	dwAuthenticatorAttachment               uint32
	dwUserVerificationRequirement           uint32
	dwFlags                                 uint32
	pwszU2fAppId                            uintptr
	pbU2fAppId                              uintptr
	pCancellationId                         uintptr
	pAllowCredentialList                    uintptr
	dwCredLargeBlobOperation                uint32
	cbCredLargeBlob                         uint32
	pbCredLargeBlob                         uintptr
	pHmacSecretSaltValues                   *rawHMACSecretSaltValues
	bBrowserInPrivateMode                   int32
	pLinkedDevice                           uintptr
	bAutoFill                               int32
	cbJsonExt                               uint32
	pbJsonExt                               uintptr
	cCredentialHints                        uint32
	ppwszCredentialHints                    uintptr
	pwszRemoteWebOrigin                     uintptr
	cbPublicKeyCredentialRequestOptionsJSON uint32
	pbPublicKeyCredentialRequestOptionsJSON uintptr
	cbAuthenticatorId                       uint32
	pbAuthenticatorId                       uintptr
}

type rawAssertion struct {
	pwszCredentialTypeFromAssert *uint16
	cbAuthenticatorData          uint32
	pbAuthenticatorData          *byte
	cbSignature                  uint32
	pbSignature                  *byte
	Credential                   rawCredential
	cbUserId                     uint32
	pbUserId                     *byte
	Extensions                   struct {
		cExtensions uint32
		pExtensions uintptr
	}
	cbCredLargeBlob            uint32
	pbCredLargeBlob            *byte
	dwCredLargeBlobStatus      uint32
	pHmacSecret                *rawHMACSecretSalt
	dwUsedTransport            uint32
	cbUnsignedExtensionOutputs uint32
	pbUnsignedExtensionOutputs *byte
}

func webAuthnMakeCredential(prompt string, challenge, userID, salt []byte) ([]byte, []byte, error) {
	hwnd := windows.GetForegroundWindow()
	rpID, err := windows.UTF16PtrFromString("com.marijn17s.metaltracker")
	if err != nil {
		return nil, nil, err
	}
	rpName, err := windows.UTF16PtrFromString("MetalTracker")
	if err != nil {
		return nil, nil, err
	}
	userName, err := windows.UTF16PtrFromString("MetalTracker User")
	if err != nil {
		return nil, nil, err
	}
	displayName, err := windows.UTF16PtrFromString("MetalTracker User")
	if err != nil {
		return nil, nil, err
	}
	credType, err := windows.UTF16PtrFromString("public-key")
	if err != nil {
		return nil, nil, err
	}
	hashAlg, err := windows.UTF16PtrFromString("SHA-256")
	if err != nil {
		return nil, nil, err
	}

	clientJSON := []byte(fmt.Sprintf(
		`{"type":"webauthn.create","challenge":"%s","origin":"https://com.marijn17s.metaltracker","crossOrigin":false}`,
		base64URL(challenge),
	))

	rpEntity := rawRPEntity{
		cbSize:   unsafe.Sizeof(rawRPEntity{}),
		pwszID:   rpID,
		pwszName: rpName,
	}
	userEntity := rawUserEntity{
		cbSize:          unsafe.Sizeof(rawUserEntity{}),
		cbId:            uint32(len(userID)),
		pbId:            &userID[0],
		pwszName:        userName,
		pwszDisplayName: displayName,
	}
	param := rawCOSECredentialParameter{
		dwVersion:          1,
		pwszCredentialType: credType,
		lAlg:               webAuthnCOSEAlgorithmES256,
	}
	params := rawCOSECredentialParameters{
		cCredentialParameters: 1,
		pCredentialParameters: &param,
	}
	clientData := rawClientData{
		dwVersion:        1,
		cbClientDataJSON: uint32(len(clientJSON)),
		pbClientDataJSON: &clientJSON[0],
		pwszHashAlgId:    hashAlg,
	}
	prfSalt := rawHMACSecretSalt{
		cbFirst: uint32(len(salt)),
		pbFirst: &salt[0],
	}
	options := rawMakeCredentialOptions{
		dwVersion:                         8,
		dwTimeoutMilliseconds:             120000,
		dwAuthenticatorAttachment:         webAuthnAuthenticatorAttachmentPlatform,
		bRequireResidentKey:               0,
		dwUserVerificationRequirement:     webAuthnUserVerificationRequired,
		dwAttestationConveyancePreference: webAuthnAttestationNone,
		dwFlags:                           webAuthnAuthenticatorHMACSecretValuesFlag,
		bEnablePrf:                        1,
		pPRFGlobalEval:                    &prfSalt,
	}
	_ = prompt

	var attestation *rawCredentialAttestation
	hr, _, _ := procMakeCredential.Call(
		uintptr(hwnd),
		uintptr(unsafe.Pointer(&rpEntity)),
		uintptr(unsafe.Pointer(&userEntity)),
		uintptr(unsafe.Pointer(&params)),
		uintptr(unsafe.Pointer(&clientData)),
		uintptr(unsafe.Pointer(&options)),
		uintptr(unsafe.Pointer(&attestation)),
	)
	if hr != 0 {
		return nil, nil, mapWebAuthnHR(hr)
	}
	if attestation == nil {
		return nil, nil, ErrFailed
	}
	defer procFreeCredentialResult.Call(uintptr(unsafe.Pointer(attestation)))

	if attestation.cbCredentialId == 0 || attestation.pbCredentialId == nil {
		return nil, nil, ErrFailed
	}
	credentialID := unsafe.Slice(attestation.pbCredentialId, int(attestation.cbCredentialId))
	copiedID := make([]byte, len(credentialID))
	copy(copiedID, credentialID)

	if attestation.pHmacSecret == nil || attestation.pHmacSecret.cbFirst == 0 || attestation.pHmacSecret.pbFirst == nil {
		return nil, nil, ErrUnavailable
	}
	prf := unsafe.Slice(attestation.pHmacSecret.pbFirst, int(attestation.pHmacSecret.cbFirst))
	if len(prf) < KeySize {
		return nil, nil, ErrFailed
	}
	unlockKey := make([]byte, KeySize)
	copy(unlockKey, prf[:KeySize])
	return copiedID, unlockKey, nil
}

func webAuthnGetAssertion(prompt string, challenge, credentialID, salt []byte) ([]byte, error) {
	hwnd := windows.GetForegroundWindow()
	rpID, err := windows.UTF16PtrFromString("com.marijn17s.metaltracker")
	if err != nil {
		return nil, err
	}
	credType, err := windows.UTF16PtrFromString("public-key")
	if err != nil {
		return nil, err
	}
	hashAlg, err := windows.UTF16PtrFromString("SHA-256")
	if err != nil {
		return nil, err
	}
	clientJSON := []byte(fmt.Sprintf(
		`{"type":"webauthn.get","challenge":"%s","origin":"https://com.marijn17s.metaltracker","crossOrigin":false}`,
		base64URL(challenge),
	))
	clientData := rawClientData{
		dwVersion:        1,
		cbClientDataJSON: uint32(len(clientJSON)),
		pbClientDataJSON: &clientJSON[0],
		pwszHashAlgId:    hashAlg,
	}
	cred := rawCredential{
		dwVersion:          1,
		cbId:               uint32(len(credentialID)),
		pbId:               &credentialID[0],
		pwszCredentialType: credType,
	}
	creds := rawCredentials{
		cCredentials: 1,
		pCredentials: &cred,
	}
	prfSalt := rawHMACSecretSalt{
		cbFirst: uint32(len(salt)),
		pbFirst: &salt[0],
	}
	saltValues := rawHMACSecretSaltValues{
		pGlobalHmacSalt: &prfSalt,
	}
	options := rawGetAssertionOptions{
		dwVersion:                     8,
		dwTimeoutMilliseconds:         120000,
		CredentialList:                creds,
		dwAuthenticatorAttachment:     webAuthnAuthenticatorAttachmentPlatform,
		dwUserVerificationRequirement: webAuthnUserVerificationRequired,
		dwFlags:                       webAuthnAuthenticatorHMACSecretValuesFlag,
		pHmacSecretSaltValues:         &saltValues,
	}
	_ = prompt

	var assertion *rawAssertion
	hr, _, _ := procGetAssertion.Call(
		uintptr(hwnd),
		uintptr(unsafe.Pointer(rpID)),
		uintptr(unsafe.Pointer(&clientData)),
		uintptr(unsafe.Pointer(&options)),
		uintptr(unsafe.Pointer(&assertion)),
	)
	if hr != 0 {
		return nil, mapWebAuthnHR(hr)
	}
	if assertion == nil {
		return nil, ErrFailed
	}
	defer procFreeAssertion.Call(uintptr(unsafe.Pointer(assertion)))

	if assertion.pHmacSecret == nil || assertion.pHmacSecret.cbFirst == 0 || assertion.pHmacSecret.pbFirst == nil {
		return nil, ErrStaleEnrollment
	}
	prf := unsafe.Slice(assertion.pHmacSecret.pbFirst, int(assertion.pHmacSecret.cbFirst))
	if len(prf) < KeySize {
		return nil, ErrFailed
	}
	unlockKey := make([]byte, KeySize)
	copy(unlockKey, prf[:KeySize])
	return unlockKey, nil
}

func mapWebAuthnHR(hr uintptr) error {
	code := uint32(hr)
	switch code {
	case 0x800704C7: // ERROR_CANCELLED
		return ErrCancelled
	case 0x80070490: // ERROR_NOT_FOUND
		return ErrStaleEnrollment
	case 0x80090036: // NTE_USER_CANCELLED
		return ErrCancelled
	case 0x80090027: // NTE_BAD_KEYSET / not available
		return ErrUnavailable
	}
	namePtr, _, _ := procGetErrorName.Call(hr)
	if namePtr != 0 {
		name := windows.UTF16PtrToString((*uint16)(unsafe.Pointer(namePtr)))
		switch name {
		case "NotAllowedError":
			return ErrCancelled
		case "InvalidStateError", "UnknownError":
			return ErrFailed
		case "NotSupportedError":
			return ErrUnavailable
		}
	}
	return ErrFailed
}

func base64URL(data []byte) string {
	return base64.RawURLEncoding.EncodeToString(data)
}
