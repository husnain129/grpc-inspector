package invoke

import (
	"context"
	"errors"
	"fmt"
	"io"
	"sync"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/dynamicpb"

	"grpc-inspector/internal/protoset"
	"grpc-inspector/internal/vars"
)

// StreamEvent is pushed to the UI as a streaming call progresses.
// Type is "header", "sent", "message" or "end".
type StreamEvent struct {
	RequestID string  `json:"requestId"`
	Type      string  `json:"type"`
	At        int64   `json:"at"`
	Index     int     `json:"index"`
	Data      string  `json:"data"`
	Bytes     int     `json:"bytes"`
	Headers   []KV    `json:"headers"`
	Result    *Result `json:"result"`
}

type stream struct {
	id      string
	p       *Prepared
	cs      grpc.ClientStream
	cancel  context.CancelFunc
	emit    func(StreamEvent)
	start   time.Time
	sendMu  sync.Mutex
	sent    int
	reqSize int
	closed  bool
}

// Streams tracks open streaming calls by request id.
type Streams struct {
	mu   sync.Mutex
	open map[string]*stream
}

func NewStreams() *Streams { return &Streams{open: map[string]*stream{}} }

// Start opens a streaming call. For server streaming the prepared message is sent and the
// send side closed at once; for client and bidi streaming the message is sent only when
// sendFirst is true, and the caller sends the rest with Send.
func (s *Streams) Start(p *Prepared, requestID string, sendFirst bool, emit func(StreamEvent)) error {
	kind := protoset.MethodKind(p.Method)
	// Only server streaming gets the deadline: client and bidi streams stay open for as long
	// as the user keeps sending.
	var (
		ctx    context.Context
		cancel context.CancelFunc
	)
	if kind == "server" && p.Timeout > 0 {
		ctx, cancel = context.WithTimeout(context.Background(), p.Timeout)
	} else {
		ctx, cancel = context.WithCancel(context.Background())
	}
	ctx = metadata.NewOutgoingContext(ctx, p.MD)
	desc := &grpc.StreamDesc{
		StreamName:    string(p.Method.Name()),
		ServerStreams: p.Method.IsStreamingServer(),
		ClientStreams: p.Method.IsStreamingClient(),
	}
	cs, err := p.Conn.NewStream(ctx, desc, p.Full)
	if err != nil {
		cancel()
		return err
	}
	st := &stream{id: requestID, p: p, cs: cs, cancel: cancel, emit: emit, start: time.Now()}
	s.mu.Lock()
	s.open[requestID] = st
	s.mu.Unlock()

	go st.receive(func() {
		s.mu.Lock()
		delete(s.open, requestID)
		s.mu.Unlock()
	})

	if kind == "server" || sendFirst {
		if err := st.send(p.Msg); err != nil {
			return nil // the receive loop reports the stream's status
		}
	}
	if kind == "server" {
		st.closeSend()
	}
	return nil
}

// Send parses body and sends it on an open client or bidi stream.
func (s *Streams) Send(requestID, body string) error {
	st, err := s.get(requestID)
	if err != nil {
		return err
	}
	expanded := vars.Expand(body, st.p.EnvVars)
	if missing := vars.Unresolved(expanded, st.p.EnvVars); len(missing) > 0 {
		return fmt.Errorf("unknown variable(s): %v", missing)
	}
	msg, err := st.p.Codec.Decode(st.p.Method.Input(), expanded)
	if err != nil {
		return err
	}
	return st.send(msg)
}

// CloseSend half-closes the stream: the server sees the end of the client's messages.
func (s *Streams) CloseSend(requestID string) error {
	st, err := s.get(requestID)
	if err != nil {
		return err
	}
	st.closeSend()
	return nil
}

// Cancel aborts the call; the receive loop then reports CANCELLED.
func (s *Streams) Cancel(requestID string) {
	s.mu.Lock()
	st := s.open[requestID]
	s.mu.Unlock()
	if st != nil {
		st.cancel()
	}
}

func (s *Streams) CancelAll() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, st := range s.open {
		st.cancel()
	}
}

func (s *Streams) get(id string) (*stream, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	st, ok := s.open[id]
	if !ok {
		return nil, errors.New("stream is no longer open")
	}
	return st, nil
}

func (st *stream) send(msg *dynamicpb.Message) error {
	st.sendMu.Lock()
	defer st.sendMu.Unlock()
	if st.closed {
		return errors.New("the send side of this stream is already closed")
	}
	if err := st.cs.SendMsg(msg); err != nil {
		return err
	}
	size := proto.Size(msg)
	st.sent++
	st.reqSize += size
	st.emit(StreamEvent{
		RequestID: st.id, Type: "sent", At: time.Now().UnixMilli(),
		Index: st.sent, Data: st.p.Codec.Encode(msg), Bytes: size,
	})
	return nil
}

func (st *stream) closeSend() {
	st.sendMu.Lock()
	defer st.sendMu.Unlock()
	if !st.closed {
		st.closed = true
		_ = st.cs.CloseSend()
	}
}

func (st *stream) receive(done func()) {
	defer done()
	defer st.cancel()

	var headers []KV
	if md, err := st.cs.Header(); err == nil {
		headers = pairs(md)
		st.emit(StreamEvent{RequestID: st.id, Type: "header", At: time.Now().UnixMilli(), Headers: headers})
	}
	recv, respBytes := 0, 0
	var callErr error
	for {
		msg := dynamicpb.NewMessage(st.p.Method.Output())
		err := st.cs.RecvMsg(msg)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			callErr = err
			break
		}
		recv++
		size := proto.Size(msg)
		respBytes += size
		st.emit(StreamEvent{
			RequestID: st.id, Type: "message", At: time.Now().UnixMilli(),
			Index: recv, Data: st.p.Codec.Encode(msg), Bytes: size,
		})
	}
	st.sendMu.Lock()
	st.closed = true
	sent, reqSize := st.sent, st.reqSize
	st.sendMu.Unlock()

	res := Result{
		RequestID:     st.id,
		Target:        st.p.Target,
		StartedAt:     st.start.UnixMilli(),
		DurationMs:    float64(time.Since(st.start).Microseconds()) / 1000,
		Headers:       headers,
		Trailers:      pairs(st.cs.Trailer()),
		Stage:         "call",
		SentMessages:  sent,
		RecvMessages:  recv,
		RequestBytes:  reqSize,
		ResponseBytes: respBytes,
	}
	applyStatus(&res, callErr, st.p.Codec)
	st.emit(StreamEvent{RequestID: st.id, Type: "end", At: time.Now().UnixMilli(), Result: &res})
}
