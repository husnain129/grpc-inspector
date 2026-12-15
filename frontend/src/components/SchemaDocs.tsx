import { useState } from 'react';
import { ChevronDown, ChevronRight, Repeat } from 'lucide-react';
import type { MethodDetail, SchemaField, SchemaMessage } from '@/lib/types';
import { cn, KIND_META, shortName } from '@/lib/utils';
import { KindBadge } from './ui/misc';

const SCALARS = new Set(['string', 'bool', 'bytes', 'int32', 'int64', 'uint32', 'uint64', 'sint32', 'sint64', 'fixed32', 'fixed64', 'sfixed32', 'sfixed64', 'float', 'double']);

export function SchemaDocs({ detail }: { detail: MethodDetail }) {
  const m = detail.method;
  return (
    <div className="selectable h-full overflow-y-auto">
      <div className="space-y-2 border-b border-[var(--color-border)] p-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{m.name}</span>
          <KindBadge kind={m.kind} long />
          {m.deprecated && <span className="rounded bg-amber-500/15 px-1.5 text-[10px] font-semibold text-amber-500">DEPRECATED</span>}
        </div>
        <div className="font-mono text-[11px] text-[var(--color-muted-foreground)]">{m.fullMethod}</div>
        {m.comment && <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--color-foreground)]/85">{m.comment}</p>}
        <p className="text-[11px] text-[var(--color-muted-foreground)]">{KIND_META[m.kind].label}</p>
      </div>
      <MessageBlock title="Request" message={detail.input} />
      <MessageBlock title="Response" message={detail.output} />
    </div>
  );
}

function MessageBlock({ title, message }: { title: string; message: SchemaMessage }) {
  return (
    <div className="border-b border-[var(--color-border)] p-4">
      <div className="mb-2 flex items-baseline gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">{title}</span>
        <span className="font-mono text-[11.5px] font-semibold text-[var(--color-primary)]">{message.name}</span>
      </div>
      {message.comment && <p className="mb-2 whitespace-pre-wrap text-xs text-[var(--color-muted-foreground)]">{message.comment}</p>}
      {message.fields.length === 0 ? (
        <p className="text-xs italic text-[var(--color-muted-foreground)]">No fields</p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
          {message.fields.map((f) => <FieldRow key={f.number} field={f} depth={0} />)}
        </div>
      )}
    </div>
  );
}

function FieldRow({ field, depth }: { field: SchemaField; depth: number }) {
  const [open, setOpen] = useState(depth < 1 && (field.children?.length ?? 0) <= 6);
  const hasChildren = (field.children?.length ?? 0) > 0;
  const isScalar = SCALARS.has(field.type);
  return (
    <>
      <div className="flex items-start gap-2 border-b border-[var(--color-border)] bg-[var(--color-background)] px-2.5 py-1.5 last:border-b-0 hover:bg-[var(--color-muted)]/40"
        style={{ paddingLeft: 10 + depth * 16 }}>
        <button className={cn('mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-muted-foreground)]', !hasChildren && 'invisible')} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className={cn('font-mono text-[11.5px] font-medium', field.deprecated && 'line-through opacity-60')}>{field.jsonName}</span>
            {field.label && <span className="rounded bg-[var(--color-muted)] px-1 text-[9.5px] text-[var(--color-muted-foreground)]">{field.label}</span>}
            <span className={cn('font-mono text-[11px]', isScalar ? 'text-amber-600 dark:text-amber-300' : 'text-[var(--color-primary)]')} title={field.type}>
              {isScalar ? field.type : shortName(field.type)}
            </span>
            {field.oneof && <span className="rounded bg-pink-500/12 px-1 text-[9.5px] text-pink-500">oneof {field.oneof}</span>}
            {field.recursive && <span className="flex items-center gap-0.5 text-[9.5px] text-[var(--color-muted-foreground)]"><Repeat className="h-2.5 w-2.5" />recursive</span>}
            <span className="ml-auto font-mono text-[10px] text-[var(--color-muted-foreground)]">= {field.number}</span>
          </div>
          {field.comment && <p className="mt-0.5 whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--color-muted-foreground)]">{field.comment}</p>}
          {field.enumValues && field.enumValues.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {field.enumValues.slice(0, 24).map((v) => (
                <span key={v} className="rounded border border-[var(--color-border)] px-1 font-mono text-[9.5px] text-[var(--color-muted-foreground)]">{v}</span>
              ))}
              {field.enumValues.length > 24 && <span className="text-[9.5px] text-[var(--color-muted-foreground)]">+{field.enumValues.length - 24}</span>}
            </div>
          )}
        </div>
      </div>
      {open && field.children?.map((c) => <FieldRow key={`${field.number}.${c.number}`} field={c} depth={depth + 1} />)}
    </>
  );
}
