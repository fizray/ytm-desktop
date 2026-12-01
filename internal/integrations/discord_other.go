//go:build !windows

package integrations

import (
	"context"
	"errors"

	"ytmusic-desktop/internal/model"
)

type DiscordStatus struct {
	Configured bool   `json:"configured"`
	Connected  bool   `json:"connected"`
	Error      string `json:"error,omitempty"`
}
type DiscordPresence struct {
	ClientID    string
	Choice      string
	Playing     bool
	Track       model.Item
	Position    float64
	ShowButtons bool
	Quality     string
}
type Discord struct{}

func NewDiscord() *Discord { return &Discord{} }
func (*Discord) Status() DiscordStatus {
	return DiscordStatus{Error: "Discord IPC is supported on Windows only"}
}
func (*Discord) Set(context.Context, DiscordPresence) {}
func (*Discord) Clear()                               {}

var _ = errors.New
