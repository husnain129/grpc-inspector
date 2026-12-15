package schema

import (
	"encoding/json"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// JSONSchema builds a draft-07 JSON Schema for md, as protojson reads it. Messages go in
// "definitions" and are referenced, so recursive types stay finite.
func JSONSchema(md protoreflect.MessageDescriptor, useProtoNames bool) string {
	b := &schemaBuilder{defs: map[string]any{}, protoNames: useProtoNames}
	root := b.message(md)
	out := map[string]any{
		"$schema":     "http://json-schema.org/draft-07/schema#",
		"definitions": b.defs,
	}
	for k, v := range root {
		out[k] = v
	}
	raw, _ := json.Marshal(out)
	return string(raw)
}

type schemaBuilder struct {
	defs       map[string]any
	protoNames bool
}

func defKey(md protoreflect.MessageDescriptor) string {
	return strings.ReplaceAll(string(md.FullName()), ".", "_")
}

func (b *schemaBuilder) ref(md protoreflect.MessageDescriptor) map[string]any {
	if wkt, ok := wellKnownSchema(md); ok {
		return wkt
	}
	key := defKey(md)
	if _, ok := b.defs[key]; !ok {
		b.defs[key] = map[string]any{} // placeholder breaks recursion
		b.defs[key] = b.message(md)
	}
	return map[string]any{"$ref": "#/definitions/" + key}
}

func (b *schemaBuilder) message(md protoreflect.MessageDescriptor) map[string]any {
	if wkt, ok := wellKnownSchema(md); ok {
		return wkt
	}
	props := map[string]any{}
	fields := md.Fields()
	for i := 0; i < fields.Len(); i++ {
		fd := fields.Get(i)
		s := b.field(fd)
		desc := comment(fd)
		if oo := fd.ContainingOneof(); oo != nil && !oo.IsSynthetic() {
			note := "oneof " + string(oo.Name()) + ": set only one of its fields"
			if desc == "" {
				desc = note
			} else {
				desc += "\n\n" + note
			}
		}
		if desc != "" {
			s["description"] = desc
		}
		if fd.HasOptionalKeyword() {
			s["markdownDescription"] = "*optional* " + desc
		}
		props[fieldName(fd, b.protoNames)] = s
		// protojson accepts the other spelling too; offer it without cluttering completion.
		alt := string(fd.Name())
		if b.protoNames {
			alt = fd.JSONName()
		}
		if _, exists := props[alt]; !exists && alt != fieldName(fd, b.protoNames) {
			alias := b.field(fd)
			alias["doNotSuggest"] = true
			props[alt] = alias
		}
	}
	out := map[string]any{
		"type":                 "object",
		"title":                string(md.FullName()),
		"properties":           props,
		"additionalProperties": false,
	}
	if c := comment(md); c != "" {
		out["description"] = c
	}
	return out
}

func (b *schemaBuilder) field(fd protoreflect.FieldDescriptor) map[string]any {
	if fd.IsMap() {
		return map[string]any{
			"type":                 "object",
			"additionalProperties": b.single(fd.MapValue()),
		}
	}
	s := b.single(fd)
	if fd.IsList() {
		return map[string]any{"type": "array", "items": s}
	}
	return s
}

func (b *schemaBuilder) single(fd protoreflect.FieldDescriptor) map[string]any {
	switch fd.Kind() {
	case protoreflect.MessageKind, protoreflect.GroupKind:
		return b.ref(fd.Message())
	case protoreflect.EnumKind:
		if fd.Enum().FullName() == "google.protobuf.NullValue" {
			return map[string]any{"type": "null"}
		}
		var names []any
		var docs []string
		vals := fd.Enum().Values()
		for i := 0; i < vals.Len(); i++ {
			v := vals.Get(i)
			names = append(names, string(v.Name()))
			docs = append(docs, comment(v))
		}
		return map[string]any{
			"anyOf": []any{
				map[string]any{"type": "string", "enum": names, "enumDescriptions": docs},
				map[string]any{"type": "integer"},
			},
		}
	case protoreflect.BoolKind:
		return map[string]any{"type": "boolean"}
	case protoreflect.StringKind:
		return map[string]any{"type": "string"}
	case protoreflect.BytesKind:
		return map[string]any{"type": "string", "description": "base64-encoded bytes"}
	case protoreflect.FloatKind, protoreflect.DoubleKind:
		return map[string]any{"anyOf": []any{
			map[string]any{"type": "number"},
			map[string]any{"type": "string", "enum": []any{"NaN", "Infinity", "-Infinity"}},
		}}
	case protoreflect.Int64Kind, protoreflect.Sint64Kind, protoreflect.Sfixed64Kind,
		protoreflect.Uint64Kind, protoreflect.Fixed64Kind:
		return map[string]any{"type": []any{"string", "integer"}, "pattern": "^-?[0-9]+$"}
	default:
		return map[string]any{"type": "integer"}
	}
}

func wellKnownSchema(md protoreflect.MessageDescriptor) (map[string]any, bool) {
	switch md.FullName() {
	case "google.protobuf.Timestamp":
		return map[string]any{"type": "string", "format": "date-time", "description": "RFC 3339 timestamp, e.g. 2026-01-02T15:04:05Z"}, true
	case "google.protobuf.Duration":
		return map[string]any{"type": "string", "pattern": "^-?[0-9]+(\\.[0-9]+)?s$", "description": "Duration in seconds with an 's' suffix, e.g. 1.5s"}, true
	case "google.protobuf.Empty":
		return map[string]any{"type": "object", "additionalProperties": false}, true
	case "google.protobuf.Struct":
		return map[string]any{"type": "object"}, true
	case "google.protobuf.Value":
		return map[string]any{}, true
	case "google.protobuf.ListValue":
		return map[string]any{"type": "array"}, true
	case "google.protobuf.FieldMask":
		return map[string]any{"type": "string", "description": "Comma-separated field paths in lowerCamel"}, true
	case "google.protobuf.Any":
		return map[string]any{"type": "object", "required": []any{"@type"}, "properties": map[string]any{"@type": map[string]any{"type": "string"}}}, true
	case "google.protobuf.StringValue", "google.protobuf.BytesValue":
		return map[string]any{"type": []any{"string", "null"}}, true
	case "google.protobuf.BoolValue":
		return map[string]any{"type": []any{"boolean", "null"}}, true
	case "google.protobuf.Int64Value", "google.protobuf.UInt64Value":
		return map[string]any{"type": []any{"string", "integer", "null"}}, true
	case "google.protobuf.Int32Value", "google.protobuf.UInt32Value":
		return map[string]any{"type": []any{"integer", "null"}}, true
	case "google.protobuf.FloatValue", "google.protobuf.DoubleValue":
		return map[string]any{"type": []any{"number", "null"}}, true
	}
	return nil, false
}

// comment is the leading (or trailing) comment written above a declaration.
func comment(d protoreflect.Descriptor) string {
	loc := d.ParentFile().SourceLocations().ByDescriptor(d)
	c := strings.TrimSpace(loc.LeadingComments)
	if c == "" {
		c = strings.TrimSpace(loc.TrailingComments)
	}
	return c
}
