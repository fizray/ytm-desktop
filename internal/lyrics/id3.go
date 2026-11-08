package lyrics

import (
	"encoding/binary"
	"errors"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

const embeddedLimit = 16 << 20

func synchsafe(b []byte) int {
	if len(b) < 4 {
		return -1
	}
	for _, v := range b[:4] {
		if v&0x80 != 0 {
			return -1
		}
	}
	return int(b[0])<<21 | int(b[1])<<14 | int(b[2])<<7 | int(b[3])
}
func id3Text(enc byte, b []byte) string {
	switch enc {
	case 0:
		var out strings.Builder
		for _, v := range b {
			if v == 0 {
				out.WriteRune(0)
				continue
			}
			out.WriteRune(rune(v))
		}
		return strings.ToValidUTF8(out.String(), "�")
	case 1, 2:
		if len(b)%2 != 0 {
			b = b[:len(b)-1]
		}
		words := make([]uint16, 0, len(b)/2)
		for i := 0; i < len(b); i += 2 {
			if enc == 1 && i == 0 && len(b) >= 2 && b[0] == 0xff && b[1] == 0xfe {
				continue
			}
			if enc == 1 && i == 0 && len(b) >= 2 && b[0] == 0xfe && b[1] == 0xff {
				continue
			}
			if enc == 1 && len(b) >= 2 && b[0] == 0xff && b[1] == 0xfe {
				words = append(words, binary.LittleEndian.Uint16(b[i:i+2]))
			} else {
				words = append(words, binary.BigEndian.Uint16(b[i:i+2]))
			}
		}
		return string(utf16.Decode(words))
	case 3:
		if !utf8.Valid(b) {
			return strings.ToValidUTF8(string(b), "�")
		}
		return string(b)
	default:
		return ""
	}
}
func nullIndex(b []byte, enc byte) (int, int) {
	if enc == 1 || enc == 2 {
		for i := 0; i+1 < len(b); i += 2 {
			if b[i] == 0 && b[i+1] == 0 {
				return i, 2
			}
		}
		return -1, 2
	}
	for i, v := range b {
		if v == 0 {
			return i, 1
		}
	}
	return -1, 1
}

// ParseID3Lyrics extracts bounded ID3v2 USLT unsynchronized and SYLT synchronized lyrics.
func ParseID3Lyrics(b []byte) (Document, error) {
	if len(b) > embeddedLimit {
		return Document{}, errors.New("lyrics file exceeds size limit")
	}
	if len(b) < 10 || string(b[:3]) != "ID3" {
		return Document{}, errors.New("ID3v2 header missing")
	}
	version := b[3]
	if version < 3 || version > 4 {
		return Document{}, errors.New("unsupported ID3 version")
	}
	size := synchsafe(b[6:10])
	if size < 0 || size > len(b)-10 {
		return Document{}, errors.New("invalid ID3 tag size")
	}
	tag := b[10 : 10+size]
	var plain string
	var lines []Line
	for off := 0; off+10 <= len(tag); {
		id := string(tag[off : off+4])
		if id == "\x00\x00\x00\x00" || id[:1] == "\x00" {
			break
		}
		n := 0
		if version == 4 {
			n = synchsafe(tag[off+4 : off+8])
		} else {
			n = int(binary.BigEndian.Uint32(tag[off+4 : off+8]))
		}
		if n < 0 || n > len(tag)-off-10 {
			return Document{}, errors.New("invalid ID3 frame size")
		}
		frame := tag[off+10 : off+10+n]
		off += 10 + n
		if n < 4 || (id != "USLT" && id != "SYLT") {
			continue
		}
		enc := frame[0]
		if enc > 3 {
			continue
		}
		if id == "USLT" {
			body := frame[4:]
			idx, step := nullIndex(body, enc)
			if idx < 0 {
				continue
			}
			body = body[idx+step:]
			plain = strings.TrimSpace(id3Text(enc, body))
			continue
		}
		if len(frame) < 7 {
			continue
		}
		timeFormat := frame[4]
		desc := frame[6:]
		idx, step := nullIndex(desc, enc)
		if idx < 0 {
			continue
		}
		body := desc[idx+step:]
		cursor := 0
		for cursor < len(body) && len(lines) < 10000 {
			textStart := cursor
			end, term := nullIndex(body[cursor:], enc)
			if end < 0 {
				break
			}
			text := strings.TrimSpace(id3Text(enc, body[textStart:textStart+end]))
			cursor += end + term
			if cursor+4 > len(body) {
				break
			}
			stamp := binary.BigEndian.Uint32(body[cursor : cursor+4])
			cursor += 4
			var start int64
			if timeFormat == 1 {
				start = int64(stamp) * int64(1e6)
			} else if timeFormat == 2 {
				start = int64(stamp) * int64(1e9) / 75
			} else {
				break
			}
			if text != "" {
				lines = append(lines, Line{Start: time.Duration(start), Text: text})
			}
		}
	}
	if len(lines) == 0 && plain != "" {
		return Document{Provider: "embedded", Plain: plain}, nil
	}
	if len(lines) > 0 {
		if plain == "" {
			for _, l := range lines {
				plain += l.Text + "\n"
			}
		}
		return Document{Provider: "embedded", Lines: lines, Plain: strings.TrimSpace(plain)}, nil
	}
	return Document{}, errors.New("ID3 tag has no USLT or SYLT lyrics")
}
