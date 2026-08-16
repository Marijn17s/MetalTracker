//go:build darwin && cgo

#include "darwin_native.h"

#include <Foundation/Foundation.h>
#include <LocalAuthentication/LocalAuthentication.h>
#include <Security/Security.h>

static NSString *const mtKeychainService = @"com.marijn17s.metaltracker.biometric";
static NSString *const mtKeychainAccount = @"vault-unlock-key";

// The data protection keychain only accepts biometry-bound items from binaries
// that carry keychain-access-groups. That entitlement is restricted: without a
// matching embedded.provisionprofile, macOS kills the process at launch.
static BOOL mtHasKeychainAccessGroup(void) {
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

	BOOL hasGroup = NO;
	CFDictionaryRef entitlements = CFDictionaryGetValue(signingInformation, kSecCodeInfoEntitlementsDict);
	if (entitlements != NULL && CFGetTypeID(entitlements) == CFDictionaryGetTypeID()) {
		CFArrayRef groups = CFDictionaryGetValue(entitlements, CFSTR("keychain-access-groups"));
		hasGroup = groups != NULL && CFGetTypeID(groups) == CFArrayGetTypeID() && CFArrayGetCount(groups) > 0;
	}
	CFRelease(signingInformation);
	return hasGroup;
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
	if (!mtHasKeychainAccessGroup()) {
		return 0;
	}

	@autoreleasepool {
		LAContext *context = [[LAContext alloc] init];
		NSError *error = nil;
		BOOL canEvaluate = [context canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&error];
		return canEvaluate ? 1 : 0;
	}
}

int mtBiometricStore(const uint8_t *key, size_t keyLength) {
	if (key == NULL || keyLength == 0) {
		return errSecParam;
	}
	if (!mtHasKeychainAccessGroup()) {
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

		NSData *keyData = [NSData dataWithBytes:key length:keyLength];
		SecItemDelete((__bridge CFDictionaryRef)mtBaseQuery());

		NSMutableDictionary *query = mtBaseQuery();
		query[(__bridge id)kSecValueData] = keyData;
		query[(__bridge id)kSecAttrAccessControl] = (__bridge id)accessControl;
		query[(__bridge id)kSecAttrSynchronizable] = @NO;

		OSStatus status = SecItemAdd((__bridge CFDictionaryRef)query, NULL);
		if (status == errSecDuplicateItem) {
			status = SecItemUpdate(
				(__bridge CFDictionaryRef)mtBaseQuery(),
				(__bridge CFDictionaryRef)@{
					(__bridge id)kSecValueData: keyData,
					(__bridge id)kSecAttrAccessControl: (__bridge id)accessControl,
				});
		}
		CFRelease(accessControl);
		return (int)status;
	}
}

int mtBiometricLoad(const char *prompt, uint8_t *out, size_t outCapacity, size_t *outLength) {
	if (out == NULL || outLength == NULL) {
		return errSecParam;
	}
	if (!mtHasKeychainAccessGroup()) {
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
