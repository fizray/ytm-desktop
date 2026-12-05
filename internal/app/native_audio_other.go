//go:build !windows

package app

import "os/exec"

func configureNativeDecoderCmd(*exec.Cmd) {}
