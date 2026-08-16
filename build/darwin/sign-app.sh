#!/usr/bin/env bash
set -euo pipefail

script_directory="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
application_path="${1:-build/bin/MetalTracker.app}"
entitlements_path="${script_directory}/entitlements.plist"
signing_identity="${MACOS_SIGNING_IDENTITY:-Developer ID Application: Marijn Slaats (2A6879P2X5)}"
provisioning_profile_path="${MACOS_PROVISIONING_PROFILE:-${script_directory}/MetalTracker_CI_provisioning_profile.provisionprofile}"

if [ ! -d "${application_path}" ]; then
	echo "app bundle not found: ${application_path}" >&2
	exit 1
fi
if [ ! -f "${entitlements_path}" ]; then
	echo "entitlements not found: ${entitlements_path}" >&2
	exit 1
fi
if [ ! -f "${provisioning_profile_path}" ]; then
	echo "provisioning profile not found: ${provisioning_profile_path}" >&2
	echo "Register App ID com.marijn17s.metaltracker with Keychain Sharing," >&2
	echo "download a Developer ID profile, and either copy it to" >&2
	echo "build/darwin/MetalTracker_CI_provisioning_profile.provisionprofile or set MACOS_PROVISIONING_PROFILE." >&2
	exit 1
fi

# LibreSSL uses /CN=.../OU=...; OpenSSL 3 (GitHub runners) uses CN=..., OU=...
profile_certificate_name="$(
	security cms -D -i "${provisioning_profile_path}" |
		plutil -extract DeveloperCertificates.0 raw -o - - |
		base64 -D |
		openssl x509 -inform DER -noout -subject -nameopt multiline |
		sed -n 's/^[[:space:]]*commonName[[:space:]]*=[[:space:]]*//p'
)"
if [ "${signing_identity}" != "${profile_certificate_name}" ]; then
	echo "signing identity does not match the embedded profile certificate" >&2
	echo "  identity: ${signing_identity}" >&2
	echo "  profile:  ${profile_certificate_name}" >&2
	echo "Use the local profile with the Apple Development identity, or the CI profile with Developer ID." >&2
	exit 1
fi

cp "${provisioning_profile_path}" "${application_path}/Contents/embedded.provisionprofile"

codesign \
	--force \
	--timestamp \
	--options runtime \
	--generate-entitlement-der \
	--entitlements "${entitlements_path}" \
	--sign "${signing_identity}" \
	"${application_path}"

codesign --verify --deep --strict --verbose=2 "${application_path}"