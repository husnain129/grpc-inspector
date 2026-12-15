// Package invoke dials gRPC servers and calls methods with dynamic messages.
package invoke

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/connectivity"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/credentials/insecure"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"

	"grpc-inspector/internal/store"
)

// Pool keeps one client connection per target and security setting.
type Pool struct {
	mu    sync.Mutex
	conns map[string]*grpc.ClientConn
	// maxMsgBytes bounds a single message in either direction.
	maxMsgBytes int
}

func NewPool(maxMsgBytes int) *Pool {
	return &Pool{conns: map[string]*grpc.ClientConn{}, maxMsgBytes: maxMsgBytes}
}

// NormalizeAddress strips URL schemes and reports whether the scheme asked for TLS.
func NormalizeAddress(addr string) (target string, wantsTLS bool, err error) {
	addr = strings.TrimSpace(addr)
	if addr == "" {
		return "", false, errors.New("server address is empty")
	}
	lower := strings.ToLower(addr)
	switch {
	case strings.HasPrefix(lower, "https://"), strings.HasPrefix(lower, "grpcs://"):
		wantsTLS = true
		addr = addr[strings.Index(addr, "://")+3:]
	case strings.HasPrefix(lower, "http://"), strings.HasPrefix(lower, "grpc://"):
		addr = addr[strings.Index(addr, "://")+3:]
	}
	addr = strings.TrimSuffix(addr, "/")
	if !strings.Contains(addr, ":") && !strings.HasPrefix(addr, "unix") {
		if wantsTLS {
			addr += ":443"
		} else {
			addr += ":80"
		}
	}
	return addr, wantsTLS, nil
}

func (p *Pool) Get(address string, cfg store.TLSConfig) (*grpc.ClientConn, string, error) {
	target, wantsTLS, err := NormalizeAddress(address)
	if err != nil {
		return nil, "", err
	}
	if wantsTLS && (cfg.Mode == "" || cfg.Mode == "plaintext") {
		cfg.Mode = "tls"
	}
	key := strings.Join([]string{target, cfg.Mode, cfg.CACert, cfg.ClientCert, cfg.ClientKey, cfg.ServerName}, "|")

	p.mu.Lock()
	defer p.mu.Unlock()
	if conn, ok := p.conns[key]; ok {
		if conn.GetState() != connectivity.Shutdown {
			return conn, target, nil
		}
		delete(p.conns, key)
	}
	creds, err := transportCredentials(cfg)
	if err != nil {
		return nil, target, err
	}
	conn, err := grpc.NewClient(target,
		grpc.WithTransportCredentials(creds),
		grpc.WithDefaultCallOptions(
			grpc.MaxCallRecvMsgSize(p.maxMsgBytes),
			grpc.MaxCallSendMsgSize(p.maxMsgBytes),
		),
		grpc.WithUserAgent("grpc-inspector/1.0"),
	)
	if err != nil {
		return nil, target, fmt.Errorf("dial %s: %w", target, err)
	}
	p.conns[key] = conn
	return conn, target, nil
}

// CloseAll drops every cached connection, e.g. after certificates changed on disk.
func (p *Pool) CloseAll() {
	p.mu.Lock()
	defer p.mu.Unlock()
	for key, conn := range p.conns {
		_ = conn.Close()
		delete(p.conns, key)
	}
}

func transportCredentials(cfg store.TLSConfig) (credentials.TransportCredentials, error) {
	switch cfg.Mode {
	case "", "plaintext":
		return insecure.NewCredentials(), nil
	case "insecure":
		return credentials.NewTLS(&tls.Config{InsecureSkipVerify: true, ServerName: cfg.ServerName}), nil //nolint:gosec // the user asked for it
	case "tls", "mtls":
		tc := &tls.Config{ServerName: cfg.ServerName, MinVersion: tls.VersionTLS12}
		if cfg.CACert != "" {
			pem, err := os.ReadFile(cfg.CACert)
			if err != nil {
				return nil, fmt.Errorf("read CA certificate: %w", err)
			}
			pool := x509.NewCertPool()
			if !pool.AppendCertsFromPEM(pem) {
				return nil, errors.New("CA certificate file holds no PEM certificates")
			}
			tc.RootCAs = pool
		}
		if cfg.Mode == "mtls" {
			if cfg.ClientCert == "" || cfg.ClientKey == "" {
				return nil, errors.New("mTLS needs a client certificate and key")
			}
			cert, err := tls.LoadX509KeyPair(cfg.ClientCert, cfg.ClientKey)
			if err != nil {
				return nil, fmt.Errorf("load client certificate: %w", err)
			}
			tc.Certificates = []tls.Certificate{cert}
		}
		return credentials.NewTLS(tc), nil
	}
	return nil, fmt.Errorf("unknown TLS mode %q", cfg.Mode)
}

// ConnectionReport is the outcome of TestConnection.
type ConnectionReport struct {
	Target    string  `json:"target"`
	State     string  `json:"state"`
	LatencyMs float64 `json:"latencyMs"`
	Health    string  `json:"health"` // SERVING, NOT_SERVING, UNIMPLEMENTED, or an error
	Error     string  `json:"error"`
}

// Test waits for the connection to become ready and asks the standard health service.
func (p *Pool) Test(ctx context.Context, address string, cfg store.TLSConfig) ConnectionReport {
	start := time.Now()
	conn, target, err := p.Get(address, cfg)
	report := ConnectionReport{Target: target}
	if err != nil {
		report.State = "FAILED"
		report.Error = err.Error()
		return report
	}
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	conn.Connect()
	for {
		st := conn.GetState()
		if st == connectivity.Ready {
			break
		}
		if !conn.WaitForStateChange(ctx, st) {
			report.State = conn.GetState().String()
			report.Error = "server did not become ready within 6s (" + report.State + ")"
			return report
		}
	}
	report.State = connectivity.Ready.String()
	report.LatencyMs = float64(time.Since(start).Microseconds()) / 1000

	resp, err := healthpb.NewHealthClient(conn).Check(ctx, &healthpb.HealthCheckRequest{})
	if err != nil {
		if s, ok := statusOf(err); ok {
			report.Health = s
		} else {
			report.Health = err.Error()
		}
		return report
	}
	report.Health = resp.GetStatus().String()
	return report
}
