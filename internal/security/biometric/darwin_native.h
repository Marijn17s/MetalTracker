#ifndef METALTRACKER_BIOMETRIC_DARWIN_NATIVE_H
#define METALTRACKER_BIOMETRIC_DARWIN_NATIVE_H

#include <stddef.h>
#include <stdint.h>

// Returns 1 when Touch ID is usable: biometrics are enrolled and the running
// binary is signed with a Team ID, which is required for the data protection
// keychain to accept biometry-protected items.
int mtBiometricAvailable(void);

// Stores the unlock key in the data protection keychain behind a biometry
// access control. Replaces any previously stored key.
int mtBiometricStore(const uint8_t *key, size_t keyLength);

// Reads the unlock key back, prompting for Touch ID.
int mtBiometricLoad(const char *prompt, uint8_t *out, size_t outCapacity, size_t *outLength);

int mtBiometricDelete(void);

#endif
