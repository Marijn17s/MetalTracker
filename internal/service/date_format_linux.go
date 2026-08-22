//go:build linux

package service

/*
#define _GNU_SOURCE
#include <langinfo.h>
#include <locale.h>
#include <stdlib.h>
#include <string.h>

static char *mtLanginfoCopy(nl_item item) {
	locale_t loc = newlocale(LC_TIME_MASK, "", (locale_t)0);
	if (loc == (locale_t)0) {
		return NULL;
	}
	char *format = nl_langinfo_l(item, loc);
	char *copy = NULL;
	if (format != NULL && format[0] != '\0') {
		copy = strdup(format);
	}
	freelocale(loc);
	return copy;
}

static char *mtShortDateFormat(void) {
	return mtLanginfoCopy(D_FMT);
}

static char *mtTimeFormat(void) {
	return mtLanginfoCopy(T_FMT);
}
*/
import "C"
import "unsafe"

// DateFormatPattern returns the user's configured Linux short-date pattern.
func DateFormatPattern() string {
	return normalizeLinuxPattern(C.mtShortDateFormat(), normalizeDateFormatPattern)
}

// TimeFormatPattern returns the user's configured Linux time pattern.
func TimeFormatPattern() string {
	return normalizeLinuxPattern(C.mtTimeFormat(), normalizeTimeFormatPattern)
}

func normalizeLinuxPattern(raw *C.char, normalize func(string) string) string {
	if raw == nil {
		return ""
	}
	defer C.free(unsafe.Pointer(raw))
	return normalize(C.GoString(raw))
}