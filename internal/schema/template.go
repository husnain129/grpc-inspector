// Package schema describes proto messages for the UI: a JSON template to start a request
// from, a JSON Schema for editor completion and validation, and a field tree for docs.
package schema

import (
	"bytes"
	"encoding/json"
	"strings"
	"time"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// maxDepth bounds how deep nested and recursive messages are expanded in a template.
const maxDepth = 6

// Template builds a JSON object with every field of md set to a placeholder value.
// Only the first field of each oneof is included, since protojson refuses two.
func Template(md protoreflect.MessageDescriptor, useProtoNames bool) string {
	v := templateValue(md, useProtoNames, map[protoreflect.FullName]int{}, 0)
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	_ = enc.Encode(v)
	return strings.TrimSpace(buf.String())
}

func templateValue(md protoreflect.MessageDescriptor, protoNames bool, stack map[protoreflect.FullName]int, depth int) any {
	if wkt, ok := wellKnownTemplate(md); ok {
		return wkt
	}
	if depth > maxDepth || stack[md.FullName()] > 0 {
		return orderedMap{}
	}
	stack[md.FullName()]++
	defer func() { stack[md.FullName()]-- }()

	out := orderedMap{}
	fields := md.Fields()
	usedOneof := map[protoreflect.FullName]bool{}
	for i := 0; i < fields.Len(); i++ {
		fd := fields.Get(i)
		if oo := fd.ContainingOneof(); oo != nil && !oo.IsSynthetic() {
			if usedOneof[oo.FullName()] {
				continue
			}
			usedOneof[oo.FullName()] = true
		}
		out = append(out, kv{Key: fieldName(fd, protoNames), Value: fieldTemplate(fd, protoNames, stack, depth)})
	}
	return out
}

func fieldTemplate(fd protoreflect.FieldDescriptor, protoNames bool, stack map[protoreflect.FullName]int, depth int) any {
	if fd.IsMap() {
		key := scalarTemplate(fd.MapKey(), protoNames, stack, depth)
		keyStr := "key"
		switch k := key.(type) {
		case string:
			if k != "" {
				keyStr = k
			}
		case bool:
			keyStr = "true"
		default:
			keyStr = "0"
		}
		return orderedMap{{Key: keyStr, Value: scalarTemplate(fd.MapValue(), protoNames, stack, depth)}}
	}
	v := scalarTemplate(fd, protoNames, stack, depth)
	if fd.IsList() {
		return []any{v}
	}
	return v
}

func scalarTemplate(fd protoreflect.FieldDescriptor, protoNames bool, stack map[protoreflect.FullName]int, depth int) any {
	switch fd.Kind() {
	case protoreflect.MessageKind, protoreflect.GroupKind:
		return templateValue(fd.Message(), protoNames, stack, depth+1)
	case protoreflect.EnumKind:
		vals := fd.Enum().Values()
		if vals.Len() == 0 {
			return 0
		}
		// Prefer the first non-zero value: the zero value is usually UNSPECIFIED.
		if vals.Len() > 1 && vals.Get(0).Number() == 0 {
			return string(vals.Get(1).Name())
		}
		return string(vals.Get(0).Name())
	case protoreflect.BoolKind:
		return false
	case protoreflect.StringKind:
		return ""
	case protoreflect.BytesKind:
		return ""
	case protoreflect.FloatKind, protoreflect.DoubleKind:
		return 0.0
	case protoreflect.Int64Kind, protoreflect.Sint64Kind, protoreflect.Sfixed64Kind,
		protoreflect.Uint64Kind, protoreflect.Fixed64Kind:
		return "0" // protojson writes 64-bit integers as strings
	default:
		return 0
	}
}

func wellKnownTemplate(md protoreflect.MessageDescriptor) (any, bool) {
	switch md.FullName() {
	case "google.protobuf.Timestamp":
		return time.Now().UTC().Truncate(time.Second).Format(time.RFC3339), true
	case "google.protobuf.Duration":
		return "1s", true
	case "google.protobuf.Empty":
		return orderedMap{}, true
	case "google.protobuf.Struct":
		return orderedMap{}, true
	case "google.protobuf.Value":
		return nil, true
	case "google.protobuf.ListValue":
		return []any{}, true
	case "google.protobuf.FieldMask":
		return "", true
	case "google.protobuf.Any":
		return orderedMap{{Key: "@type", Value: "type.googleapis.com/"}}, true
	case "google.protobuf.StringValue", "google.protobuf.BytesValue":
		return "", true
	case "google.protobuf.BoolValue":
		return false, true
	case "google.protobuf.Int64Value", "google.protobuf.UInt64Value":
		return "0", true
	case "google.protobuf.Int32Value", "google.protobuf.UInt32Value":
		return 0, true
	case "google.protobuf.FloatValue", "google.protobuf.DoubleValue":
		return 0.0, true
	}
	return nil, false
}

func fieldName(fd protoreflect.FieldDescriptor, protoNames bool) string {
	if protoNames {
		return string(fd.Name())
	}
	return fd.JSONName()
}

// orderedMap keeps fields in declaration order when encoded.
type orderedMap []kv

type kv struct {
	Key   string
	Value any
}

func (m orderedMap) MarshalJSON() ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteByte('{')
	for i, e := range m {
		if i > 0 {
			buf.WriteByte(',')
		}
		k, _ := json.Marshal(e.Key)
		buf.Write(k)
		buf.WriteByte(':')
		v, err := json.Marshal(e.Value)
		if err != nil {
			return nil, err
		}
		buf.Write(v)
	}
	buf.WriteByte('}')
	return buf.Bytes(), nil
}
