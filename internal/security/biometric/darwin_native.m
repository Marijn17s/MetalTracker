#include "darwin_native.h"

#include <Foundation/Foundation.h>
#include <LocalAuthentication/LocalAuthentication.h>
#include <Security/Security.h>

static NSString *const mtKeychainService = @"com.marijn17s.metaltracker.biometric";
static NSString *const mtKeychainAccount = @"vault-unlock-key";

// The data protection keychain only accepts items from binaries that carry a
// real signing identity. Ad-hoc signed development builds have no Team ID, so
// biometric unlock is reported as unavailable there instead of degrading to a
// weaker storage mechanism.
static BOOL mtHasSigningIdentity(void) {
	SecCodeRef selfCode = NULL;
	if (SecCodeCopySelf(kSecCSDefaultFlags, &selfCode) != errSecSuccess) {
		return NO;
	}

	CFDictionaryRef signingInformation = NULL;
	OSStatus status = SecCodeCopySigningInformation((SecStaticCodeRef)selfCode, kSecCSSigningInformation, &signingInformation);
	CFRelease(selfCode);
	if (status != errSecSuccess || signingInformation == NULL) {
		return NO;
	}

	CFTypeRef teamIdentifier = CFDictionaryGetValue(signingInformation, kSecCodeInfoTeamIdentifier);
	BOOL hasTeamIdentifier = teamIdentifier != NULL && CFGetTypeID(teamIdentifier) == CFStringGetTypeID();
	CFRelease(signingInformation);
	return hasTeamIdentifier;
}

static NSMutableDictionary *mtBaseQuery(void) {
	NSMutableDictionary *query = [NSMutableDictionary dictionary];
	query[(__bridge id)kSecClass] = (__bridge id)kSecClassGenericPassword;
	query[(__bridge id)kSecAttrService] = mtKeychainService;
	query[(__bridge id)kSecAttrAccount] = mtKeychainAccount;
	query[(__bridge id)kSecUseDataProtectionKeychain] = @YES;
	return query;
}

int mtBiometricAvailable(void) {
	if (!mtHasSigningIdentity()) {
		return 0;
	}

	LAContext *context = [[LAContext alloc] init];
	NSError *error = nil;
	BOOL canEvaluate = [context canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&error];
	return canEvaluate ? 1 : 0;
}

int mtBiometricStore(const uint8_t *key, size_t keyLength) {
	if (key == NULL || keyLength == 0) {
		return errSecParam;
	}
	if (!mtHasSigningIdentity()) {
		return errSecMissingEntitlement;
	}

	@autoreleasepool {
		CFErrorRef accessControlError = NULL;
		SecAccessControlRef accessControl = SecAccessControlCreateWithFlags(
			kCFAllocatorDefault,
			kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
			kSecAccessControlBiometryCurrentSet,
			&accessControlError);
		if (accessControl == NULL) {
			if (accessControlError != NULL) {
				CFRelease(accessControlError);
			}
			return errSecNotAvailable;
		}

		SecItemDelete((__bridge CFDictionaryRef)mtBaseQuery());

		NSMutableDictionary *query = mtBaseQuery();
		query[(__bridge id)kSecValueData] = [NSData dataWithBytes:key length:keyLength];
		query[(__bridge id)kSecAttrAccessControl] = (__bridge id)accessControl;
		query[(__bridge id)kSecAttrSynchronizable] = @NO;

		OSStatus status = SecItemAdd((__bridge CFDictionaryRef)query, NULL);
		CFRelease(accessControl);
		return (int)status;
	}
}

int mtBiometricLoad(const char *prompt, uint8_t *out, size_t outCapacity, size_t *outLength) {
	if (out == NULL || outLength == NULL) {
		return errSecParam;
	}
	if (!mtHasSigningIdentity()) {
		return errSecMissingEntitlement;
	}

	@autoreleasepool {
		LAContext *context = [[LAContext alloc] init];
		if (prompt != NULL && prompt[0] != '\0') {
			context.localizedReason = [NSString stringWithUTF8String:prompt];
		}

		NSMutableDictionary *query = mtBaseQuery();
		query[(__bridge id)kSecReturnData] = @YES;
		query[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
		query[(__bridge id)kSecUseAuthenticationContext] = context;

		CFTypeRef result = NULL;
		OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &result);
		if (status != errSecSuccess) {
			return (int)status;
		}

		NSData *data = (__bridge_transfer NSData *)result;
		if (data.length == 0 || data.length > outCapacity) {
			return errSecParam;
		}
		memcpy(out, data.bytes, data.length);
		*outLength = data.length;
		return errSecSuccess;
	}
}

int mtBiometricDelete(void) {
	@autoreleasepool {
		OSStatus status = SecItemDelete((__bridge CFDictionaryRef)mtBaseQuery());
		if (status == errSecItemNotFound) {
			return errSecSuccess;
		}
		return (int)status;
	}
}
