package nativeaudio

import (
	"encoding/binary"
	"testing"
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
