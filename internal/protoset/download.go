package protoset

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

var httpClient = &http.Client{Timeout: 30 * time.Second}

// RawURL turns GitHub and GitLab "blob" page links into links to the raw file.
func RawURL(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return raw
	}
	switch u.Host {
	case "github.com":
		// /owner/repo/blob/ref/path -> raw.githubusercontent.com/owner/repo/ref/path
		parts := strings.SplitN(strings.TrimPrefix(u.Path, "/"), "/", 4)
		if len(parts) == 4 && parts[2] == "blob" {
			return "https://raw.githubusercontent.com/" + parts[0] + "/" + parts[1] + "/" + parts[3]
		}
	case "gitlab.com":
		if strings.Contains(u.Path, "/-/blob/") {
			u.Path = strings.Replace(u.Path, "/-/blob/", "/-/raw/", 1)
			return u.String()
		}
	}
	return u.String()
}

// Download fetches each URL into dir and returns the local paths.
func Download(ctx context.Context, urls []string, dir string) ([]string, error) {
	if len(urls) == 0 {
		return nil, fmt.Errorf("no URLs given")
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	var paths []string
	for _, raw := range urls {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		target := RawURL(raw)
		u, err := url.Parse(target)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
			return nil, fmt.Errorf("invalid URL %q", raw)
		}
		name := path.Base(u.Path)
		if !strings.HasSuffix(name, ".proto") {
			name += ".proto"
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", "grpc-inspector")
		resp, err := httpClient.Do(req)
		if err != nil {
			return nil, fmt.Errorf("download %s: %w", raw, err)
		}
		body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
		resp.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("download %s: %w", raw, err)
		}
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("download %s: HTTP %d", raw, resp.StatusCode)
		}
		local := filepath.Join(dir, name)
		if err := os.WriteFile(local, body, 0o600); err != nil {
			return nil, err
		}
		paths = append(paths, local)
	}
	return paths, nil
}
