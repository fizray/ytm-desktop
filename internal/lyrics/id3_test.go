package lyrics

import (
	"encoding/binary"
	"testing"
	"time"
)

func makeID3Frame(id string, b []byte) []byte {
	f := make([]byte, 10+len(b))
	copy(f, id)
	binary.BigEndian.PutUint32(f[4:8], uint32(len(b)))
	copy(f[10:], b)
	return f
}
func makeID3Tag(frames ...[]byte) []byte {
	var body []byte
	for _, f := range frames {
		body = append(body, f...)
	}
	n := len(body)
	return append([]byte{'I', 'D', '3', 4, 0, 0, byte(n>>21) & 0x7f, byte(n>>14) & 0x7f, byte(n>>7) & 0x7f, byte(n) & 0x7f}, body...)
}
func TestReadID3USLTAndSYLT(t *testing.T) {
	uslt := append([]byte{3, 'e', 'n', 'g'}, []byte("desc\x00Lyrics in tag")...)
	d, e := ParseID3Lyrics(makeID3Tag(makeID3Frame("USLT", uslt)))
	if e != nil || d.Plain != "Lyrics in tag" {
		t.Fatalf("USLT parse: %+v %v", d, e)
	}
	sylt := append([]byte{3, 'e', 'n', 'g', 1, 1}, []byte("desc\x00hello\x00")...)
	sylt = append(sylt, 0, 0, 4, 0xd2)
	d, e = ParseID3Lyrics(makeID3Tag(makeID3Frame("SYLT", sylt)))
	if e != nil || len(d.Lines) != 1 || d.Lines[0].Start != 1234*time.Millisecond || d.Lines[0].Text != "hello" {
		t.Fatalf("SYLT parse: %+v %v", d, e)
	}
}
func TestEmbeddedReaderLimitAndFallback(t *testing.T) {
	if _, e := ReadEmbeddedBytes("clip.mp3", make([]byte, embeddedLimit+1)); e == nil {
		t.Fatal("oversized media accepted")
	}
	d, e := ReadEmbeddedBytes("track.lrc", []byte("[00:01.00]line"))
	if e != nil || len(d.Lines) != 1 {
		t.Fatalf("LRC fallback lost: %+v %v", d, e)
	}
}
