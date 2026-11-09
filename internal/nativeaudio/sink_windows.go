//go:build windows

package nativeaudio

import (
	"errors"
	"fmt"
	"io"
	"runtime"
	"syscall"
	"time"
	"unsafe"
)

type guid struct {
	Data1 uint32
	Data2 uint16
	Data3 uint16
	Data4 [8]byte
}

type waveFormatEx struct {
	FormatTag      uint16
	Channels       uint16
	SamplesPerSec  uint32
	AvgBytesPerSec uint32
	BlockAlign     uint16
	BitsPerSample  uint16
	ExtraSize      uint16
}

var (
	clsidEnumerator = guid{0xBCDE0395, 0xE52F, 0x467C, [8]byte{0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E}}
	iidEnumerator   = guid{0xA95664D2, 0x9614, 0x4F35, [8]byte{0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6}}
	iidAudioClient  = guid{0x1CB9AD4C, 0xDBFA, 0x4C32, [8]byte{0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2}}
	iidRenderClient = guid{0xF294ACFC, 0x3146, 0x4483, [8]byte{0xA7, 0xBF, 0xAD, 0xDC, 0xA7, 0xC2, 0x60, 0xE2}}

	coInitializeEx = syscall.NewLazyDLL("ole32.dll").NewProc("CoInitializeEx")
	coUninitialize = syscall.NewLazyDLL("ole32.dll").NewProc("CoUninitialize")
	coCreate       = syscall.NewLazyDLL("ole32.dll").NewProc("CoCreateInstance")
)

// DrainExclusive reads little-endian PCM16 stereo at 48 kHz from r,
// submits each full WASAPI buffer, and closes the stream on EOF.
func DrainExclusive(r io.Reader) (frames uint64, err error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hr, _, _ := coInitializeEx.Call(0, 0)
	if int32(hr) < 0 && uint32(hr) != 0x80010106 {
		return 0, fmt.Errorf("CoInitializeEx: 0x%08X", uint32(hr))
	}
	if int32(hr) >= 0 {
		defer coUninitialize.Call()
	}

	var enumerator, device, client, render uintptr
	defer func() {
		for _, p := range []uintptr{render, client, device, enumerator} {
			if p != 0 {
				_ = comCall(p, 2)
			}
		}
	}()
	if err = createInstance(&clsidEnumerator, &iidEnumerator, &enumerator); err != nil {
		return 0, err
	}
	if err = comCall(enumerator, 4, 0, 0, uintptr(unsafe.Pointer(&device))); err != nil {
		return 0, fmt.Errorf("GetDefaultAudioEndpoint: %w", err)
	}
	if err = comCall(device, 3, uintptr(unsafe.Pointer(&iidAudioClient)), 23, 0, uintptr(unsafe.Pointer(&client))); err != nil {
		return 0, fmt.Errorf("IMMDevice.Activate: %w", err)
	}
	wf := waveFormatEx{FormatTag: 1, Channels: 2, SamplesPerSec: 48000, AvgBytesPerSec: 192000, BlockAlign: 4, BitsPerSample: 16}
	if err = comCall(client, 3, 1, 0, 100000, 0, uintptr(unsafe.Pointer(&wf)), 0); err != nil {
		return 0, fmt.Errorf("IAudioClient.Initialize exclusive PCM16/48k: %w", err)
	}
	var bufferFrames uint32
	if err = comCall(client, 4, uintptr(unsafe.Pointer(&bufferFrames))); err != nil {
		return 0, fmt.Errorf("IAudioClient.GetBufferSize: %w", err)
	}
	if bufferFrames == 0 || bufferFrames > 65536 {
		return 0, fmt.Errorf("unexpected WASAPI buffer frame count: %d", bufferFrames)
	}
	if err = comCall(client, 14, uintptr(unsafe.Pointer(&iidRenderClient)), uintptr(unsafe.Pointer(&render))); err != nil {
		return 0, fmt.Errorf("IAudioClient.GetService: %w", err)
	}
	if err = comCall(client, 10); err != nil {
		return 0, fmt.Errorf("IAudioClient.Start: %w", err)
	}
	defer func() {
		stopErr := comCall(client, 11)
		if err == nil && stopErr != nil {
			err = fmt.Errorf("IAudioClient.Stop: %w", stopErr)
		}
	}()

	block := make([]byte, int(bufferFrames)*int(wf.BlockAlign))
	for {
		n, readErr := io.ReadFull(r, block)
		if readErr != nil && readErr != io.EOF && readErr != io.ErrUnexpectedEOF {
			return frames, readErr
		}
		if n%int(wf.BlockAlign) != 0 {
			return frames, errors.New("PCM input ended mid-frame")
		}
		got := uint32(n / int(wf.BlockAlign))
		if got == 0 {
			return frames, nil
		}
		if got < bufferFrames {
			clear(block[int(got)*int(wf.BlockAlign):])
		}
		var data uintptr
		if err = comCall(render, 3, uintptr(bufferFrames), uintptr(unsafe.Pointer(&data))); err != nil {
			return frames, fmt.Errorf("IAudioRenderClient.GetBuffer: %w", err)
		}
		copy(unsafe.Slice((*byte)(unsafe.Pointer(data)), len(block)), block)
		if err = comCall(render, 4, uintptr(bufferFrames), 0); err != nil {
			return frames, fmt.Errorf("IAudioRenderClient.ReleaseBuffer: %w", err)
		}
		frames += uint64(got)
		if readErr == io.EOF || readErr == io.ErrUnexpectedEOF {
			return frames, nil
		}
		time.Sleep(time.Duration(bufferFrames) * time.Second / time.Duration(wf.SamplesPerSec))
	}
}

func createInstance(clsid, iid *guid, out *uintptr) error {
	hr, _, _ := coCreate.Call(uintptr(unsafe.Pointer(clsid)), 0, 1, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(out)))
	if int32(hr) < 0 {
		return fmt.Errorf("CoCreateInstance: 0x%08X", uint32(hr))
	}
	return nil
}

func comCall(object uintptr, slot int, args ...uintptr) error {
	vtbl := *(*uintptr)(unsafe.Pointer(object))
	method := *(*uintptr)(unsafe.Pointer(vtbl + uintptr(slot)*unsafe.Sizeof(uintptr(0))))
	args = append([]uintptr{object}, args...)
	hr, _, _ := syscall.SyscallN(method, args...)
	runtime.KeepAlive(object)
	if int32(hr) < 0 {
		return fmt.Errorf("HRESULT 0x%08X", uint32(hr))
	}
	return nil
}
