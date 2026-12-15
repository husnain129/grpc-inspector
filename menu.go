package main

import (
	"os/exec"
	"path/filepath"
	"runtime"

	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// menu builds the app menu. Items the UI handles emit "menu:action" with a name.
func (a *App) menu() *menu.Menu {
	action := func(name string) func(*menu.CallbackData) {
		return func(*menu.CallbackData) {
			if a.ctx != nil {
				wruntime.EventsEmit(a.ctx, "menu:action", name)
			}
		}
	}
	isMac := runtime.GOOS == "darwin"

	m := menu.NewMenu()
	if isMac {
		m.Append(menu.AppMenu())
	}

	file := m.AddSubmenu("File")
	file.AddText("New Tab", keys.CmdOrCtrl("t"), action("new-tab"))
	file.AddText("Close Tab", keys.CmdOrCtrl("w"), action("close-tab"))
	file.AddSeparator()
	file.AddText("Import Proto Files…", keys.CmdOrCtrl("o"), action("import-files"))
	file.AddText("Import Proto Folder…", keys.Combo("o", keys.CmdOrCtrlKey, keys.ShiftKey), action("import-folder"))
	file.AddText("Add Server Reflection…", nil, action("add-reflection"))
	file.AddSeparator()
	file.AddText("Save Request", keys.CmdOrCtrl("s"), action("save-request"))
	file.AddText("Settings", keys.CmdOrCtrl(","), action("settings"))
	if !isMac {
		file.AddSeparator()
		file.AddText("Quit", keys.CmdOrCtrl("q"), func(*menu.CallbackData) { wruntime.Quit(a.ctx) })
	}

	m.Append(menu.EditMenu())

	view := m.AddSubmenu("View")
	view.AddText("Command Palette", keys.CmdOrCtrl("k"), action("palette"))
	view.AddText("Environments", keys.CmdOrCtrl("e"), action("environments"))
	view.AddText("History", keys.CmdOrCtrl("y"), action("history"))
	view.AddSeparator()
	view.AddText("Reload", keys.CmdOrCtrl("r"), func(*menu.CallbackData) { wruntime.WindowReloadApp(a.ctx) })
	view.AddText("Toggle Full Screen", keys.Combo("f", keys.CmdOrCtrlKey, keys.ControlKey), func(*menu.CallbackData) {
		if wruntime.WindowIsFullscreen(a.ctx) {
			wruntime.WindowUnfullscreen(a.ctx)
		} else {
			wruntime.WindowFullscreen(a.ctx)
		}
	})

	if isMac {
		m.Append(menu.WindowMenu())
	}

	help := m.AddSubmenu("Help")
	help.AddText("Keyboard Shortcuts", nil, action("shortcuts"))
	help.AddSeparator()
	help.AddText("Open Data Folder", nil, func(*menu.CallbackData) { openPath(a.store.Dir()) })
	help.AddText("Open Log Folder", nil, func(*menu.CallbackData) { openPath(filepath.Dir(logPath)) })
	return m
}

func openPath(p string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", p)
	case "windows":
		cmd = exec.Command("explorer", p)
	default:
		cmd = exec.Command("xdg-open", p)
	}
	_ = cmd.Start()
}
