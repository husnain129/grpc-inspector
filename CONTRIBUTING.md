# Contributing

Thanks for helping improve gRPC Inspector.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Keep each pull request focused on one change.

## Setup

Requirements: Go 1.26+, Node 24+, and the Wails CLI (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.12.0`).

```sh
cd frontend && npm ci && cd ..
wails dev                    # app with hot reload
go run ./cmd/demo-server     # sample server on localhost:50051
```

## Checks

Run these before opening a pull request; CI runs the same ones.

```sh
cd frontend && npm run build && cd ..   # typecheck + bundle (Go embeds frontend/dist)
go vet ./...
go test ./...
```

## Pull requests

- Describe what changed and how you tested it.
- Add or update tests for behaviour changes in the Go packages.
- Include a screenshot for UI changes.

By contributing, you agree that your contributions are licensed under the MIT License.
