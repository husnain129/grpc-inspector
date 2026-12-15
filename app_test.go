package main

import (
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"grpc-inspector/internal/invoke"
	"grpc-inspector/internal/store"
)

func newTestApp(t *testing.T) *App {
	t.Helper()
	st, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return NewApp(slog.New(slog.NewTextHandler(io.Discard, nil)), st)
}

const protoV1 = `syntax = "proto3";
package demo;
import "common.proto";
service Greeter { rpc Hello(common.Name) returns (common.Name); }
`

const commonV1 = `syntax = "proto3";
package common;
message Name { string first = 1; }
`

// A tracked file source picks up edits to its files and to their imports without being
// selected again.
func TestFileSourceReloadsWhenProtoChanges(t *testing.T) {
	dir := t.TempDir()
	mainPath := filepath.Join(dir, "greeter.proto")
	commonPath := filepath.Join(dir, "common.proto")
	write(t, mainPath, protoV1)
	write(t, commonPath, commonV1)

	app := newTestApp(t)
	src, err := app.SaveSource(store.Source{Kind: "files", Paths: []string{mainPath}})
	if err != nil {
		t.Fatal(err)
	}
	if st := app.LoadSource(src.ID, false); st.State != "ready" || st.MethodCount != 1 {
		t.Fatalf("first load: %+v", st)
	}

	// Edit the imported file: the request template must show the new field.
	write(t, commonPath, strings.Replace(commonV1, "string first = 1;", "string first = 1;\n  string last = 2;", 1))
	detail, err := app.MethodDetail(src.ID, "/demo.Greeter/Hello")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(detail.Template, `"last"`) {
		t.Fatalf("import change not picked up:\n%s", detail.Template)
	}

	// Add a method to the main file.
	write(t, mainPath, strings.Replace(protoV1, "}\n", "  rpc Bye(common.Name) returns (common.Name);\n}\n", 1))
	if _, err := app.MethodDetail(src.ID, "/demo.Greeter/Bye"); err != nil {
		t.Fatalf("new method not picked up: %v", err)
	}
}

func TestSavedServerSuppliesAddressAndTLS(t *testing.T) {
	app := newTestApp(t)
	srv, err := app.SaveServer(store.Server{Name: "Develop", Address: "dev.example.com:443", TLS: store.TLSConfig{Mode: "tls"}})
	if err != nil {
		t.Fatal(err)
	}
	req, err := app.resolveServer(invoke.Request{ServerID: srv.ID, Address: "ignored:1"})
	if err != nil {
		t.Fatal(err)
	}
	if req.Address != "dev.example.com:443" || req.TLS.Mode != "tls" {
		t.Fatalf("server not applied: %+v", req)
	}
	_ = app.DeleteServer(srv.ID)
	if _, err := app.resolveServer(invoke.Request{ServerID: srv.ID}); err == nil {
		t.Fatal("deleted server still resolves")
	}
}

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	// Make sure the modification time moves even on coarse filesystems.
	future := time.Now().Add(time.Duration(len(content)) * time.Millisecond)
	_ = os.Chtimes(path, future, future)
}
