package service

import "strings"

// normalizeDateFormatPattern maps an OS short-date pattern to the d/M/y tokens
// used by the frontend formatter.
func normalizeDateFormatPattern(pattern string) string {
	pattern = strings.TrimSpace(pattern)
	if pattern == "" {
		return ""
	}
	if strings.Contains(pattern, "%") {
		return strftimeToDatePattern(pattern)
	}
	return unicodeDatePattern(pattern)
}

// normalizeTimeFormatPattern maps an OS time pattern to the H/h/m/s/a tokens
// used by the frontend formatter.
func normalizeTimeFormatPattern(pattern string) string {
	pattern = strings.TrimSpace(pattern)
	if pattern == "" {
		return ""
	}
	if strings.Contains(pattern, "%") {
		return strftimeToTimePattern(pattern)
	}
	return unicodeTimePattern(pattern)
}

func strftimeToDatePattern(pattern string) string {
	return walkStrftime(pattern, func(symbol byte, unpadded bool) string {
		switch symbol {
		case 'Y':
			return "yyyy"
		case 'y':
			return "yy"
		case 'm':
			if unpadded {
				return "M"
			}
			return "MM"
		case 'd':
			if unpadded {
				return "d"
			}
			return "dd"
		case 'e':
			return "d"
		case 'b', 'h':
			return "MMM"
		case 'B':
			return "MMMM"
		case 'a':
			return "ddd"
		case 'A':
			return "dddd"
		case 'F':
			return "yyyy-MM-dd"
		case 'D':
			return "MM/dd/yy"
		case '%':
			return "%"
		default:
			return ""
		}
	})
}

func strftimeToTimePattern(pattern string) string {
	return walkStrftime(pattern, func(symbol byte, unpadded bool) string {
		switch symbol {
		case 'H', 'k':
			if unpadded {
				return "H"
			}
			return "HH"
		case 'I':
			if unpadded {
				return "h"
			}
			return "hh"
		case 'l':
			return "h"
		case 'M':
			if unpadded {
				return "m"
			}
			return "mm"
		case 'S':
			if unpadded {
				return "s"
			}
			return "ss"
		case 'p', 'P':
			return "a"
		case 'T':
			return "HH:mm:ss"
		case 'R':
			return "HH:mm"
		case 'r':
			return "hh:mm:ss a"
		case '%':
			return "%"
		default:
			return ""
		}
	})
}

func walkStrftime(pattern string, convert func(symbol byte, unpadded bool) string) string {
	var result strings.Builder
	for index := 0; index < len(pattern); index++ {
		if pattern[index] != '%' {
			result.WriteByte(pattern[index])
			continue
		}
		index++
		unpadded := false
		for index < len(pattern) {
			flag := pattern[index]
			if flag == '-' {
				unpadded = true
				index++
				continue
			}
			if flag == '_' || flag == '0' || flag == '^' || flag == '#' {
				index++
				continue
			}
			break
		}
		if index < len(pattern) && (pattern[index] == 'E' || pattern[index] == 'O') {
			index++
		}
		if index >= len(pattern) {
			break
		}
		result.WriteString(convert(pattern[index], unpadded))
	}
	return result.String()
}

func unicodeDatePattern(pattern string) string {
	var result strings.Builder
	for index := 0; index < len(pattern); {
		if pattern[index] == '\'' {
			closing := strings.IndexByte(pattern[index+1:], '\'')
			if closing == -1 {
				result.WriteString(pattern[index:])
				break
			}
			result.WriteString(pattern[index : index+closing+2])
			index += closing + 2
			continue
		}

		switch pattern[index] {
		case 'y', 'Y':
			count := countRun(pattern, index)
			if count == 2 {
				result.WriteString("yy")
			} else {
				result.WriteString("yyyy")
			}
			index += count
		case 'L':
			count := countRun(pattern, index)
			result.WriteString(strings.Repeat("M", count))
			index += count
		default:
			result.WriteByte(pattern[index])
			index++
		}
	}
	return result.String()
}

func unicodeTimePattern(pattern string) string {
	var result strings.Builder
	for index := 0; index < len(pattern); {
		if pattern[index] == '\'' {
			closing := strings.IndexByte(pattern[index+1:], '\'')
			if closing == -1 {
				result.WriteString(pattern[index:])
				break
			}
			result.WriteString(pattern[index : index+closing+2])
			index += closing + 2
			continue
		}

		switch pattern[index] {
		case 't':
			result.WriteByte('a')
			index += countRun(pattern, index)
		case 'k':
			count := countRun(pattern, index)
			if count >= 2 {
				result.WriteString("HH")
			} else {
				result.WriteByte('H')
			}
			index += count
		case 'K':
			count := countRun(pattern, index)
			if count >= 2 {
				result.WriteString("hh")
			} else {
				result.WriteByte('h')
			}
			index += count
		default:
			result.WriteByte(pattern[index])
			index++
		}
	}
	return result.String()
}

func countRun(pattern string, index int) int {
	symbol := pattern[index]
	count := 1
	for index+count < len(pattern) && pattern[index+count] == symbol {
		count++
	}
	return count
}