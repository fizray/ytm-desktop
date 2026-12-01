package lyrics

import (
	"math"
	"sort"
	"strconv"
	"strings"
	"time"
)

const maxLyricsfileBytes = 2 << 20

// ParseLyricsfile parses LRCLIB's Lyricsfile YAML document into synchronized lines
// and optional word-level timings without external YAML dependencies.
// Malformed sections are ignored safely; lines with reversed or negative word timings
// fall back to line-only timing without reordering text.
func ParseLyricsfile(input string) []Line {
	if len(input) == 0 || len(input) > maxLyricsfileBytes {
		return nil
	}
	type pendingWord struct {
		text     string
		start    time.Duration
		hasStart bool
		invalid  bool
	}
	type pendingLine struct {
		text         string
		start        time.Duration
		hasStart     bool
		invalidStart bool
		words        []Word
		wordsInvalid bool
	}

	var out []Line
	var curLine *pendingLine
	var curWord *pendingWord

	flushWord := func() {
		if curLine == nil || curWord == nil {
			curWord = nil
			return
		}
		if curWord.invalid || !curWord.hasStart || curWord.start < 0 {
			curLine.wordsInvalid = true
		} else if curWord.text != "" {
			curLine.words = append(curLine.words, Word{Text: curWord.text, Start: curWord.start})
		}
		curWord = nil
	}
	flushLine := func() {
		flushWord()
		if curLine == nil {
			return
		}
		text := strings.TrimSpace(curLine.text)
		if text == "" && len(curLine.words) > 0 {
			parts := make([]string, len(curLine.words))
			for i, w := range curLine.words {
				parts[i] = w.Text
			}
			text = strings.TrimSpace(strings.Join(parts, " "))
		}
		if curLine.hasStart && !curLine.invalidStart && curLine.start >= 0 && text != "" {
			line := Line{Start: curLine.start, Text: text}
			if !curLine.wordsInvalid && len(curLine.words) > 0 && validWordTimings(curLine.words) {
				line.Words = curLine.words
			}
			out = append(out, line)
		}
		curLine = nil
	}

	inLines := false
	linesIndent := -1
	lineItemIndent := -1
	inWords := false
	wordsKeyIndent := -1
	wordItemIndent := -1
	skipSubIndent := -1

	applyLineField := func(key, rawVal string, indent int) {
		if curLine == nil {
			return
		}
		switch key {
		case "text":
			curLine.text = strings.TrimSpace(parseYAMLScalar(rawVal))
		case "start_ms":
			if d, ok := parseYAMLDurationMS(rawVal); ok {
				curLine.start = d
				curLine.hasStart = true
			} else {
				curLine.invalidStart = true
			}
		case "words":
			trimmed := strings.TrimSpace(stripYAMLComment(rawVal))
			if trimmed == "" {
				inWords = true
				wordsKeyIndent = indent
				wordItemIndent = -1
			}
		default:
			if strings.TrimSpace(stripYAMLComment(rawVal)) == "" {
				skipSubIndent = indent
			}
		}
	}

	applyWordField := func(key, rawVal string) {
		if curWord == nil {
			return
		}
		switch key {
		case "text":
			curWord.text = strings.TrimSpace(parseYAMLScalar(rawVal))
		case "start_ms":
			if d, ok := parseYAMLDurationMS(rawVal); ok {
				curWord.start = d
				curWord.hasStart = true
			} else {
				curWord.invalid = true
			}
		}
	}

	for _, raw := range strings.Split(strings.ReplaceAll(input, "\r", ""), "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") || trimmed == "---" || trimmed == "..." {
			continue
		}
		indent := countLeadingSpaces(raw)

		if !inLines {
			key, val, ok := splitYAMLKeyValue(trimmed)
			if ok && key == "lines" && strings.TrimSpace(stripYAMLComment(val)) == "" {
				inLines = true
				linesIndent = indent
				lineItemIndent = -1
			}
			continue
		}

		// Leaving top-level lines: section (another key at or left of linesIndent, not a list item).
		if indent <= linesIndent && !(trimmed == "-" || strings.HasPrefix(trimmed, "- ")) {
			flushLine()
			break
		}

		if skipSubIndent >= 0 {
			if indent > skipSubIndent {
				continue
			}
			skipSubIndent = -1
		}

		isListItem := trimmed == "-" || strings.HasPrefix(trimmed, "- ")
		if inWords {
			if indent < wordsKeyIndent || (indent == wordsKeyIndent && !isListItem) {
				flushWord()
				inWords = false
				wordsKeyIndent = -1
				wordItemIndent = -1
			} else if isListItem {
				if wordItemIndent < 0 {
					wordItemIndent = indent
				}
				if indent == wordItemIndent {
					flushWord()
					curWord = &pendingWord{}
					rest := strings.TrimSpace(strings.TrimPrefix(trimmed, "-"))
					if rest != "" {
						if key, val, ok := splitYAMLKeyValue(rest); ok {
							applyWordField(key, val)
						}
					}
					continue
				}
				if indent < wordItemIndent {
					flushWord()
					inWords = false
					wordsKeyIndent = -1
					wordItemIndent = -1
				}
			} else if curWord != nil && indent > wordItemIndent {
				if key, val, ok := splitYAMLKeyValue(trimmed); ok {
					applyWordField(key, val)
				}
				continue
			}
		}

		if isListItem {
			if lineItemIndent < 0 {
				lineItemIndent = indent
			}
			if indent == lineItemIndent {
				flushLine()
				inWords = false
				wordsKeyIndent = -1
				wordItemIndent = -1
				curLine = &pendingLine{}
				rest := strings.TrimSpace(strings.TrimPrefix(trimmed, "-"))
				if rest != "" {
					if key, val, ok := splitYAMLKeyValue(rest); ok {
						applyLineField(key, val, indent+2)
					}
				}
				continue
			}
		}

		if curLine != nil && indent > lineItemIndent {
			if key, val, ok := splitYAMLKeyValue(trimmed); ok {
				applyLineField(key, val, indent)
			}
		}
	}

	flushLine()
	if len(out) == 0 {
		return nil
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Start < out[j].Start })
	return out
}

func countLeadingSpaces(s string) int {
	n := 0
	for n < len(s) && s[n] == ' ' {
		n++
	}
	return n
}

func splitYAMLKeyValue(s string) (string, string, bool) {
	idx := strings.IndexByte(s, ':')
	if idx <= 0 {
		return "", "", false
	}
	if idx+1 < len(s) && s[idx+1] != ' ' && s[idx+1] != '\t' {
		return "", "", false
	}
	key := strings.TrimSpace(s[:idx])
	val := strings.TrimSpace(s[idx+1:])
	return key, val, key != ""
}

func stripYAMLComment(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	if s[0] == '"' || s[0] == '\'' {
		return s
	}
	for i := 0; i < len(s); i++ {
		if s[i] == '#' && (i == 0 || s[i-1] == ' ' || s[i-1] == '\t') {
			return strings.TrimSpace(s[:i])
		}
	}
	return s
}

func parseYAMLScalar(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if s[0] == '"' {
		// Find matching unescaped closing quote so trailing comments are ignored.
		escaped := false
		end := -1
		for i := 1; i < len(s); i++ {
			if escaped {
				escaped = false
				continue
			}
			if s[i] == '\\' {
				escaped = true
				continue
			}
			if s[i] == '"' {
				end = i
				break
			}
		}
		if end > 0 {
			quoted := s[:end+1]
			if unquoted, err := strconv.Unquote(quoted); err == nil {
				return unquoted
			}
			return unescapeYAMLDoubleQuoted(s[1:end])
		}
		return strings.Trim(s, `"`)
	}
	if s[0] == '\'' {
		var b strings.Builder
		for i := 1; i < len(s); i++ {
			if s[i] == '\'' {
				if i+1 < len(s) && s[i+1] == '\'' {
					b.WriteByte('\'')
					i++
					continue
				}
				return b.String()
			}
			b.WriteByte(s[i])
		}
		return b.String()
	}
	s = stripYAMLComment(s)
	if s == "null" || s == "~" {
		return ""
	}
	return s
}

func unescapeYAMLDoubleQuoted(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) {
			i++
			switch s[i] {
			case '"', '\\', '/':
				b.WriteByte(s[i])
			case 'n':
				b.WriteByte('\n')
			case 'r':
				b.WriteByte('\r')
			case 't':
				b.WriteByte('\t')
			default:
				b.WriteByte('\\')
				b.WriteByte(s[i])
			}
			continue
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

func parseYAMLDurationMS(raw string) (time.Duration, bool) {
	s := strings.TrimSpace(parseYAMLScalar(raw))
	if s == "" {
		return 0, false
	}
	if ms, err := strconv.ParseInt(s, 10, 64); err == nil {
		if ms < 0 {
			return 0, false
		}
		return time.Duration(ms) * time.Millisecond, true
	}
	if f, err := strconv.ParseFloat(s, 64); err == nil && !math.IsNaN(f) && !math.IsInf(f, 0) && f >= 0 {
		return time.Duration(math.Round(f)) * time.Millisecond, true
	}
	return 0, false
}
