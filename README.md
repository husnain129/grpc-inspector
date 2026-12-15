# gRPC Inspector

[![CI](https://github.com/husnain129/grpc-inspector/actions/workflows/ci.yml/badge.svg)](https://github.com/husnain129/grpc-inspector/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/husnain129/grpc-inspector)](https://github.com/husnain129/grpc-inspector/releases/latest)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/License-PolyForm%20Noncommercial-orange.svg)](LICENSE.md)

A desktop app (Go + Wails + React) for calling gRPC services from their `.proto` files.

## Download

Get the latest build from [Releases](https://github.com/husnain129/grpc-inspector/releases/latest).

**macOS** (Apple Silicon and Intel): unzip, move `gRPC Inspector.app` to Applications, then run once:

```sh
xattr -dr com.apple.quarantine "/Applications/gRPC Inspector.app"
```

The app is not notarized by Apple yet, so macOS blocks it on first open without that step.

**Linux** (x86_64 and ARM64): needs GTK 3 and WebKitGTK 4.1, which Ubuntu 22.04+ and Debian 12+ provide.

```sh
sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0
tar -xzf gRPC-Inspector-*-linux-amd64.tar.gz
./gRPC-Inspector-*-linux-amd64/install.sh   # adds it to your app menu
```

**Windows** 10/11 (x64 and ARM64): run `gRPC-Inspector-*-windows-setup.exe`, or unzip a portable
build and run `gRPC Inspector.exe`. The app is not code-signed yet, so SmartScreen may warn on first
run: choose **More info → Run anyway**.

## Features

- **Proto sources**
  - Pick one or more `.proto` files, or a whole folder.
  - The file paths are saved and watched. When a file or any of its imports changes, the source recompiles automatically, so every call uses the latest definitions.
  - Server reflection: point it at a running server, no files needed.
  - Download `.proto` files from URLs. GitHub and GitLab page links are converted to raw links.
  - Drop files or folders onto the window to add them.
- **Named servers:** save targets such as *Local* (`localhost:50051`) or *Develop* (`grpcs://api.dev…`), each with its own TLS settings, and pick one per request from the request bar.
- **Requests**
  - JSON template generated from the request message.
  - JSON Schema autocomplete and validation in a Monaco editor.
  - Field docs taken from the proto comments.
- **All four call types:** unary, server streaming, client streaming and bidirectional. Streams show a live, filterable message log with timings.
- **Responses:** status code, round-trip time, wire size, headers, trailers, and `google.rpc` error details.
- **Environments:** `{{variables}}` (secrets masked on screen) and built-ins `{{$uuid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt}}`.
- **Connection security:** plaintext, TLS, TLS without verification, and mTLS. A connection test checks reachability, latency and the health service.
- **Workspace**
  - Tabs, saved collections and history.
  - Command palette (⌘K).
  - Copy any request as a `grpcurl` command.
  - Dark and light themes.

## Run

```sh
wails dev                      # development, with hot reload
wails build                    # build/bin/gRPC Inspector.app (on Linux add: -tags webkit2_41)
go run ./cmd/demo-server       # sample server on localhost:50051, with reflection
./scripts/install.sh           # build for Apple Silicon + Intel and install in /Applications
```

`scripts/install.sh` signs the app with a fixed designated requirement (its bundle id), so
macOS asks for Desktop/Documents access once and remembers it across rebuilds.

The demo server's protos are in `cmd/demo-server/proto`. Add that folder as a source, or use
server reflection on `localhost:50051`.

Data (sources, servers, environments, collections, history) is kept in
`~/Library/Application Support/gRPC Inspector/state.json`. Set `GRPC_INSPECTOR_DATA_DIR` to use another folder.

## Test

```sh
cd frontend && npm ci && npm run build && cd ..   # Go embeds frontend/dist
go test ./...
```

## Layout

```
app.go                  Wails bindings: sources, calls, streams, servers, environments, history
internal/protoset       compile .proto files (protocompile), server reflection, downloads
internal/schema         JSON template, JSON Schema and field docs from descriptors
internal/invoke         connections, TLS, unary calls and streams with dynamic messages
internal/store          JSON state on disk
frontend/src            React UI (Tailwind, Radix, Monaco, zustand)
build/icon/appicon.svg  icon source; build/appicon.png is rendered from it
```

## Releasing

Push a version tag and GitHub Actions builds the macOS, Linux and Windows apps and publishes them:

```sh
git tag v1.0.1 && git push origin v1.0.1
```

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and report
security problems privately as described in [SECURITY.md](SECURITY.md).

## License

Free for personal and non-commercial use under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md). Charities, schools, research and
government organizations may also use it freely.

**Commercial use**, such as using it at or for a company, or in a paid product or service,
requires a separate commercial license. Email
[ihusnain129@gmail.com](mailto:ihusnain129@gmail.com) to arrange one.

© 2026 Muhammad Husnain
