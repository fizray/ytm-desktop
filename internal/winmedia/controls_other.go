//go:build !windows

package winmedia

import "context"

// Bridge is a no-op media controls stub on non-Windows platforms.
// Windows builds compile controls_windows.go (WinRT SMTC) unchanged.
type Bridge struct{}

func New() *Bridge                                     { return &Bridge{} }
func (b *Bridge) Status() Status                       { return Status{} }
func (b *Bridge) Update(State)                         {}
func (b *Bridge) Attach(context.Context, func(string)) {}
