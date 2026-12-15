package store

// TLSConfig describes how a connection is secured.
// Mode is one of "plaintext", "tls", "insecure" (TLS without verification) or "mtls".
type TLSConfig struct {
	Mode       string `json:"mode"`
	CACert     string `json:"caCert"`
	ClientCert string `json:"clientCert"`
	ClientKey  string `json:"clientKey"`
	ServerName string `json:"serverName"`
}

// Source is a place proto definitions come from.
// Kind is one of "files", "folder", "url" or "reflection".
type Source struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind"`
	// files: proto file paths, read again whenever they change; folder: the root folder
	Paths       []string  `json:"paths"`
	ImportPaths []string  `json:"importPaths"` // extra roots for resolving imports
	URLs        []string  `json:"urls"`        // url: remote .proto files
	Address     string    `json:"address"`     // default target, and the reflection server
	TLS         TLSConfig `json:"tls"`
	Color       string    `json:"color"`
	CreatedAt   int64     `json:"createdAt"`
	UpdatedAt   int64     `json:"updatedAt"`
}

// Server is a named target, such as "Local" on localhost:50051 or "Develop" on a deployed
// host, chosen per request.
type Server struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Address string    `json:"address"`
	TLS     TLSConfig `json:"tls"`
	Color   string    `json:"color"`
}

type Variable struct {
	Key     string `json:"key"`
	Value   string `json:"value"`
	Secret  bool   `json:"secret"`
	Enabled bool   `json:"enabled"`
}

type Environment struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Color     string     `json:"color"`
	Variables []Variable `json:"variables"`
}

type MetadataEntry struct {
	Key     string `json:"key"`
	Value   string `json:"value"`
	Enabled bool   `json:"enabled"`
}

// SavedRequest is a request kept in a collection.
type SavedRequest struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	SourceID  string          `json:"sourceId"`
	Method    string          `json:"method"`   // /pkg.Service/Method
	ServerID  string          `json:"serverId"` // set: address and TLS come from the server
	Address   string          `json:"address"`
	TLS       TLSConfig       `json:"tls"`
	Metadata  []MetadataEntry `json:"metadata"`
	Body      string          `json:"body"`
	TimeoutMs int64           `json:"timeoutMs"`
	UpdatedAt int64           `json:"updatedAt"`
}

type Collection struct {
	ID        string         `json:"id"`
	Name      string         `json:"name"`
	Requests  []SavedRequest `json:"requests"`
	CreatedAt int64          `json:"createdAt"`
}

type HistoryEntry struct {
	ID         string          `json:"id"`
	SourceID   string          `json:"sourceId"`
	Method     string          `json:"method"`
	Kind       string          `json:"kind"`
	ServerID   string          `json:"serverId"`
	Address    string          `json:"address"`
	TLS        TLSConfig       `json:"tls"`
	Metadata   []MetadataEntry `json:"metadata"`
	Body       string          `json:"body"`
	Code       string          `json:"code"`
	DurationMs float64         `json:"durationMs"`
	Response   string          `json:"response"` // truncated
	At         int64           `json:"at"`
}

type Settings struct {
	DefaultTimeoutMs int64 `json:"defaultTimeoutMs"`
	HistoryLimit     int   `json:"historyLimit"`
	EmitDefaults     bool  `json:"emitDefaults"`  // show zero-valued fields in responses
	UseProtoNames    bool  `json:"useProtoNames"` // snake_case instead of lowerCamel in JSON
	MaxMessageMB     int   `json:"maxMessageMB"`
}

type State struct {
	Sources             []Source       `json:"sources"`
	Servers             []Server       `json:"servers"`
	Environments        []Environment  `json:"environments"`
	ActiveEnvironmentID string         `json:"activeEnvironmentId"`
	Collections         []Collection   `json:"collections"`
	History             []HistoryEntry `json:"history"`
	Settings            Settings       `json:"settings"`
}

func DefaultSettings() Settings {
	return Settings{
		DefaultTimeoutMs: 30000,
		HistoryLimit:     300,
		EmitDefaults:     true,
		UseProtoNames:    false,
		MaxMessageMB:     64,
	}
}
