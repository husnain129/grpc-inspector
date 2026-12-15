// Package vars expands {{name}} placeholders from an environment, plus a few built-ins:
// {{$uuid}}, {{$timestamp}} (unix seconds), {{$timestampMs}}, {{$isoTimestamp}} and
// {{$randomInt}}.
package vars

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

var placeholder = regexp.MustCompile(`\{\{\s*([$A-Za-z0-9_.\-]+)\s*\}\}`)

// Expand replaces placeholders it knows and leaves the rest untouched.
func Expand(s string, values map[string]string) string {
	if !strings.Contains(s, "{{") {
		return s
	}
	return placeholder.ReplaceAllStringFunc(s, func(match string) string {
		name := placeholder.FindStringSubmatch(match)[1]
		if strings.HasPrefix(name, "$") {
			if v, ok := builtin(name); ok {
				return v
			}
			return match
		}
		if v, ok := values[name]; ok {
			return v
		}
		return match
	})
}

// Unresolved lists placeholders in s that Expand would leave untouched.
func Unresolved(s string, values map[string]string) []string {
	var out []string
	for _, m := range placeholder.FindAllStringSubmatch(s, -1) {
		name := m[1]
		if strings.HasPrefix(name, "$") {
			if _, ok := builtin(name); ok {
				continue
			}
		} else if _, ok := values[name]; ok {
			continue
		}
		out = append(out, name)
	}
	return out
}

func builtin(name string) (string, bool) {
	now := time.Now()
	switch name {
	case "$uuid":
		return uuid.NewString(), true
	case "$timestamp":
		return fmt.Sprint(now.Unix()), true
	case "$timestampMs":
		return fmt.Sprint(now.UnixMilli()), true
	case "$isoTimestamp":
		return now.UTC().Format(time.RFC3339), true
	case "$randomInt":
		n, _ := rand.Int(rand.Reader, big.NewInt(1000))
		return n.String(), true
	}
	return "", false
}
