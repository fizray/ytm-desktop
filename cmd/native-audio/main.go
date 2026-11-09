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
	fixture := flag.Bool("fixture", false, "decode short synthetic silence with ffmpeg instead of reading PCM from stdin")
	flag.Parse()
	var input io.Reader = os.Stdin
	var decoder *exec.Cmd
	var decoderOutput io.ReadCloser
	if *fixture {
		decoder = exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "0.35", "-ac", "2", "-ar", "48000", "-f", "s16le", "-")
		var err error
		decoderOutput, err = decoder.StdoutPipe()
		if err != nil {
			fmt.Fprintln(os.Stderr, "decoder pipe:", err)
			os.Exit(2)
		}
		input = decoderOutput
		decoder.Stderr = os.Stderr
		if err = decoder.Start(); err != nil {
			fmt.Fprintln(os.Stderr, "start ffmpeg:", err)
			os.Exit(2)
		}
	}
	frames, err := nativeaudio.DrainExclusive(input)
	if decoder != nil {
		if err != nil {
			_ = decoderOutput.Close()
		}
		if waitErr := decoder.Wait(); err == nil {
			err = waitErr
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "exclusive PCM sink:", err)
		os.Exit(1)
	}
	fmt.Printf("exclusive PCM16 48000 Hz stereo; submitted=%d frames; synthetic_silence=%t; stopped=true; device_released=true\n", frames, *fixture)
}
