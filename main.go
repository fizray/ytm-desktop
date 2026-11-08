package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"io/fs"
	"log"
	"net/http"
	"path/filepath"
	"time"
	"ytmusic-desktop/internal/app"
	"ytmusic-desktop/internal/winmedia"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	serve := flag.Bool("serve", false, "Run local QA server without opening desktop UI")
	dataDir := flag.String("data-dir", "", "Override data directory (for isolated QA)")
	debugPort := flag.Int("debug-port", 0, "WebView2 debug port; requires isolated --data-dir")
	loginWindow := flag.Bool("login-window", false, "Internal app login dialog")
	loginProfile := flag.String("login-profile", "", "Internal temporary login profile")
	loginPort := flag.Int("login-port", 0, "Internal login session bridge port")
	flag.Parse()
	if *loginWindow {
		if err := runLoginWindow(*dataDir, *loginProfile, *loginPort); err != nil {
			log.Fatal(err)
		}
		return
	}
	if *serve && *dataDir == "" {
		log.Fatal("QA server requires an explicit isolated --data-dir")
	}
	b, err := app.New(*dataDir)
	if err != nil {
		log.Fatal(err)
	}
	defer b.Browser.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err = b.Resolver.StartAudioServer(ctx); err != nil {
		log.Fatal(err)
	}
	b.Run(ctx)
	dist, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		log.Fatal(err)
	}
	if *serve {
		server := &http.Server{Addr: "127.0.0.1:34115", Handler: b.Handler(http.FileServer(http.FS(dist))), ReadHeaderTimeout: 5 * time.Second}
		log.Print("QA server: http://127.0.0.1:34115")
		log.Fatal(server.ListenAndServe())
		return
	}
	winOptions := application.WindowsOptions{WebviewUserDataPath: filepath.Join(b.Store.Dir, "webview"), AdditionalBrowserArgs: []string{"--disable-features=HardwareMediaKeyHandling"}}
	if *debugPort != 0 {
		if *dataDir == "" || *debugPort < 1024 || *debugPort > 65535 {
			log.Fatal("Debugging requires an isolated data directory and a port between 1024 and 65535")
		}
		winOptions.AdditionalBrowserArgs = append(winOptions.AdditionalBrowserArgs, fmt.Sprintf("--remote-debugging-port=%d", *debugPort), "--remote-debugging-address=127.0.0.1")
	}
	desktop := application.New(application.Options{Name: "YouTube Music Desktop", Description: "Personal music workspace", Windows: winOptions, OnShutdown: cancel, Assets: application.AssetOptions{Handler: b.Handler(application.BundledAssetFileServer(assets))}})
	b.Quit = desktop.Quit
	window := desktop.Window.NewWithOptions(application.WebviewWindowOptions{Title: "YouTube Music Desktop", Width: 1440, Height: 940, MinWidth: 880, MinHeight: 640, URL: "/", BackgroundColour: application.NewRGB(20, 20, 22)})
	b.NativeMedia = winmedia.New()
	desktop.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		b.NativeMedia.Attach(ctx, func(action string) {
			// The native enum maps to these fixed action names; no provider strings enter JS.
			window.ExecJS(fmt.Sprintf("window.dispatchEvent(new CustomEvent('ytm-media-command',{detail:%q}))", action))
		})
	})
	tray := desktop.SystemTray.New()
	tray.SetIcon(trayIcon)
	tray.SetTooltip("YouTube Music Desktop")
	menu := desktop.NewMenu()
	menu.Add("Buka YouTube Music Desktop").OnClick(func(*application.Context) { window.Show(); window.Focus() })
	menu.AddSeparator()
	menu.Add("Keluar").OnClick(func(*application.Context) { desktop.Quit() })
	tray.SetMenu(menu)
	tray.OnClick(func() { window.Show(); window.Focus() })
	window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) { window.Hide(); e.Cancel() })
	if err = desktop.Run(); err != nil {
		log.Fatal(err)
	}
}
