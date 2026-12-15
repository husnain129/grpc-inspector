// Package protoset turns proto sources (files on disk, downloaded files or a server's
// reflection service) into descriptors that can build and read messages at runtime.
package protoset

import (
	"fmt"
	"sort"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"
)

// Set is a loaded group of proto files.
type Set struct {
	Files    *protoregistry.Files
	Types    *dynamicpb.Types
	Services []protoreflect.ServiceDescriptor
	// FileNames are the files that were asked for, not their imports.
	FileNames []string
	// Warnings are non-fatal problems, such as one file in a folder failing to compile.
	Warnings []string
	// DiskFiles are the files on disk the set was built from, imports included, so a change
	// to any of them can trigger a reload. Empty for reflection.
	DiskFiles []string
}

func newSet(roots []protoreflect.FileDescriptor, warnings []string) (*Set, error) {
	files := &protoregistry.Files{}
	var register func(fd protoreflect.FileDescriptor) error
	register = func(fd protoreflect.FileDescriptor) error {
		if _, err := files.FindFileByPath(fd.Path()); err == nil {
			return nil
		}
		imports := fd.Imports()
		for i := 0; i < imports.Len(); i++ {
			if err := register(imports.Get(i).FileDescriptor); err != nil {
				return err
			}
		}
		if err := files.RegisterFile(fd); err != nil {
			return fmt.Errorf("register %s: %w", fd.Path(), err)
		}
		return nil
	}

	set := &Set{Files: files, Warnings: warnings}
	seenSvc := map[protoreflect.FullName]bool{}
	for _, fd := range roots {
		if fd == nil {
			continue
		}
		if err := register(fd); err != nil {
			// A conflicting definition (same symbol in two files) skips that file only.
			set.Warnings = append(set.Warnings, err.Error())
			continue
		}
		set.FileNames = append(set.FileNames, fd.Path())
		svcs := fd.Services()
		for i := 0; i < svcs.Len(); i++ {
			sd := svcs.Get(i)
			if seenSvc[sd.FullName()] {
				continue
			}
			seenSvc[sd.FullName()] = true
			set.Services = append(set.Services, sd)
		}
	}
	sort.Slice(set.Services, func(i, j int) bool {
		return set.Services[i].FullName() < set.Services[j].FullName()
	})
	sort.Strings(set.FileNames)
	set.Types = dynamicpb.NewTypes(files)
	return set, nil
}

// Method finds a method by its full gRPC name, "/pkg.Service/Method" or "pkg.Service.Method".
func (s *Set) Method(name string) (protoreflect.MethodDescriptor, error) {
	svcName, methodName, err := SplitMethod(name)
	if err != nil {
		return nil, err
	}
	d, err := s.Files.FindDescriptorByName(protoreflect.FullName(svcName))
	if err != nil {
		return nil, fmt.Errorf("service %q not found", svcName)
	}
	sd, ok := d.(protoreflect.ServiceDescriptor)
	if !ok {
		return nil, fmt.Errorf("%q is not a service", svcName)
	}
	md := sd.Methods().ByName(protoreflect.Name(methodName))
	if md == nil {
		return nil, fmt.Errorf("method %q not found on %s", methodName, svcName)
	}
	return md, nil
}

// Message finds a message type by full name.
func (s *Set) Message(name string) (protoreflect.MessageDescriptor, error) {
	d, err := s.Files.FindDescriptorByName(protoreflect.FullName(strings.TrimPrefix(name, ".")))
	if err != nil {
		return nil, fmt.Errorf("message %q not found", name)
	}
	md, ok := d.(protoreflect.MessageDescriptor)
	if !ok {
		return nil, fmt.Errorf("%q is not a message", name)
	}
	return md, nil
}

// SplitMethod accepts "/pkg.Svc/Method", "pkg.Svc/Method" or "pkg.Svc.Method".
func SplitMethod(name string) (service, method string, err error) {
	name = strings.TrimPrefix(strings.TrimSpace(name), "/")
	if i := strings.LastIndex(name, "/"); i > 0 {
		return name[:i], name[i+1:], nil
	}
	if i := strings.LastIndex(name, "."); i > 0 {
		return name[:i], name[i+1:], nil
	}
	return "", "", fmt.Errorf("invalid method name %q", name)
}

// FullMethod is the path gRPC sends on the wire.
func FullMethod(md protoreflect.MethodDescriptor) string {
	return "/" + string(md.Parent().FullName()) + "/" + string(md.Name())
}

// MethodKind names the streaming shape of a method.
func MethodKind(md protoreflect.MethodDescriptor) string {
	switch {
	case md.IsStreamingClient() && md.IsStreamingServer():
		return "bidi"
	case md.IsStreamingClient():
		return "client"
	case md.IsStreamingServer():
		return "server"
	default:
		return "unary"
	}
}
