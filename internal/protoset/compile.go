package protoset

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/bufbuild/protocompile"
	"github.com/bufbuild/protocompile/reporter"
	"google.golang.org/protobuf/reflect/protoreflect"
)

// skipDirs are never searched for proto files inside a folder source.
var skipDirs = map[string]bool{"node_modules": true, ".git": true, "dist": true, "build": true}

// CompileFiles compiles proto files given by absolute path. Each file is named relative to
// the first import path that contains it; the file's own folder is always an import path.
func CompileFiles(ctx context.Context, paths, importPaths []string) (*Set, error) {
	if len(paths) == 0 {
		return nil, errors.New("no proto files selected")
	}
	roots := cleanAll(importPaths)
	for _, p := range paths {
		roots = appendUnique(roots, filepath.Dir(filepath.Clean(p)))
	}
	var names []string
	for _, p := range paths {
		abs := filepath.Clean(p)
		if _, err := os.Stat(abs); err != nil {
			return nil, fmt.Errorf("proto file %s: %w", abs, err)
		}
		names = appendUnique(names, relativeTo(abs, roots))
	}
	return compile(ctx, roots, names)
}

// CompileFolder compiles every .proto file under root.
func CompileFolder(ctx context.Context, root string, importPaths []string) (*Set, error) {
	root = filepath.Clean(root)
	var names []string
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if path != root && (strings.HasPrefix(d.Name(), ".") || skipDirs[d.Name()]) {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasSuffix(d.Name(), ".proto") {
			rel, _ := filepath.Rel(root, path)
			names = append(names, filepath.ToSlash(rel))
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("scan %s: %w", root, err)
	}
	if len(names) == 0 {
		return nil, fmt.Errorf("no .proto files found in %s", root)
	}
	sort.Strings(names)
	roots := appendUnique([]string{root}, cleanAll(importPaths)...)
	return compile(ctx, roots, names)
}

func compile(ctx context.Context, importPaths, names []string) (*Set, error) {
	var problems []string
	rep := reporter.NewReporter(
		func(err reporter.ErrorWithPos) error {
			problems = append(problems, err.Error())
			return nil // keep going so one broken file does not hide the rest
		},
		nil,
	)
	c := protocompile.Compiler{
		Resolver: protocompile.WithStandardImports(&protocompile.SourceResolver{
			ImportPaths: importPaths,
		}),
		SourceInfoMode: protocompile.SourceInfoStandard,
		Reporter:       rep,
	}
	files, err := c.Compile(ctx, names...)
	var roots []protoreflect.FileDescriptor
	for _, f := range files {
		if f != nil {
			roots = append(roots, f)
		}
	}
	if len(roots) == 0 {
		if len(problems) > 0 {
			return nil, errors.New(strings.Join(problems, "\n"))
		}
		if err != nil {
			return nil, err
		}
		return nil, errors.New("nothing compiled")
	}
	set, err := newSet(roots, problems)
	if err != nil {
		return nil, err
	}
	set.DiskFiles = onDisk(set, importPaths)
	return set, nil
}

// onDisk finds where each file of the set lives under the import paths. Standard imports
// (google/protobuf/*) that are not on disk are skipped.
func onDisk(set *Set, importPaths []string) []string {
	var out []string
	set.Files.RangeFiles(func(fd protoreflect.FileDescriptor) bool {
		for _, root := range importPaths {
			p := filepath.Join(root, filepath.FromSlash(fd.Path()))
			if _, err := os.Stat(p); err == nil {
				out = append(out, p)
				break
			}
		}
		return true
	})
	sort.Strings(out)
	return out
}

// ProtoFilesIn lists the .proto files under root, skipping hidden and build folders.
func ProtoFilesIn(root string) []string {
	var out []string
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if path != root && (strings.HasPrefix(d.Name(), ".") || skipDirs[d.Name()]) {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasSuffix(d.Name(), ".proto") {
			out = append(out, path)
		}
		return nil
	})
	return out
}

func relativeTo(abs string, roots []string) string {
	for _, root := range roots {
		if rel, err := filepath.Rel(root, abs); err == nil && !strings.HasPrefix(rel, "..") {
			return filepath.ToSlash(rel)
		}
	}
	return filepath.Base(abs)
}

func cleanAll(paths []string) []string {
	var out []string
	for _, p := range paths {
		if p = strings.TrimSpace(p); p != "" {
			out = appendUnique(out, filepath.Clean(p))
		}
	}
	return out
}

func appendUnique(list []string, items ...string) []string {
	for _, item := range items {
		found := false
		for _, existing := range list {
			if existing == item {
				found = true
				break
			}
		}
		if !found {
			list = append(list, item)
		}
	}
	return list
}
