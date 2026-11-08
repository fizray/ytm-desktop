package integrations

import (
	"encoding/binary"
	"encoding/json"
	"errors"
)

const discordFrame = 1 << 20

func encodeDiscordFrame(opcode uint32, payload any) ([]byte, error) {
	b, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	if len(b) > discordFrame {
		return nil, errors.New("Discord IPC frame exceeds limit")
	}
	out := make([]byte, 8+len(b))
	binary.LittleEndian.PutUint32(out[:4], opcode)
	binary.LittleEndian.PutUint32(out[4:8], uint32(len(b)))
	copy(out[8:], b)
	return out, nil
}
func decodeDiscordFrameHeader(header []byte) (uint32, uint32, error) {
	if len(header) != 8 {
		return 0, 0, errors.New("invalid Discord IPC header")
	}
	op := binary.LittleEndian.Uint32(header[:4])
	n := binary.LittleEndian.Uint32(header[4:])
	if n > discordFrame {
		return 0, 0, errors.New("Discord IPC frame exceeds limit")
	}
	return op, n, nil
}
