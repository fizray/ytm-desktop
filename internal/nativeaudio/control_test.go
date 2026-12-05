package nativeaudio

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"strings"
	"testing"
	"time"
)

func TestScalePCM16StereoClampsAndSilences(t *testing.T) {
	samples := make([]byte, 8)
	for i, v := range []int16{-32768, -1000, 1000, 32767} {
		binary.LittleEndian.PutUint16(samples[i*2:], uint16(v))
	}
	ScalePCM16Stereo(samples, 0.5)
	want := []int16{-16384, -500, 500, 16384}
	for i, expected := range want {
		if got := int16(binary.LittleEndian.Uint16(samples[i*2:])); got != expected {
			t.Fatalf("sample %d = %d, want %d", i, got, expected)
		}
	}
	ScalePCM16Stereo(samples, 0)
	for i := range samples {
		if samples[i] != 0 {
			t.Fatalf("gain zero left non-zero byte at %d", i)
		}
	}
}

func TestConvertPCM16StereoFormatsAndGainRamp(t *testing.T) {
	src := make([]byte, 12) // 3 stereo frames
	raw := []int16{10000, -10000, 10000, -10000, 10000, -10000}
	for i, v := range raw {
		binary.LittleEndian.PutUint16(src[i*2:], uint16(v))
	}

	// PCM16 linear gain ramp from 0.0 -> 1.0 across 3 frames: 0.0, 0.5, 1.0
	dst16 := make([]byte, len(src))
	convertPCM16Stereo(dst16, src, formatPCM16, 0.0, 1.0)
	want16 := []int16{0, 0, 5000, -5000, 10000, -10000}
	for i, want := range want16 {
		if got := int16(binary.LittleEndian.Uint16(dst16[i*2:])); got != want {
			t.Fatalf("pcm16 ramp sample %d = %d, want %d", i, got, want)
		}
	}

	// PCM24-in-32: unity gain, left-aligned in 32-bit with low 8 bits zeroed
	dst24 := make([]byte, 3*8)
	convertPCM16Stereo(dst24, src, formatPCM24In32, 1.0, 1.0)
	got24L := int32(binary.LittleEndian.Uint32(dst24[0:4]))
	if got24L != int32(10000)<<16 || (got24L&0xFF) != 0 {
		t.Fatalf("pcm24-in-32 left = 0x%08X, want 0x%08X", uint32(got24L), uint32(int32(10000)<<16))
	}

	// PCM32: unity gain
	dst32 := make([]byte, 3*8)
	convertPCM16Stereo(dst32, src, formatPCM32, 1.0, 1.0)
	got32R := int32(binary.LittleEndian.Uint32(dst32[4:8]))
	if got32R != int32(-10000)<<16 {
		t.Fatalf("pcm32 right = %d, want %d", got32R, int32(-10000)<<16)
	}

	// Float32: half gain
	dstF32 := make([]byte, 3*8)
	convertPCM16Stereo(dstF32, src, formatFloat32, 0.5, 0.5)
	gotF32L := math.Float32frombits(binary.LittleEndian.Uint32(dstF32[0:4]))
	wantF32L := float32(10000.0 / 32768.0 * 0.5)
	if math.Abs(float64(gotF32L-wantF32L)) > 1e-6 {
		t.Fatalf("float32 left = %f, want %f", gotF32L, wantF32L)
	}
}

type trickleReader struct {
	data []byte
	pos  int
	step int
}

func (tr *trickleReader) Read(p []byte) (int, error) {
	if tr.pos >= len(tr.data) {
		return 0, io.EOF
	}
	n := tr.step
	if n > len(p) {
		n = len(p)
	}
	if tr.pos+n > len(tr.data) {
		n = len(tr.data) - tr.pos
	}
	copy(p[:n], tr.data[tr.pos:tr.pos+n])
	tr.pos += n
	return n, nil
}

func TestPCMRingBufferWraparoundAlignmentAndClose(t *testing.T) {
	// Generate 40 KB of deterministic PCM16 frames (> readerChunkBytes to exercise wraparound).
	total := 40000
	input := make([]byte, total)
	for i := range input {
		input[i] = byte((i*31 + 7) & 0xFF)
	}

	rb := newPCMRingBuffer(readerChunkBytes, nil)
	// Step 3 bytes per Read to test unaligned carry-over across frame boundaries.
	pumpDone := rb.startPump(&trickleReader{data: input, step: 3})

	var out bytes.Buffer
	pkt := make([]byte, 1920)
	for {
		n, done, err := rb.ReadPacket(pkt)
		if err != nil {
			t.Fatalf("unexpected ring error: %v", err)
		}
		if n > 0 {
			out.Write(pkt[:n])
		}
		if done {
			break
		}
		if n == 0 {
			time.Sleep(time.Millisecond)
		}
	}
	<-pumpDone
	if !bytes.Equal(out.Bytes(), input) {
		t.Fatalf("ring buffer output mismatch: got %d bytes, want %d", out.Len(), len(input))
	}

	// Verify mid-frame EOF is reported cleanly.
	rbBad := newPCMRingBuffer(readerChunkBytes, nil)
	badDone := rbBad.startPump(bytes.NewReader([]byte{1, 2, 3, 4, 5, 6}))
	<-badDone
	n, done, err := rbBad.ReadPacket(make([]byte, 16))
	if n != 4 || !done || err == nil || !strings.Contains(err.Error(), "mid-frame") {
		t.Fatalf("mid-frame EOF got (n=%d, done=%t, err=%v)", n, done, err)
	}

	// Verify Close unblocks a full ring writer immediately.
	rbFull := newPCMRingBuffer(readerChunkBytes, nil)
	if err := rbFull.Write(make([]byte, readerChunkBytes)); err != nil {
		t.Fatal(err)
	}
	writeDone := make(chan error, 1)
	go func() {
		writeDone <- rbFull.Write(make([]byte, 64))
	}()
	time.Sleep(10 * time.Millisecond)
	rbFull.Close()
	select {
	case err := <-writeDone:
		if !errors.Is(err, io.ErrClosedPipe) {
			t.Fatalf("closed write err = %v, want ErrClosedPipe", err)
		}
	case <-time.After(time.Second):
		t.Fatal("Close did not unblock full ring buffer writer")
	}
}

func TestFriendlyErrorMappings(t *testing.T) {
	cases := []struct {
		err  error
		want string
	}{
		{fmt.Errorf("wrap: %w", ErrUnsupportedFormat), "not supported"},
		{fmt.Errorf("wrap: %w", ErrDeviceInUse), "in use"},
		{fmt.Errorf("wrap: %w", ErrExclusiveNotAllowed), "disabled"},
		{fmt.Errorf("wrap: %w", ErrDeviceInvalidated), "disconnected"},
		{errors.New("raw HRESULT 0x88890008"), "not supported"},
		{errors.New("raw HRESULT 0x8889000A"), "in use"},
	}
	for _, tc := range cases {
		got := FriendlyError(tc.err)
		if !strings.Contains(got, tc.want) {
			t.Fatalf("FriendlyError(%v) = %q, want substring %q", tc.err, got, tc.want)
		}
	}
}
