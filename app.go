package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"
	"google.golang.org/protobuf/reflect/protoreflect"

	"grpc-inspector/internal/invoke"
	"grpc-inspector/internal/protoset"
	"grpc-inspector/internal/schema"
	"grpc-inspector/internal/store"
	"grpc-inspector/internal/vars"
)

// App is the surface the frontend calls through Wails bindings.
type App struct {
	ctx     context.Context
	log     *slog.Logger
	store   *store.Store
	pool    *invoke.Pool
	streams *invoke.Streams

	mu      sync.Mutex
	loaded  map[string]*loadedSource
	loading map[string]*sync.Mutex
	calls   map[string]context.CancelFunc
}

type loadedSource struct {
	set    *protoset.Set
	codec  *invoke.Codec
	status SourceStatus
	// fingerprint of the files on disk when the source was loaded; empty for URL and
	// reflection sources, which are only reloaded on request.
	fingerprint string
}

func NewApp(log *slog.Logger, st *store.Store) *App {
	return &App{
		log:     log,
		store:   st,
		pool:    invoke.NewPool(st.Settings().MaxMessageMB << 20),
		streams: invoke.NewStreams(),
		loaded:  map[string]*loadedSource{},
		loading: map[string]*sync.Mutex{},
		calls:   map[string]context.CancelFunc{},
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	// Files dropped onto the window arrive with their real paths, so they can be tracked.
	wruntime.OnFileDrop(ctx, func(_, _ int, paths []string) {
		wruntime.EventsEmit(ctx, "files:dropped", paths)
	})
	go a.watch(ctx)
}

func (a *App) shutdown(context.Context) {
	a.streams.CancelAll()
	a.pool.CloseAll()
}

// ---------------------------------------------------------------------------
// State

type AppState struct {
	Sources             []store.Source      `json:"sources"`
	Servers             []store.Server      `json:"servers"`
	Environments        []store.Environment `json:"environments"`
	ActiveEnvironmentID string              `json:"activeEnvironmentId"`
	Collections         []store.Collection  `json:"collections"`
	Settings            store.Settings      `json:"settings"`
	DataDir             string              `json:"dataDir"`
	Version             string              `json:"version"`
}

func (a *App) GetState() AppState {
	s := a.store.Snapshot()
	return AppState{
		Sources:             nonNil(s.Sources),
		Servers:             nonNil(s.Servers),
		Environments:        nonNil(s.Environments),
		ActiveEnvironmentID: s.ActiveEnvironmentID,
		Collections:         nonNil(s.Collections),
		Settings:            s.Settings,
		DataDir:             a.store.Dir(),
		Version:             appVersion,
	}
}

func (a *App) SaveSettings(settings store.Settings) (store.Settings, error) {
	err := a.store.Update(func(s *store.State) error {
		s.Settings = settings
		return nil
	})
	if err != nil {
		return settings, err
	}
	// JSON output options live in each codec, so rebuild them.
	a.mu.Lock()
	for _, l := range a.loaded {
		if l.set != nil {
			l.codec = invoke.NewCodec(l.set, settings)
		}
	}
	a.mu.Unlock()
	return a.store.Settings(), nil
}

// ---------------------------------------------------------------------------
// Native dialogs

func (a *App) PickProtoFiles() ([]string, error) {
	return wruntime.OpenMultipleFilesDialog(a.ctx, wruntime.OpenDialogOptions{
		Title:   "Select .proto files",
		Filters: []wruntime.FileFilter{{DisplayName: "Protocol Buffers (*.proto)", Pattern: "*.proto"}},
	})
}

func (a *App) PickFolder(title string) (string, error) {
	return wruntime.OpenDirectoryDialog(a.ctx, wruntime.OpenDialogOptions{Title: title})
}

func (a *App) PickFile(title string) (string, error) {
	return wruntime.OpenFileDialog(a.ctx, wruntime.OpenDialogOptions{Title: title})
}

func (a *App) OpenDataDir() {
	openPath(a.store.Dir())
}

// ---------------------------------------------------------------------------
// Sources

var sourceColors = []string{"#818cf8", "#34d399", "#f472b6", "#fbbf24", "#60a5fa", "#a78bfa", "#fb7185", "#2dd4bf"}

// SaveSource creates or updates a source and loads it.
func (a *App) SaveSource(src store.Source) (store.Source, error) {
	src.Name = strings.TrimSpace(src.Name)
	if err := validateSource(src); err != nil {
		return src, err
	}
	now := time.Now().UnixMilli()
	isNew := src.ID == ""
	err := a.store.Update(func(s *store.State) error {
		if isNew {
			src.ID = uuid.NewString()
			src.CreatedAt = now
			if src.Color == "" {
				src.Color = sourceColors[len(s.Sources)%len(sourceColors)]
			}
		}
		src.UpdatedAt = now
		if src.Name == "" {
			src.Name = defaultSourceName(src)
		}
		for i := range s.Sources {
			if s.Sources[i].ID == src.ID {
				s.Sources[i] = src
				return nil
			}
		}
		if !isNew {
			return errors.New("source not found")
		}
		s.Sources = append(s.Sources, src)
		return nil
	})
	if err != nil {
		return src, err
	}
	a.forget(src.ID)
	return src, nil
}

func (a *App) DeleteSource(id string) error {
	err := a.store.Update(func(s *store.State) error {
		out := s.Sources[:0]
		for _, src := range s.Sources {
			if src.ID != id {
				out = append(out, src)
			}
		}
		s.Sources = out
		return nil
	})
	if err != nil {
		return err
	}
	a.forget(id)
	_ = os.RemoveAll(a.store.SourceDir(id))
	return nil
}

func validateSource(src store.Source) error {
	switch src.Kind {
	case "files":
		if len(src.Paths) == 0 {
			return errors.New("select at least one .proto file")
		}
	case "folder":
		if len(src.Paths) == 0 || strings.TrimSpace(src.Paths[0]) == "" {
			return errors.New("select a folder")
		}
	case "url":
		if len(src.URLs) == 0 {
			return errors.New("add at least one URL")
		}
	case "reflection":
		if strings.TrimSpace(src.Address) == "" {
			return errors.New("server reflection needs a server address")
		}
	default:
		return fmt.Errorf("unknown source kind %q", src.Kind)
	}
	return nil
}

func defaultSourceName(src store.Source) string {
	switch src.Kind {
	case "folder":
		return filepath.Base(src.Paths[0])
	case "reflection":
		return src.Address
	case "url":
		return strings.TrimSuffix(filepath.Base(src.URLs[0]), ".proto")
	default:
		if len(src.Paths) == 1 {
			return strings.TrimSuffix(filepath.Base(src.Paths[0]), ".proto")
		}
		return fmt.Sprintf("%d proto files", len(src.Paths))
	}
}

// ---------------------------------------------------------------------------
// Loading

type MethodInfo struct {
	Name       string `json:"name"`
	FullMethod string `json:"fullMethod"`
	Service    string `json:"service"`
	InputType  string `json:"inputType"`
	OutputType string `json:"outputType"`
	Kind       string `json:"kind"`
	Comment    string `json:"comment"`
	Deprecated bool   `json:"deprecated"`
}

type ServiceInfo struct {
	Name      string       `json:"name"`
	ShortName string       `json:"shortName"`
	Package   string       `json:"package"`
	File      string       `json:"file"`
	Comment   string       `json:"comment"`
	Methods   []MethodInfo `json:"methods"`
}

type SourceStatus struct {
	SourceID    string        `json:"sourceId"`
	State       string        `json:"state"` // idle, loading, ready, error
	Error       string        `json:"error"`
	Warnings    []string      `json:"warnings"`
	Services    []ServiceInfo `json:"services"`
	Files       []string      `json:"files"`
	MethodCount int           `json:"methodCount"`
	LoadedAt    int64         `json:"loadedAt"`
	LoadMs      float64       `json:"loadMs"`
}

// SourceStatuses returns what is known about every source without loading anything.
func (a *App) SourceStatuses() []SourceStatus {
	var out []SourceStatus
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, src := range a.store.Snapshot().Sources {
		if l, ok := a.loaded[src.ID]; ok {
			out = append(out, l.status)
		} else {
			out = append(out, SourceStatus{SourceID: src.ID, State: "idle"})
		}
	}
	return nonNil(out)
}

// LoadSource compiles or reflects a source. Loaded sources are cached unless force is set.
func (a *App) LoadSource(id string, force bool) SourceStatus {
	a.mu.Lock()
	lock, ok := a.loading[id]
	if !ok {
		lock = &sync.Mutex{}
		a.loading[id] = lock
	}
	a.mu.Unlock()
	lock.Lock()
	defer lock.Unlock()

	if !force {
		a.mu.Lock()
		l, ok := a.loaded[id]
		a.mu.Unlock()
		if ok && l.status.State == "ready" {
			return l.status
		}
	}
	src, ok := a.store.Source(id)
	if !ok {
		return SourceStatus{SourceID: id, State: "error", Error: "source not found"}
	}
	a.emitStatus(SourceStatus{SourceID: id, State: "loading"})

	start := time.Now()
	set, err := a.compile(src)
	var diskFiles []string
	if set != nil {
		diskFiles = set.DiskFiles
	}
	fingerprint := fingerprintOf(src, diskFiles)
	status := SourceStatus{SourceID: id, LoadedAt: time.Now().UnixMilli(), LoadMs: float64(time.Since(start).Microseconds()) / 1000}
	entry := &loadedSource{fingerprint: fingerprint}
	if err != nil {
		status.State = "error"
		status.Error = err.Error()
		a.log.Warn("Loading source failed", "source", src.Name, "err", err)
	} else {
		status.State = "ready"
		status.Warnings = nonNil(set.Warnings)
		status.Files = nonNil(set.FileNames)
		status.Services = describeServices(set)
		for _, s := range status.Services {
			status.MethodCount += len(s.Methods)
		}
		entry.set = set
		entry.codec = invoke.NewCodec(set, a.store.Settings())
		a.log.Info("Source loaded", "source", src.Name, "services", len(set.Services), "ms", status.LoadMs)
	}
	status.Services = nonNil(status.Services)
	status.Files = nonNil(status.Files)
	status.Warnings = nonNil(status.Warnings)
	entry.status = status
	a.mu.Lock()
	a.loaded[id] = entry
	a.mu.Unlock()
	a.emitStatus(status)
	return status
}

func (a *App) compile(src store.Source) (*protoset.Set, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	switch src.Kind {
	case "files":
		return protoset.CompileFiles(ctx, src.Paths, src.ImportPaths)
	case "folder":
		return protoset.CompileFolder(ctx, src.Paths[0], src.ImportPaths)
	case "url":
		dir := a.store.SourceDir(src.ID)
		_ = os.RemoveAll(dir)
		paths, err := protoset.Download(ctx, src.URLs, dir)
		if err != nil {
			return nil, err
		}
		return protoset.CompileFiles(ctx, paths, src.ImportPaths)
	case "reflection":
		env := a.activeVars("")
		conn, _, err := a.pool.Get(expand(src.Address, env), src.TLS)
		if err != nil {
			return nil, err
		}
		rctx, rcancel := context.WithTimeout(ctx, 15*time.Second)
		defer rcancel()
		return protoset.FromReflection(rctx, conn)
	}
	return nil, fmt.Errorf("unknown source kind %q", src.Kind)
}

func describeServices(set *protoset.Set) []ServiceInfo {
	var out []ServiceInfo
	for _, sd := range set.Services {
		info := ServiceInfo{
			Name:      string(sd.FullName()),
			ShortName: string(sd.Name()),
			Package:   string(sd.ParentFile().Package()),
			File:      sd.ParentFile().Path(),
			Comment:   leadingComment(sd),
		}
		methods := sd.Methods()
		for i := 0; i < methods.Len(); i++ {
			md := methods.Get(i)
			info.Methods = append(info.Methods, MethodInfo{
				Name:       string(md.Name()),
				FullMethod: protoset.FullMethod(md),
				Service:    string(sd.FullName()),
				InputType:  string(md.Input().FullName()),
				OutputType: string(md.Output().FullName()),
				Kind:       protoset.MethodKind(md),
				Comment:    leadingComment(md),
				Deprecated: isDeprecated(md),
			})
		}
		info.Methods = nonNil(info.Methods)
		out = append(out, info)
	}
	return out
}

func (a *App) forget(id string) {
	a.mu.Lock()
	delete(a.loaded, id)
	a.mu.Unlock()
}

func (a *App) emitStatus(st SourceStatus) {
	if a.ctx != nil {
		wruntime.EventsEmit(a.ctx, "source:status", st)
	}
}

func (a *App) source(id string) (*loadedSource, error) {
	a.mu.Lock()
	l, ok := a.loaded[id]
	a.mu.Unlock()
	// Always call with the latest proto on disk, even if the watcher has not caught up.
	if ok && a.isStale(id, l) {
		a.reload(id)
		a.mu.Lock()
		l, ok = a.loaded[id]
		a.mu.Unlock()
	}
	if !ok || l.set == nil {
		st := a.LoadSource(id, false)
		if st.State != "ready" {
			return nil, fmt.Errorf("source is not loaded: %s", st.Error)
		}
		a.mu.Lock()
		l = a.loaded[id]
		a.mu.Unlock()
	}
	return l, nil
}

// ---------------------------------------------------------------------------
// Method details

type MethodDetail struct {
	Method      MethodInfo     `json:"method"`
	Template    string         `json:"template"`
	InputSchema string         `json:"inputSchema"`
	Input       schema.Message `json:"input"`
	Output      schema.Message `json:"output"`
}

func (a *App) MethodDetail(sourceID, method string) (MethodDetail, error) {
	l, err := a.source(sourceID)
	if err != nil {
		return MethodDetail{}, err
	}
	md, err := l.set.Method(method)
	if err != nil {
		return MethodDetail{}, err
	}
	protoNames := a.store.Settings().UseProtoNames
	return MethodDetail{
		Method: MethodInfo{
			Name:       string(md.Name()),
			FullMethod: protoset.FullMethod(md),
			Service:    string(md.Parent().FullName()),
			InputType:  string(md.Input().FullName()),
			OutputType: string(md.Output().FullName()),
			Kind:       protoset.MethodKind(md),
			Comment:    leadingComment(md),
			Deprecated: isDeprecated(md),
		},
		Template:    schema.Template(md.Input(), protoNames),
		InputSchema: schema.JSONSchema(md.Input(), protoNames),
		Input:       schema.Describe(md.Input()),
		Output:      schema.Describe(md.Output()),
	}, nil
}

// ---------------------------------------------------------------------------
// Calls

func (a *App) prepare(req invoke.Request) (*invoke.Prepared, error) {
	req, err := a.resolveServer(req)
	if err != nil {
		return nil, err
	}
	l, err := a.source(req.SourceID)
	if err != nil {
		return nil, err
	}
	timeout := time.Duration(a.store.Settings().DefaultTimeoutMs) * time.Millisecond
	return invoke.Prepare(a.pool, l.set, l.codec, req, a.activeVars(req.EnvironmentID), timeout)
}

// Invoke runs a unary call and records it in history.
func (a *App) Invoke(req invoke.Request) invoke.Result {
	if req.RequestID == "" {
		req.RequestID = uuid.NewString()
	}
	p, err := a.prepare(req)
	if err != nil {
		return invoke.PrepareFailure(req.RequestID, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	a.mu.Lock()
	a.calls[req.RequestID] = cancel
	a.mu.Unlock()
	defer func() {
		cancel()
		a.mu.Lock()
		delete(a.calls, req.RequestID)
		a.mu.Unlock()
	}()
	res := invoke.Unary(ctx, p, req.RequestID)
	a.record(req, protoset.MethodKind(p.Method), res)
	return res
}

// CancelCall aborts a running unary call or stream.
func (a *App) CancelCall(requestID string) {
	a.mu.Lock()
	cancel := a.calls[requestID]
	a.mu.Unlock()
	if cancel != nil {
		cancel()
	}
	a.streams.Cancel(requestID)
}

// StartStream opens a streaming call; progress arrives as "stream:event" events.
func (a *App) StartStream(req invoke.Request, sendFirst bool) (string, error) {
	if req.RequestID == "" {
		req.RequestID = uuid.NewString()
	}
	p, err := a.prepare(req)
	if err != nil {
		return "", err
	}
	kind := protoset.MethodKind(p.Method)
	if kind == "unary" {
		return "", errors.New("this method is unary; use Invoke")
	}
	emit := func(ev invoke.StreamEvent) {
		if ev.Type == "end" && ev.Result != nil {
			a.record(req, kind, *ev.Result)
		}
		if a.ctx != nil {
			wruntime.EventsEmit(a.ctx, "stream:event", ev)
		}
	}
	if err := a.streams.Start(p, req.RequestID, sendFirst, emit); err != nil {
		return "", err
	}
	return req.RequestID, nil
}

func (a *App) StreamSend(requestID, body string) error { return a.streams.Send(requestID, body) }

func (a *App) StreamCloseSend(requestID string) error { return a.streams.CloseSend(requestID) }

func (a *App) TestConnection(address string, tls store.TLSConfig, environmentID string) invoke.ConnectionReport {
	return a.pool.Test(context.Background(), expand(address, a.activeVars(environmentID)), tls)
}

// TestServer checks a saved server.
func (a *App) TestServer(serverID, environmentID string) invoke.ConnectionReport {
	srv, ok := a.store.Server(serverID)
	if !ok {
		return invoke.ConnectionReport{State: "FAILED", Error: "server not found"}
	}
	return a.TestConnection(srv.Address, srv.TLS, environmentID)
}

// ResetConnections closes cached connections, e.g. after certificate files changed.
func (a *App) ResetConnections() { a.pool.CloseAll() }

// ---------------------------------------------------------------------------
// History

const historyResponseLimit = 16 << 10

func (a *App) record(req invoke.Request, kind string, res invoke.Result) {
	body := res.Body
	if body == "" && res.Message != "" {
		body = res.Message
	}
	if len(body) > historyResponseLimit {
		body = body[:historyResponseLimit] + "\n…"
	}
	entry := store.HistoryEntry{
		ID:         uuid.NewString(),
		SourceID:   req.SourceID,
		Method:     req.Method,
		Kind:       kind,
		ServerID:   req.ServerID,
		Address:    req.Address,
		TLS:        req.TLS,
		Metadata:   req.Metadata,
		Body:       req.Body,
		Code:       res.Code,
		DurationMs: res.DurationMs,
		Response:   body,
		At:         time.Now().UnixMilli(),
	}
	_ = a.store.Update(func(s *store.State) error {
		s.History = append([]store.HistoryEntry{entry}, s.History...)
		if limit := s.Settings.HistoryLimit; limit > 0 && len(s.History) > limit {
			s.History = s.History[:limit]
		}
		return nil
	})
	if a.ctx != nil {
		wruntime.EventsEmit(a.ctx, "history:changed")
	}
}

func (a *App) History() []store.HistoryEntry { return nonNil(a.store.Snapshot().History) }

func (a *App) ClearHistory() error {
	return a.store.Update(func(s *store.State) error {
		s.History = nil
		return nil
	})
}

func (a *App) DeleteHistoryEntry(id string) error {
	return a.store.Update(func(s *store.State) error {
		out := s.History[:0]
		for _, h := range s.History {
			if h.ID != id {
				out = append(out, h)
			}
		}
		s.History = out
		return nil
	})
}

// ---------------------------------------------------------------------------
// Environments

func (a *App) SaveEnvironment(env store.Environment) (store.Environment, error) {
	env.Name = strings.TrimSpace(env.Name)
	if env.Name == "" {
		return env, errors.New("environment name is required")
	}
	if env.ID == "" {
		env.ID = uuid.NewString()
	}
	env.Variables = nonNil(env.Variables)
	err := a.store.Update(func(s *store.State) error {
		for i := range s.Environments {
			if s.Environments[i].ID == env.ID {
				s.Environments[i] = env
				return nil
			}
		}
		s.Environments = append(s.Environments, env)
		if s.ActiveEnvironmentID == "" {
			s.ActiveEnvironmentID = env.ID
		}
		return nil
	})
	return env, err
}

func (a *App) DeleteEnvironment(id string) error {
	return a.store.Update(func(s *store.State) error {
		out := s.Environments[:0]
		for _, e := range s.Environments {
			if e.ID != id {
				out = append(out, e)
			}
		}
		s.Environments = out
		if s.ActiveEnvironmentID == id {
			s.ActiveEnvironmentID = ""
		}
		return nil
	})
}

func (a *App) SetActiveEnvironment(id string) error {
	return a.store.Update(func(s *store.State) error {
		s.ActiveEnvironmentID = id
		return nil
	})
}

// activeVars returns the variables of the given environment, or the active one when id is
// empty.
func (a *App) activeVars(id string) map[string]string {
	if id == "" {
		id = a.store.Snapshot().ActiveEnvironmentID
	}
	out := map[string]string{}
	if env, ok := a.store.Environment(id); ok {
		for _, v := range env.Variables {
			if v.Enabled && strings.TrimSpace(v.Key) != "" {
				out[strings.TrimSpace(v.Key)] = v.Value
			}
		}
	}
	return out
}

// ---------------------------------------------------------------------------
// Collections

func (a *App) SaveCollection(c store.Collection) (store.Collection, error) {
	c.Name = strings.TrimSpace(c.Name)
	if c.Name == "" {
		return c, errors.New("collection name is required")
	}
	if c.ID == "" {
		c.ID = uuid.NewString()
		c.CreatedAt = time.Now().UnixMilli()
	}
	c.Requests = nonNil(c.Requests)
	err := a.store.Update(func(s *store.State) error {
		for i := range s.Collections {
			if s.Collections[i].ID == c.ID {
				s.Collections[i].Name = c.Name
				c = s.Collections[i]
				return nil
			}
		}
		s.Collections = append(s.Collections, c)
		return nil
	})
	return c, err
}

func (a *App) DeleteCollection(id string) error {
	return a.store.Update(func(s *store.State) error {
		out := s.Collections[:0]
		for _, c := range s.Collections {
			if c.ID != id {
				out = append(out, c)
			}
		}
		s.Collections = out
		return nil
	})
}

func (a *App) SaveRequest(collectionID string, req store.SavedRequest) (store.SavedRequest, error) {
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		req.Name = req.Method
	}
	if req.ID == "" {
		req.ID = uuid.NewString()
	}
	req.UpdatedAt = time.Now().UnixMilli()
	err := a.store.Update(func(s *store.State) error {
		for i := range s.Collections {
			if s.Collections[i].ID != collectionID {
				continue
			}
			for j := range s.Collections[i].Requests {
				if s.Collections[i].Requests[j].ID == req.ID {
					s.Collections[i].Requests[j] = req
					return nil
				}
			}
			s.Collections[i].Requests = append(s.Collections[i].Requests, req)
			return nil
		}
		return errors.New("collection not found")
	})
	return req, err
}

func (a *App) DeleteRequest(collectionID, requestID string) error {
	return a.store.Update(func(s *store.State) error {
		for i := range s.Collections {
			if s.Collections[i].ID != collectionID {
				continue
			}
			out := s.Collections[i].Requests[:0]
			for _, r := range s.Collections[i].Requests {
				if r.ID != requestID {
					out = append(out, r)
				}
			}
			s.Collections[i].Requests = out
		}
		return nil
	})
}

// ---------------------------------------------------------------------------
// Export

// GrpcurlCommand renders the request as a grpcurl command line.
func (a *App) GrpcurlCommand(req invoke.Request) string {
	if resolved, err := a.resolveServer(req); err == nil {
		req = resolved
	}
	env := a.activeVars(req.EnvironmentID)
	var parts []string
	parts = append(parts, "grpcurl")
	switch req.TLS.Mode {
	case "", "plaintext":
		parts = append(parts, "-plaintext")
	case "insecure":
		parts = append(parts, "-insecure")
	}
	if req.TLS.CACert != "" {
		parts = append(parts, "-cacert", shellQuote(req.TLS.CACert))
	}
	if req.TLS.Mode == "mtls" {
		parts = append(parts, "-cert", shellQuote(req.TLS.ClientCert), "-key", shellQuote(req.TLS.ClientKey))
	}
	if req.TLS.ServerName != "" {
		parts = append(parts, "-servername", shellQuote(req.TLS.ServerName))
	}
	if src, ok := a.store.Source(req.SourceID); ok {
		switch src.Kind {
		case "files", "url":
			for _, ip := range src.ImportPaths {
				parts = append(parts, "-import-path", shellQuote(ip))
			}
			paths := src.Paths
			if src.Kind == "url" {
				paths = nil
				for _, u := range src.URLs {
					paths = append(paths, filepath.Base(u))
				}
			}
			for _, p := range paths {
				parts = append(parts, "-import-path", shellQuote(filepath.Dir(p)), "-proto", shellQuote(filepath.Base(p)))
			}
		case "folder":
			parts = append(parts, "-import-path", shellQuote(src.Paths[0]))
			if l, err := a.source(src.ID); err == nil {
				for _, f := range l.set.FileNames {
					parts = append(parts, "-proto", shellQuote(f))
				}
			}
		}
	}
	for _, m := range req.Metadata {
		if m.Enabled && strings.TrimSpace(m.Key) != "" {
			parts = append(parts, "-H", shellQuote(expand(m.Key, env)+": "+expand(m.Value, env)))
		}
	}
	if req.TimeoutMs > 0 {
		parts = append(parts, "-max-time", fmt.Sprintf("%g", float64(req.TimeoutMs)/1000))
	}
	body := strings.TrimSpace(expand(req.Body, env))
	if body != "" {
		parts = append(parts, "-d", shellQuote(body))
	}
	target, _, _ := invoke.NormalizeAddress(expand(req.Address, env))
	svc, method, _ := protoset.SplitMethod(req.Method)
	parts = append(parts, shellQuote(target), svc+"/"+method)
	return strings.Join(parts, " ")
}

// ---------------------------------------------------------------------------
// Servers

func (a *App) SaveServer(srv store.Server) (store.Server, error) {
	srv.Name = strings.TrimSpace(srv.Name)
	srv.Address = strings.TrimSpace(srv.Address)
	if srv.Name == "" {
		return srv, errors.New("server name is required")
	}
	if srv.Address == "" {
		return srv, errors.New("server address is required")
	}
	if srv.TLS.Mode == "" {
		srv.TLS.Mode = "plaintext"
	}
	err := a.store.Update(func(s *store.State) error {
		if srv.ID == "" {
			srv.ID = uuid.NewString()
			if srv.Color == "" {
				srv.Color = sourceColors[len(s.Servers)%len(sourceColors)]
			}
			s.Servers = append(s.Servers, srv)
			return nil
		}
		for i := range s.Servers {
			if s.Servers[i].ID == srv.ID {
				s.Servers[i] = srv
				return nil
			}
		}
		return errors.New("server not found")
	})
	return srv, err
}

func (a *App) DeleteServer(id string) error {
	return a.store.Update(func(s *store.State) error {
		out := s.Servers[:0]
		for _, srv := range s.Servers {
			if srv.ID != id {
				out = append(out, srv)
			}
		}
		s.Servers = out
		return nil
	})
}

// resolveServer fills the address and TLS settings from the chosen saved server.
func (a *App) resolveServer(req invoke.Request) (invoke.Request, error) {
	if req.ServerID == "" {
		return req, nil
	}
	srv, ok := a.store.Server(req.ServerID)
	if !ok {
		return req, errors.New("the selected server no longer exists; pick another one")
	}
	req.Address = srv.Address
	req.TLS = srv.TLS
	return req, nil
}

// ---------------------------------------------------------------------------
// Watching proto files

const watchInterval = 1500 * time.Millisecond

// SourceReloaded tells the UI a source was recompiled because its files changed.
type SourceReloaded struct {
	SourceID string `json:"sourceId"`
	Name     string `json:"name"`
	State    string `json:"state"`
	Error    string `json:"error"`
}

// watch reloads file and folder sources whenever their proto files change on disk, so
// requests always use the latest definitions without picking the files again.
func (a *App) watch(ctx context.Context) {
	ticker := time.NewTicker(watchInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		a.mu.Lock()
		var stale []string
		for id, l := range a.loaded {
			if a.isStaleLocked(id, l) {
				stale = append(stale, id)
			}
		}
		a.mu.Unlock()
		for _, id := range stale {
			a.reload(id)
		}
	}
}

func (a *App) reload(id string) {
	src, ok := a.store.Source(id)
	if !ok {
		return
	}
	st := a.LoadSource(id, true)
	a.log.Info("Proto files changed, source reloaded", "source", src.Name, "state", st.State)
	if a.ctx != nil {
		wruntime.EventsEmit(a.ctx, "source:reloaded", SourceReloaded{
			SourceID: id, Name: src.Name, State: st.State, Error: st.Error,
		})
	}
}

func (a *App) isStale(id string, l *loadedSource) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.isStaleLocked(id, l)
}

func (a *App) isStaleLocked(id string, l *loadedSource) bool {
	if l.fingerprint == "" || l.status.State == "loading" {
		return false
	}
	src, ok := a.store.Source(id)
	if !ok {
		return false
	}
	var disk []string
	if l.set != nil {
		disk = l.set.DiskFiles
	}
	return fingerprintOf(src, disk) != l.fingerprint
}

// fingerprintOf summarises the size and modification time of every file a source reads,
// imports included. A folder source also notices files being added or removed.
func fingerprintOf(src store.Source, diskFiles []string) string {
	var files []string
	switch src.Kind {
	case "files":
		files = append(files, src.Paths...)
	case "folder":
		if len(src.Paths) > 0 {
			files = protoset.ProtoFilesIn(src.Paths[0])
		}
	default:
		return ""
	}
	seen := map[string]bool{}
	var b strings.Builder
	for _, f := range append(files, diskFiles...) {
		if seen[f] {
			continue
		}
		seen[f] = true
		if info, err := os.Stat(f); err == nil {
			fmt.Fprintf(&b, "%s|%d|%d;", f, info.Size(), info.ModTime().UnixNano())
		} else {
			fmt.Fprintf(&b, "%s|missing;", f)
		}
	}
	return b.String()
}

// ---------------------------------------------------------------------------
// helpers

func expand(s string, env map[string]string) string {
	return strings.TrimSpace(vars.Expand(s, env))
}

func shellQuote(s string) string {
	if s != "" && !strings.ContainsAny(s, " \t\n'\"\\$`!*?[]{}()<>|&;#~") {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

func leadingComment(d protoreflect.Descriptor) string {
	loc := d.ParentFile().SourceLocations().ByDescriptor(d)
	c := strings.TrimSpace(loc.LeadingComments)
	if c == "" {
		c = strings.TrimSpace(loc.TrailingComments)
	}
	return c
}

func isDeprecated(md protoreflect.MethodDescriptor) bool {
	if o, ok := md.Options().(interface{ GetDeprecated() bool }); ok {
		return o.GetDeprecated()
	}
	return false
}

func contains(list []string, item string) bool {
	for _, v := range list {
		if v == item {
			return true
		}
	}
	return false
}

// nonNil keeps JSON arrays from going over the bridge as null.
func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
