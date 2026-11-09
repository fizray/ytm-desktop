//go:build !windows

package nativeaudio

import (
	"errors"
	"io"
)

func DrainExclusive(io.Reader) (uint64, error) {
	return 0, errors.New("WASAPI exclusive output is available only on Windows")
}

func DrainExclusiveControlled(r io.Reader, _ <-chan Control, _ func(uint64)) (uint64, error) {
	return DrainExclusive(r)
}

func DrainExclusiveWithGain(r io.Reader, _ <-chan Control, _ func(uint64), _ float64, _ bool) (uint64, error) {
	return DrainExclusive(r)
}
