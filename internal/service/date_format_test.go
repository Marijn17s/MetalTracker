package service

import "testing"

func TestNormalizeDateFormatPattern(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		expected string
	}{
		{name: "empty", input: "", expected: ""},
		{name: "windows dutch", input: "dd-MM-yyyy", expected: "dd-MM-yyyy"},
		{name: "windows us", input: "M/d/yyyy", expected: "M/d/yyyy"},
		{name: "macos dutch", input: "dd-MM-y", expected: "dd-MM-yyyy"},
		{name: "macos two-digit year", input: "M/d/yy", expected: "M/d/yy"},
		{name: "macos standalone month", input: "d-L-y", expected: "d-M-yyyy"},
		{name: "quoted literal", input: "dd-MM-y 'г'.", expected: "dd-MM-yyyy 'г'."},
		{name: "linux dutch", input: "%d-%m-%Y", expected: "dd-MM-yyyy"},
		{name: "linux us", input: "%m/%d/%Y", expected: "MM/dd/yyyy"},
		{name: "linux iso", input: "%Y-%m-%d", expected: "yyyy-MM-dd"},
		{name: "linux unpadded", input: "%-d-%-m-%Y", expected: "d-M-yyyy"},
		{name: "linux space-padded day", input: "%e-%m-%Y", expected: "d-MM-yyyy"},
		{name: "linux iso shortcut", input: "%F", expected: "yyyy-MM-dd"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			actual := normalizeDateFormatPattern(test.input)
			if actual != test.expected {
				t.Fatalf("normalizeDateFormatPattern(%q) = %q, want %q", test.input, actual, test.expected)
			}
		})
	}
}

func TestNormalizeTimeFormatPattern(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		expected string
	}{
		{name: "empty", input: "", expected: ""},
		{name: "macos 24h", input: "HH:mm:ss", expected: "HH:mm:ss"},
		{name: "macos 12h", input: "h:mm:ss a", expected: "h:mm:ss a"},
		{name: "windows 24h", input: "HH:mm:ss", expected: "HH:mm:ss"},
		{name: "windows 12h", input: "h:mm:ss tt", expected: "h:mm:ss a"},
		{name: "linux 24h", input: "%H:%M:%S", expected: "HH:mm:ss"},
		{name: "linux 12h", input: "%I:%M:%S %p", expected: "hh:mm:ss a"},
		{name: "linux iso time", input: "%T", expected: "HH:mm:ss"},
		{name: "linux short 24h", input: "%R", expected: "HH:mm"},
		{name: "hour 1-24", input: "kk:mm:ss", expected: "HH:mm:ss"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			actual := normalizeTimeFormatPattern(test.input)
			if actual != test.expected {
				t.Fatalf("normalizeTimeFormatPattern(%q) = %q, want %q", test.input, actual, test.expected)
			}
		})
	}
}