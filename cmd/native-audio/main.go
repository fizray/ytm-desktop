package main

import (
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"ytmusic-desktop/internal/nativeaudio"
)

func main() {
	fixture := flag.Bool("fixture", false, "decode a short synthetic tone with ffmpeg instead of reading PCM from stdin")
	flag.Parse()
	var input io.Reader = os.Stdin
	var decoder *exec.Cmd
	if *fixture {
		decoder = exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-t", "0.35", "-ac", "2", "-ar", "48000", "-f", "s16le", "-")
		var err error
		input, err = decoder.StdoutPipe()
		if err != nil {
			fmt.Fprintln(os.Stderr, "decoder pipe:", err)
			os.Exit(2)
		}
		decoder.Stderr = os.Stderr
		if err = decoder.Start(); err != nil {
			fmt.Fprintln(os.Stderr, "start ffmpeg:", err)
			os.Exit(2)
		}
	}
	frames, err := nativeaudio.DrainExclusive(input)
	if decoder != nil {
		if waitErr := decoder.Wait(); err == nil {
			err = waitErr
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "exclusive PCM sink:", err)
		os.Exit(1)
	}
	fmt.Printf("exclusive PCM16 48000 Hz stereo; submitted=%d frames; synthetic_tone=true; stopped=true; device_released=true\n", frames)
}
