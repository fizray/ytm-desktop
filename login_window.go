package main

import (
	"errors"
	"fmt"
	"github.com/wailsapp/wails/v3/pkg/application"
	"net/http"
	"ytmusic-desktop/internal/auth"
)

// runLoginWindow hosts the real Google page in an app-owned dialog. The helper
// is the same executable with no services, main-app assets, session store or API
// handlers. Its short-lived loopback CDP endpoint is for backend cookie access
// only; the normal application WebView does not enable production debugging.
func runLoginWindow(dataDir, profile string, port int) error {
	if err := auth.ValidateProfile(dataDir, profile); err != nil {
		return err
	}
	if port < 1024 || port > 65535 {
		return errors.New("Port dialog login tidak valid")
	}
	login := application.New(application.Options{
		Name: "Music Desktop Login", Description: "Google account sign-in",
		Windows: application.WindowsOptions{WebviewUserDataPath: profile, AdditionalBrowserArgs: []string{fmt.Sprintf("--remote-debugging-port=%d", port), "--remote-debugging-address=127.0.0.1"}},
		Assets:  application.AssetOptions{Handler: http.NotFoundHandler()},
	})
	login.Window.NewWithOptions(application.WebviewWindowOptions{
		Name: "google-login", Title: "Masuk Google — Music Desktop", Width: 560, Height: 780, MinWidth: 440, MinHeight: 640,
		URL:             "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F",
		DevToolsEnabled: false, DefaultContextMenuDisabled: true,
	})
	return login.Run()
}
