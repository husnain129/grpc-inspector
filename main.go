package main

import (
	"embed"
	"io"
	"io/fs"
	"log"
	"log/slog"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"grpc-inspector/internal/store"
)

const (
	appName    = "gRPC Inspector"
	appID      = "dev.husnain.grpc-inspector"
	appVersion = "1.2.0"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var icon []byte

var logPath string

func newLogger(dir string) *slog.Logger {
	var w io.Writer = os.Stderr
	logDir := filepath.Join(dir, "logs")
	logPath = filepath.Join(logDir, "main.log")
	if err := os.MkdirAll(logDir, 0o700); err == nil {
		if fi, err := os.Stat(logPath); err == nil && fi.Size() > 5<<20 {
			_ = os.Rename(logPath, filepath.Join(logDir, "main.old.log"))
		}
		if f, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
			w = io.MultiWriter(os.Stderr, f)
		}
	}
	return slog.New(slog.NewTextHandler(w, nil))
}

func main() {
	configDir, err := os.UserConfigDir()
	if err != nil {
		log.Fatal(err)
	}
	dataDir := filepath.Join(configDir, appName)
	// Lets tests and demos run against a separate data folder.
	if dir := os.Getenv("GRPC_INSPECTOR_DATA_DIR"); dir != "" {
		dataDir = dir
	}
	logger := newLogger(dataDir)
	logger.Info("App starting", "version", appVersion)

	st, err := store.Open(dataDir)
	if err != nil {
		logger.Error("Opening store failed", "err", err)
		log.Fatal(err)
	}
	app := NewApp(logger, st)

	frontend, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		log.Fatal(err)
	}

	err = wails.Run(&options.App{
		Title:            appName,
		Width:            1480,
		Height:           920,
		MinWidth:         1100,
		MinHeight:        700,
		AssetServer:      &assetserver.Options{Assets: frontend},
		Menu:             app.menu(),
		BackgroundColour: &options.RGBA{R: 10, G: 10, B: 10, A: 255},
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: appID,
			OnSecondInstanceLaunch: func(options.SecondInstanceData) {
				if app.ctx != nil {
					wruntime.WindowUnminimise(app.ctx)
					wruntime.Show(app.ctx)
				}
			},
		},
		DragAndDrop: &options.DragAndDrop{EnableFileDrop: true},
		Bind:        []interface{}{app},
		Linux: &linux.Options{
			Icon:        icon,
			ProgramName: "grpc-inspector",
		},
		Mac: &mac.Options{
			TitleBar: mac.TitleBarHiddenInset(),
			About: &mac.AboutInfo{
				Title:   appName,
				Message: "Version " + appVersion + "\nInspect and call gRPC services.\nCreated by Muhammad Husnain.",
				Icon:    icon,
			},
		},
	})
	if err != nil {
		logger.Error("Wails exited with error", "err", err)
	}
}
