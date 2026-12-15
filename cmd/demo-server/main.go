// Command demo-server runs a small gRPC server for trying gRPC Inspector: one service with a
// unary, a server-streaming, a client-streaming and a bidirectional method, plus health and
// server reflection. It is built from the .proto files next to it at startup.
//
//	go run ./cmd/demo-server            # listens on localhost:50051
//	go run ./cmd/demo-server -addr :9000
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net"
	"path/filepath"
	"runtime"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/reflection"
	reflectionpb "google.golang.org/grpc/reflection/grpc_reflection_v1"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"

	"grpc-inspector/internal/protoset"
)

func main() {
	addr := flag.String("addr", "localhost:50051", "listen address")
	flag.Parse()

	_, self, _, _ := runtime.Caller(0)
	set, err := protoset.CompileFolder(context.Background(), filepath.Join(filepath.Dir(self), "proto"), nil)
	if err != nil {
		log.Fatal(err)
	}
	svc, err := set.Files.FindDescriptorByName("demo.inventory.v1.InventoryService")
	if err != nil {
		log.Fatal(err)
	}
	sd := svc.(protoreflect.ServiceDescriptor)

	srv := grpc.NewServer(grpc.UnknownServiceHandler(func(_ any, stream grpc.ServerStream) error {
		full, _ := grpc.MethodFromServerStream(stream)
		_ = stream.SetHeader(metadata.Pairs("x-demo-server", "grpc-inspector", "x-served-at", time.Now().Format(time.RFC3339)))
		md := sd.Methods().ByName(protoreflect.Name(filepath.Base(full)))
		if md == nil || filepath.Dir(full) != "/"+string(sd.FullName()) {
			return status.Errorf(codes.Unimplemented, "unknown method %s", full)
		}
		defer stream.SetTrailer(metadata.Pairs("x-handled-by", string(md.Name())))
		return handle(md, stream)
	}))
	healthpb.RegisterHealthServer(srv, health.NewServer())
	registerReflection(srv, set, sd)

	lis, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("demo gRPC server on %s (reflection on)\n", lis.Addr())
	log.Fatal(srv.Serve(lis))
}

func handle(md protoreflect.MethodDescriptor, stream grpc.ServerStream) error {
	in := func() (*dynamicpb.Message, error) {
		msg := dynamicpb.NewMessage(md.Input())
		return msg, stream.RecvMsg(msg)
	}
	out := func(json string) error {
		msg := dynamicpb.NewMessage(md.Output())
		if err := protojson.Unmarshal([]byte(json), msg); err != nil {
			return status.Error(codes.Internal, err.Error())
		}
		return stream.SendMsg(msg)
	}
	field := func(m *dynamicpb.Message, name string) protoreflect.Value {
		return m.Get(m.Descriptor().Fields().ByName(protoreflect.Name(name)))
	}

	switch md.Name() {
	case "GetProduct":
		req, err := in()
		if err != nil {
			return err
		}
		id := field(req, "id").String()
		if id == "missing" || id == "" {
			return status.Errorf(codes.NotFound, "product %q does not exist", id)
		}
		return out(fmt.Sprintf(`{"id": %q, "name": "Mechanical keyboard", "category": "CATEGORY_HARDWARE",
			"price": {"currency": "USD", "amountMinor": "12999"}, "stock": "42", "tags": ["keyboard", "usb-c"],
			"attributes": {"layout": "ANSI", "switch": "brown"}, "updatedAt": %q}`, id, time.Now().UTC().Format(time.RFC3339)))

	case "WatchPrices":
		req, err := in()
		if err != nil {
			return err
		}
		count, interval := field(req, "count").Int(), field(req, "interval_ms").Int()
		if count <= 0 {
			count = 5
		}
		if interval <= 0 {
			interval = 400
		}
		price := int64(12999)
		for i := int64(0); i < count; i++ {
			price += rand.Int63n(400) - 200
			if err := out(fmt.Sprintf(`{"id": %q, "price": {"currency": "USD", "amountMinor": "%d"}, "at": %q}`,
				field(req, "id").String(), price, time.Now().UTC().Format(time.RFC3339Nano))); err != nil {
				return err
			}
			select {
			case <-stream.Context().Done():
				return stream.Context().Err()
			case <-time.After(time.Duration(interval) * time.Millisecond):
			}
		}
		return nil

	case "AdjustStock":
		var n, net int64
		for {
			req, err := in()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				return err
			}
			n++
			net += field(req, "delta").Int()
		}
		return out(fmt.Sprintf(`{"adjustments": %d, "netChange": "%d"}`, n, net))

	case "Chat":
		for {
			req, err := in()
			if errors.Is(err, io.EOF) {
				return nil
			}
			if err != nil {
				return err
			}
			reply := proto.Clone(req).(*dynamicpb.Message)
			reply.Set(reply.Descriptor().Fields().ByName("text"), protoreflect.ValueOfString("echo: "+field(req, "text").String()))
			if err := stream.SendMsg(reply); err != nil {
				return err
			}
		}
	}
	return status.Errorf(codes.Unimplemented, "%s is not implemented", md.Name())
}

// registerReflection serves the demo files through server reflection, alongside the
// services registered the normal way (health).
func registerReflection(srv *grpc.Server, set *protoset.Set, sd protoreflect.ServiceDescriptor) {
	reflectionpb.RegisterServerReflectionServer(srv, reflection.NewServerV1(reflection.ServerOptions{
		Services:           services{srv, string(sd.FullName())},
		DescriptorResolver: resolver{set.Files},
	}))
}

// services lists the registered services plus the one served by the unknown-service handler.
type services struct {
	srv   *grpc.Server
	extra string
}

func (s services) GetServiceInfo() map[string]grpc.ServiceInfo {
	info := s.srv.GetServiceInfo()
	info[s.extra] = grpc.ServiceInfo{}
	return info
}

// resolver looks in the demo files first, then in the files compiled into the binary.
type resolver struct{ local *protoregistry.Files }

func (r resolver) FindFileByPath(path string) (protoreflect.FileDescriptor, error) {
	if fd, err := r.local.FindFileByPath(path); err == nil {
		return fd, nil
	}
	return protoregistry.GlobalFiles.FindFileByPath(path)
}

func (r resolver) FindDescriptorByName(name protoreflect.FullName) (protoreflect.Descriptor, error) {
	if d, err := r.local.FindDescriptorByName(name); err == nil {
		return d, nil
	}
	return protoregistry.GlobalFiles.FindDescriptorByName(name)
}
