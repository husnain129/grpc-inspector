package schema

import (
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// Field is one row of a message's field tree, as the docs panel shows it.
type Field struct {
	Name       string   `json:"name"`
	JSONName   string   `json:"jsonName"`
	Number     int32    `json:"number"`
	Type       string   `json:"type"`  // scalar kind, or the message/enum full name
	Label      string   `json:"label"` // "", "repeated", "optional", "map"
	Comment    string   `json:"comment"`
	Oneof      string   `json:"oneof"`
	Deprecated bool     `json:"deprecated"`
	EnumValues []string `json:"enumValues"`
	Recursive  bool     `json:"recursive"`
	Children   []Field  `json:"children"`
}

type Message struct {
	Name    string  `json:"name"`
	Comment string  `json:"comment"`
	Fields  []Field `json:"fields"`
}

// Describe builds the field tree of md, expanding nested messages a few levels deep.
func Describe(md protoreflect.MessageDescriptor) Message {
	return Message{
		Name:    string(md.FullName()),
		Comment: comment(md),
		Fields:  describeFields(md, map[protoreflect.FullName]bool{md.FullName(): true}, 0),
	}
}

func describeFields(md protoreflect.MessageDescriptor, stack map[protoreflect.FullName]bool, depth int) []Field {
	fields := md.Fields()
	out := make([]Field, 0, fields.Len())
	for i := 0; i < fields.Len(); i++ {
		fd := fields.Get(i)
		f := Field{
			Name:     string(fd.Name()),
			JSONName: fd.JSONName(),
			Number:   int32(fd.Number()),
			Comment:  comment(fd),
		}
		if opts := fd.Options(); opts != nil {
			if dep, ok := deprecated(fd); ok {
				f.Deprecated = dep
			}
		}
		if oo := fd.ContainingOneof(); oo != nil && !oo.IsSynthetic() {
			f.Oneof = string(oo.Name())
		}
		target := fd
		switch {
		case fd.IsMap():
			f.Label = "map"
			target = fd.MapValue()
			f.Type = "map<" + typeName(fd.MapKey()) + ", " + typeName(fd.MapValue()) + ">"
		case fd.IsList():
			f.Label = "repeated"
			f.Type = typeName(fd)
		default:
			if fd.HasOptionalKeyword() {
				f.Label = "optional"
			}
			f.Type = typeName(fd)
		}
		switch target.Kind() {
		case protoreflect.EnumKind:
			vals := target.Enum().Values()
			for j := 0; j < vals.Len(); j++ {
				f.EnumValues = append(f.EnumValues, string(vals.Get(j).Name()))
			}
		case protoreflect.MessageKind, protoreflect.GroupKind:
			child := target.Message()
			if _, wkt := wellKnownSchema(child); wkt {
				break
			}
			if stack[child.FullName()] {
				f.Recursive = true
				break
			}
			if depth < maxDepth {
				stack[child.FullName()] = true
				f.Children = describeFields(child, stack, depth+1)
				delete(stack, child.FullName())
			}
		}
		out = append(out, f)
	}
	return out
}

func typeName(fd protoreflect.FieldDescriptor) string {
	switch fd.Kind() {
	case protoreflect.MessageKind, protoreflect.GroupKind:
		return string(fd.Message().FullName())
	case protoreflect.EnumKind:
		return string(fd.Enum().FullName())
	default:
		return strings.ToLower(fd.Kind().String())
	}
}

type deprecatable interface{ GetDeprecated() bool }

func deprecated(fd protoreflect.FieldDescriptor) (bool, bool) {
	if d, ok := fd.Options().(deprecatable); ok {
		return d.GetDeprecated(), true
	}
	return false, false
}
