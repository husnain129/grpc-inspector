package invoke

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"strings"
	"testing"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/reflection"
	"google.golang.org/protobuf/types/dynamicpb"

	"grpc-inspector/internal/protoset"
	"grpc-inspector/internal/schema"
	"grpc-inspector/internal/store"
)

// startServer runs a server with health, reflection and an echo handler for testdata/echo.proto.
func startServer(t *testing.T, set *protoset.Set) string {
	t.Helper()
	lis, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	md, err := set.Message("demo.echo.v1.EchoRequest")
	if err != nil {
		t.Fatal(err)
	}
	srv := grpc.NewServer(grpc.UnknownServiceHandler(func(_ any, stream grpc.ServerStream) error {
		for {
			msg := dynamicpb.NewMessage(md)
			if err := stream.RecvMsg(msg); err != nil {
				if errors.Is(err, io.EOF) {
					return nil
				}
				return err
			}
			if err := stream.SendMsg(msg); err != nil {
				return err
			}
		}
	}))
	healthpb.RegisterHealthServer(srv, health.NewServer())
	reflection.Register(srv)
	go func() { _ = srv.Serve(lis) }()
	t.Cleanup(srv.Stop)
	return lis.Addr().String()
}

func loadEcho(t *testing.T) *protoset.Set {
	t.Helper()
	set, err := protoset.CompileFiles(context.Background(), []string{"testdata/echo.proto"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	return set
}

func TestUnaryEchoFromCompiledProto(t *testing.T) {
	set := loadEcho(t)
	addr := startServer(t, set)
	pool := NewPool(4 << 20)
	defer pool.CloseAll()
	codec := NewCodec(set, store.DefaultSettings())

	body := `{"text": "hi {{name}}", "count": "3", "mood": "MOOD_HAPPY", "tags": ["a"], "scores": {"x": 1}, "sentAt": "2026-01-02T15:04:05Z", "user": "u1"}`
	p, err := Prepare(pool, set, codec, Request{Method: "/demo.echo.v1.EchoService/Say", Address: addr, Body: body},
		map[string]string{"name": "there"}, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	res := Unary(context.Background(), p, "r1")
	if !res.OK {
		t.Fatalf("call failed: %s %s", res.Code, res.Message)
	}
	var got map[string]any
	if err := json.Unmarshal([]byte(res.Body), &got); err != nil {
		t.Fatal(err)
	}
	if got["text"] != "hi there" || got["user"] != "u1" || got["mood"] != "MOOD_HAPPY" {
		t.Fatalf("unexpected echo: %s", res.Body)
	}
}

func TestPrepareRejectsUnknownFieldsAndVariables(t *testing.T) {
	set := loadEcho(t)
	pool := NewPool(4 << 20)
	codec := NewCodec(set, store.DefaultSettings())
	req := Request{Method: "/demo.echo.v1.EchoService/Say", Address: "127.0.0.1:1"}

	req.Body = `{"nope": 1}`
	if _, err := Prepare(pool, set, codec, req, nil, time.Second); err == nil || !strings.Contains(err.Error(), "nope") {
		t.Fatalf("want unknown field error, got %v", err)
	}
	req.Body = `{"text": "{{missing}}"}`
	if _, err := Prepare(pool, set, codec, req, nil, time.Second); err == nil || !strings.Contains(err.Error(), "missing") {
		t.Fatalf("want unknown variable error, got %v", err)
	}
}

func TestReflectionAndHealth(t *testing.T) {
	addr := startServer(t, loadEcho(t))
	pool := NewPool(4 << 20)
	defer pool.CloseAll()
	conn, _, err := pool.Get(addr, store.TLSConfig{})
	if err != nil {
		t.Fatal(err)
	}
	set, err := protoset.FromReflection(context.Background(), conn)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := set.Method("/grpc.health.v1.Health/Check"); err != nil {
		t.Fatal(err)
	}
	res := Unary(context.Background(), mustPrepare(t, pool, set, addr, "/grpc.health.v1.Health/Check", `{}`), "r2")
	if !res.OK || !strings.Contains(res.Body, "SERVING") {
		t.Fatalf("health: %+v", res)
	}
	if rep := pool.Test(context.Background(), addr, store.TLSConfig{}); rep.Health != "SERVING" {
		t.Fatalf("test connection: %+v", rep)
	}
}

func TestBidiStream(t *testing.T) {
	set := loadEcho(t)
	addr := startServer(t, set)
	pool := NewPool(4 << 20)
	defer pool.CloseAll()
	p := mustPrepare(t, pool, set, addr, "/demo.echo.v1.EchoService/Chat", `{"text": "one"}`)

	events := make(chan StreamEvent, 16)
	streams := NewStreams()
	if err := streams.Start(p, "s1", true, func(ev StreamEvent) { events <- ev }); err != nil {
		t.Fatal(err)
	}
	if err := streams.Send("s1", `{"text": "two"}`); err != nil {
		t.Fatal(err)
	}
	if err := streams.CloseSend("s1"); err != nil {
		t.Fatal(err)
	}
	var received []string
	timeout := time.After(5 * time.Second)
	for {
		select {
		case ev := <-events:
			switch ev.Type {
			case "message":
				received = append(received, ev.Data)
			case "end":
				if !ev.Result.OK || ev.Result.SentMessages != 2 || ev.Result.RecvMessages != 2 {
					t.Fatalf("end: %+v", ev.Result)
				}
				if len(received) != 2 || !strings.Contains(received[1], "two") {
					t.Fatalf("received %v", received)
				}
				return
			}
		case <-timeout:
			t.Fatal("stream did not end")
		}
	}
}

func TestSchemaOutputsAreValidJSON(t *testing.T) {
	set := loadEcho(t)
	md, _ := set.Message("demo.echo.v1.EchoRequest")
	tpl := schema.Template(md, false)
	var v map[string]any
	if err := json.Unmarshal([]byte(tpl), &v); err != nil {
		t.Fatalf("template: %v\n%s", err, tpl)
	}
	if _, ok := v["group"]; ok {
		t.Fatal("template sets two fields of one oneof")
	}
	if v["mood"] != "MOOD_HAPPY" {
		t.Fatalf("enum placeholder: %v", v["mood"])
	}
	// The template itself must be accepted by the codec.
	if _, err := NewCodec(set, store.DefaultSettings()).Decode(md, tpl); err != nil {
		t.Fatalf("template rejected: %v\n%s", err, tpl)
	}
	if err := json.Unmarshal([]byte(schema.JSONSchema(md, false)), &v); err != nil {
		t.Fatalf("schema: %v", err)
	}
	doc := schema.Describe(md)
	if doc.Comment != "A message to echo." || doc.Fields[0].Comment != "The text to repeat." {
		t.Fatalf("comments not read: %+v", doc)
	}
}

func mustPrepare(t *testing.T, pool *Pool, set *protoset.Set, addr, method, body string) *Prepared {
	t.Helper()
	p, err := Prepare(pool, set, NewCodec(set, store.DefaultSettings()), Request{Method: method, Address: addr, Body: body}, nil, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	return p
}
