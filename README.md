# gRPC Inspector

A desktop app (Go + Wails + React) for calling gRPC services from their `.proto` files.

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
wails build                    # build/bin/gRPC Inspector.app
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
go test ./...
cd frontend && npm run typecheck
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
