//go:build darwin

package service

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Foundation
#include <stdlib.h>
#import <Foundation/Foundation.h>

static char *mtCopyFormat(NSDateFormatterStyle dateStyle, NSDateFormatterStyle timeStyle) {
	@autoreleasepool {
		NSDateFormatter *formatter = [[NSDateFormatter alloc] init];
		formatter.locale = [NSLocale currentLocale];
		formatter.dateStyle = dateStyle;
		formatter.timeStyle = timeStyle;
		const char *utf8 = [formatter.dateFormat UTF8String];
		if (utf8 == NULL || utf8[0] == '\0') {
			return NULL;
		}
		return strdup(utf8);
	}
}

static char *mtShortDateFormat(void) {
	return mtCopyFormat(NSDateFormatterShortStyle, NSDateFormatterNoStyle);
}

static char *mtMediumTimeFormat(void) {
	return mtCopyFormat(NSDateFormatterNoStyle, NSDateFormatterMediumStyle);
}
*/
import "C"
import "unsafe"

// DateFormatPattern returns the user's configured macOS short-date pattern.
func DateFormatPattern() string {
	return normalizeDarwinPattern(C.mtShortDateFormat(), normalizeDateFormatPattern)
}

// TimeFormatPattern returns the user's configured macOS medium-time pattern.
func TimeFormatPattern() string {
	return normalizeDarwinPattern(C.mtMediumTimeFormat(), normalizeTimeFormatPattern)
}

func normalizeDarwinPattern(raw *C.char, normalize func(string) string) string {
	if raw == nil {
		return ""
	}
	defer C.free(unsafe.Pointer(raw))
	return normalize(C.GoString(raw))
}