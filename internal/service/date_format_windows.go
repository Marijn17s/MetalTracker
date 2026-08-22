//go:build windows

package service

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	localeShortDate  = 0x0000001F
	localeTimeFormat = 0x00001003
)

var (
	kernel32        = windows.NewLazySystemDLL("kernel32.dll")
	getLocaleInfoEx = kernel32.NewProc("GetLocaleInfoEx")
)

// DateFormatPattern returns the user's configured Windows short-date pattern.
func DateFormatPattern() string {
	return localeInfoString(localeShortDate)
}

// TimeFormatPattern returns the user's configured Windows time pattern.
func TimeFormatPattern() string {
	return normalizeTimeFormatPattern(localeInfoString(localeTimeFormat))
}

func localeInfoString(info uintptr) string {
	buffer := make([]uint16, 80)
	length, _, _ := getLocaleInfoEx.Call(
		0,
		info,
		uintptr(unsafe.Pointer(&buffer[0])),
		uintptr(len(buffer)),
	)
	if length <= 1 {
		return ""
	}
	return windows.UTF16ToString(buffer[:length-1])
}