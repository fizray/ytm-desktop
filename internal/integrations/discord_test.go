package integrations

import (
	"encoding/binary"
	"testing"
)

func TestDiscordFrameProtocol(t *testing.T) {
	b, err := encodeDiscordFrame(0, map[string]string{"v": "1"})
	if err != nil {
		t.Fatal(err)
	}
	if binary.LittleEndian.Uint32(b[:4]) != 0 || binary.LittleEndian.Uint32(b[4:8]) != uint32(len(b)-8) {
		t.Fatal("bad RPC frame")
	}
	op, n, err := decodeDiscordFrameHeader(b[:8])
	if err != nil || op != 0 || n != uint32(len(b)-8) {
		t.Fatalf("bad decoded header: %d %d %v", op, n, err)
	}
}
