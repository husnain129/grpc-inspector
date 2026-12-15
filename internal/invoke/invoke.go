package invoke

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	_ "google.golang.org/genproto/googleapis/rpc/errdetails" // registers google.rpc detail types
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"

	"grpc-inspector/internal/protoset"
	"grpc-inspector/internal/store"
	"grpc-inspector/internal/vars"
)

// Request is one call as the UI describes it. Placeholders are expanded before sending.
type Request struct {
	RequestID     string                `json:"requestId"`
	SourceID      string                `json:"sourceId"`
	Method        string                `json:"method"`
	ServerID      string                `json:"serverId"`
	Address       string                `json:"address"`
	TLS           store.TLSConfig       `json:"tls"`
	Metadata      []store.MetadataEntry `json:"metadata"`
	Body          string                `json:"body"`
	TimeoutMs     int64                 `json:"timeoutMs"`
	EnvironmentID string                `json:"environmentId"`
}

type KV struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}

// Result is the outcome of a unary call, or the end of a stream.
type Result struct {
	RequestID     string   `json:"requestId"`
	OK            bool     `json:"ok"`
	Code          string   `json:"code"`
	CodeNum       int      `json:"codeNum"`
	Message       string   `json:"message"`
	Details       []string `json:"details"`
	Body          string   `json:"body"`
	Headers       []KV     `json:"headers"`
	Trailers      []KV     `json:"trailers"`
	DurationMs    float64  `json:"durationMs"`
	RequestBytes  int      `json:"requestBytes"`
	ResponseBytes int      `json:"responseBytes"`
	Target        string   `json:"target"`
	StartedAt     int64    `json:"startedAt"`
	// Stage is "prepare" when the call never left the app (bad JSON, unknown variable),
	// otherwise "call".
	Stage        string `json:"stage"`
	SentMessages int    `json:"sentMessages"`
	RecvMessages int    `json:"recvMessages"`
}

// Codec converts between JSON and dynamic messages of one proto set.
type Codec struct {
	set      *protoset.Set
	resolver resolver
	marshal  protojson.MarshalOptions
}

func NewCodec(set *protoset.Set, settings store.Settings) *Codec {
	r := resolver{set.Types}
	return &Codec{
		set:      set,
		resolver: r,
		marshal: protojson.MarshalOptions{
			Multiline:       true,
			Indent:          "  ",
			EmitUnpopulated: settings.EmitDefaults,
			UseProtoNames:   settings.UseProtoNames,
			Resolver:        r,
		},
	}
}

func (c *Codec) Decode(md protoreflect.MessageDescriptor, body string) (*dynamicpb.Message, error) {
	msg := dynamicpb.NewMessage(md)
	body = strings.TrimSpace(body)
	if body == "" {
		return msg, nil
	}
	if err := (protojson.UnmarshalOptions{Resolver: c.resolver}).Unmarshal([]byte(body), msg); err != nil {
		return nil, fmt.Errorf("request JSON does not match %s: %w", md.FullName(), err)
	}
	return msg, nil
}

func (c *Codec) Encode(msg proto.Message) string {
	raw, err := c.marshal.Marshal(msg)
	if err != nil {
		return fmt.Sprintf("{\"error\": %q}", err.Error())
	}
	return string(raw)
}

// Prepared is a request with placeholders expanded and the body parsed.
type Prepared struct {
	Method  protoreflect.MethodDescriptor
	Full    string
	Msg     *dynamicpb.Message
	MD      metadata.MD
	Conn    *grpc.ClientConn
	Target  string
	Timeout time.Duration
	Codec   *Codec
	EnvVars map[string]string
}

// Prepare expands placeholders, parses the body and picks a connection.
func Prepare(pool *Pool, set *protoset.Set, codec *Codec, req Request, env map[string]string, defaultTimeout time.Duration) (*Prepared, error) {
	md, err := set.Method(req.Method)
	if err != nil {
		return nil, err
	}
	address := vars.Expand(req.Address, env)
	body := vars.Expand(req.Body, env)
	if missing := unresolved(env, address, body); len(missing) > 0 {
		return nil, fmt.Errorf("unknown variable(s): %s — define them in the active environment", strings.Join(missing, ", "))
	}
	msg, err := codec.Decode(md.Input(), body)
	if err != nil {
		return nil, err
	}
	headers := metadata.MD{}
	for _, m := range req.Metadata {
		key := strings.ToLower(strings.TrimSpace(vars.Expand(m.Key, env)))
		if !m.Enabled || key == "" {
			continue
		}
		value := vars.Expand(m.Value, env)
		if missing := vars.Unresolved(value, env); len(missing) > 0 {
			return nil, fmt.Errorf("metadata %q uses unknown variable(s): %s", key, strings.Join(missing, ", "))
		}
		if strings.HasSuffix(key, "-bin") {
			if decoded, err := base64.StdEncoding.DecodeString(value); err == nil {
				value = string(decoded)
			}
		}
		headers.Append(key, value)
	}
	conn, target, err := pool.Get(address, req.TLS)
	if err != nil {
		return nil, err
	}
	timeout := defaultTimeout
	if req.TimeoutMs > 0 {
		timeout = time.Duration(req.TimeoutMs) * time.Millisecond
	}
	return &Prepared{
		Method:  md,
		Full:    protoset.FullMethod(md),
		Msg:     msg,
		MD:      headers,
		Conn:    conn,
		Target:  target,
		Timeout: timeout,
		Codec:   codec,
		EnvVars: env,
	}, nil
}

func unresolved(env map[string]string, values ...string) []string {
	var out []string
	for _, v := range values {
		out = append(out, vars.Unresolved(v, env)...)
	}
	return out
}

// Unary sends one request and waits for the response.
func Unary(ctx context.Context, p *Prepared, requestID string) Result {
	ctx, cancel := context.WithTimeout(ctx, p.Timeout)
	defer cancel()
	ctx = metadata.NewOutgoingContext(ctx, p.MD)

	resp := dynamicpb.NewMessage(p.Method.Output())
	var header, trailer metadata.MD
	start := time.Now()
	err := p.Conn.Invoke(ctx, p.Full, p.Msg, resp, grpc.Header(&header), grpc.Trailer(&trailer))
	res := Result{
		RequestID:    requestID,
		Target:       p.Target,
		StartedAt:    start.UnixMilli(),
		DurationMs:   float64(time.Since(start).Microseconds()) / 1000,
		Headers:      pairs(header),
		Trailers:     pairs(trailer),
		RequestBytes: proto.Size(p.Msg),
		Stage:        "call",
		SentMessages: 1,
	}
	applyStatus(&res, err, p.Codec)
	if err == nil {
		res.Body = p.Codec.Encode(resp)
		res.ResponseBytes = proto.Size(resp)
		res.RecvMessages = 1
	}
	return res
}

// PrepareFailure reports a problem found before the call was sent.
func PrepareFailure(requestID string, err error) Result {
	return Result{
		RequestID: requestID,
		Code:      "INVALID_REQUEST",
		CodeNum:   -1,
		Message:   err.Error(),
		Stage:     "prepare",
		StartedAt: time.Now().UnixMilli(),
	}
}

func applyStatus(res *Result, err error, codec *Codec) {
	if err == nil {
		res.OK = true
		res.Code = codes.OK.String()
		return
	}
	st, ok := status.FromError(err)
	if !ok {
		if errors.Is(err, context.Canceled) {
			st = status.New(codes.Canceled, "cancelled by user")
		} else {
			st = status.New(codes.Unknown, err.Error())
		}
	}
	res.Code = codeName(st.Code())
	res.CodeNum = int(st.Code())
	res.Message = st.Message()
	for _, d := range st.Proto().GetDetails() {
		raw, err := (protojson.MarshalOptions{Multiline: true, Indent: "  ", Resolver: codec.resolver}).Marshal(d)
		if err != nil {
			raw = []byte(fmt.Sprintf("{\n  \"@type\": %q,\n  \"value\": %q\n}", d.GetTypeUrl(), base64.StdEncoding.EncodeToString(d.GetValue())))
		}
		res.Details = append(res.Details, string(raw))
	}
}

// codeName spells codes the way the gRPC spec does: NOT_FOUND rather than NotFound.
func codeName(c codes.Code) string {
	names := map[codes.Code]string{
		codes.OK: "OK", codes.Canceled: "CANCELLED", codes.Unknown: "UNKNOWN",
		codes.InvalidArgument: "INVALID_ARGUMENT", codes.DeadlineExceeded: "DEADLINE_EXCEEDED",
		codes.NotFound: "NOT_FOUND", codes.AlreadyExists: "ALREADY_EXISTS",
		codes.PermissionDenied: "PERMISSION_DENIED", codes.ResourceExhausted: "RESOURCE_EXHAUSTED",
		codes.FailedPrecondition: "FAILED_PRECONDITION", codes.Aborted: "ABORTED",
		codes.OutOfRange: "OUT_OF_RANGE", codes.Unimplemented: "UNIMPLEMENTED",
		codes.Internal: "INTERNAL", codes.Unavailable: "UNAVAILABLE", codes.DataLoss: "DATA_LOSS",
		codes.Unauthenticated: "UNAUTHENTICATED",
	}
	if n, ok := names[c]; ok {
		return n
	}
	return c.String()
}

func statusOf(err error) (string, bool) {
	st, ok := status.FromError(err)
	if !ok {
		return "", false
	}
	return codeName(st.Code()), true
}

func pairs(md metadata.MD) []KV {
	keys := make([]string, 0, len(md))
	for k := range md {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var out []KV
	for _, k := range keys {
		for _, v := range md[k] {
			if strings.HasSuffix(k, "-bin") {
				v = base64.StdEncoding.EncodeToString([]byte(v))
			}
			out = append(out, KV{Key: k, Value: v})
		}
	}
	return out
}

// resolver looks types up in the loaded set first, then in the types compiled into the app
// (google.rpc error details and the well-known types).
type resolver struct{ local *dynamicpb.Types }

func (r resolver) FindMessageByName(name protoreflect.FullName) (protoreflect.MessageType, error) {
	if mt, err := r.local.FindMessageByName(name); err == nil {
		return mt, nil
	}
	return protoregistry.GlobalTypes.FindMessageByName(name)
}

func (r resolver) FindMessageByURL(url string) (protoreflect.MessageType, error) {
	if mt, err := r.local.FindMessageByURL(url); err == nil {
		return mt, nil
	}
	return protoregistry.GlobalTypes.FindMessageByURL(url)
}

func (r resolver) FindExtensionByName(name protoreflect.FullName) (protoreflect.ExtensionType, error) {
	if xt, err := r.local.FindExtensionByName(name); err == nil {
		return xt, nil
	}
	return protoregistry.GlobalTypes.FindExtensionByName(name)
}

func (r resolver) FindExtensionByNumber(message protoreflect.FullName, field protoreflect.FieldNumber) (protoreflect.ExtensionType, error) {
	if xt, err := r.local.FindExtensionByNumber(message, field); err == nil {
		return xt, nil
	}
	return protoregistry.GlobalTypes.FindExtensionByNumber(message, field)
}
