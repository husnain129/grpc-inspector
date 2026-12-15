package protoset

import (
	"context"
	"fmt"
	"strings"

	"github.com/jhump/protoreflect/desc"
	"github.com/jhump/protoreflect/grpcreflect"
	"google.golang.org/grpc"
	"google.golang.org/protobuf/reflect/protoreflect"
)

// FromReflection reads every service a server exposes through gRPC server reflection.
func FromReflection(ctx context.Context, conn grpc.ClientConnInterface) (*Set, error) {
	client := grpcreflect.NewClientAuto(ctx, conn)
	defer client.Reset()

	names, err := client.ListServices()
	if err != nil {
		return nil, fmt.Errorf("server reflection: %w", err)
	}
	var (
		roots    []protoreflect.FileDescriptor
		warnings []string
		seen     = map[string]bool{}
	)
	for _, name := range names {
		if strings.HasPrefix(name, "grpc.reflection.") {
			continue
		}
		fd, err := client.FileContainingSymbol(name)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("%s: %v", name, err))
			continue
		}
		collect(fd, seen, &roots)
	}
	if len(roots) == 0 {
		if len(warnings) > 0 {
			return nil, fmt.Errorf("server reflection returned no usable services: %s", strings.Join(warnings, "; "))
		}
		return nil, fmt.Errorf("server exposes no services through reflection")
	}
	return newSet(roots, warnings)
}

func collect(fd *desc.FileDescriptor, seen map[string]bool, out *[]protoreflect.FileDescriptor) {
	if fd == nil || seen[fd.GetName()] {
		return
	}
	seen[fd.GetName()] = true
	*out = append(*out, fd.UnwrapFile())
}
