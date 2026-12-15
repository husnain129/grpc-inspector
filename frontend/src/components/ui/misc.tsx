import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn, KIND_META, TONE_CLS, codeTone } from '@/lib/utils';
import type { MethodKind } from '@/lib/types';

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn('inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-[var(--color-border)] bg-[var(--color-muted)] px-1 font-mono text-[10px] text-[var(--color-muted-foreground)]', className)}>
      {children}
    </kbd>
  );
}

export function KindBadge({ kind, className, long }: { kind: MethodKind; className?: string; long?: boolean }) {
  const meta = KIND_META[kind] ?? KIND_META.unary;
  return (
    <span className={cn('inline-flex h-4 shrink-0 items-center rounded px-1 font-mono text-[9px] font-semibold tracking-wide', meta.cls, className)}>
      {long ? meta.label.toUpperCase() : meta.short}
    </span>
  );
}

export function StatusPill({ code, className }: { code: string; className?: string }) {
  const tone = codeTone(code);
  return (
    <span className={cn('inline-flex h-5 items-center gap-1.5 rounded-md border px-2 font-mono text-[10.5px] font-semibold', TONE_CLS[tone], className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'ok' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : 'bg-red-500')} />
      {code}
    </span>
  );
}

export function Tip({ content, children, side = 'bottom' }: { content: React.ReactNode; children: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <TooltipPrimitive.Root delayDuration={350}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6}
          className="z-[100] max-w-xs rounded-md border border-[var(--color-border)] bg-[var(--color-popover)] px-2 py-1 text-[11px] text-[var(--color-foreground)] shadow-xl slide-in">
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export function Switch({ checked, onChange, className }: { checked: boolean; onChange: (v: boolean) => void; className?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors', checked ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-input)]', className)}>
      <span className={cn('inline-block h-3 w-3 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-3.5' : 'translate-x-0.5')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, className }: {
  value: T; options: { value: T; label: React.ReactNode; count?: number }[]; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-0.5 rounded-lg bg-[var(--color-muted)] p-0.5', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cn('flex h-6 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[11px] font-medium transition-all',
            value === o.value ? 'bg-[var(--color-background)] text-[var(--color-foreground)] shadow-sm' : 'text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]')}>
          {o.label}
          {o.count !== undefined && o.count > 0 && <span className="rounded bg-[var(--color-primary)]/15 px-1 text-[9px] text-[var(--color-primary)]">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function TabButton({ active, onClick, children, count, dot }: { active: boolean; onClick: () => void; children: React.ReactNode; count?: number; dot?: string }) {
  return (
    <button type="button" onClick={onClick}
      className={cn('relative flex h-9 items-center gap-1.5 px-3 text-[11.5px] font-medium transition-colors',
        active ? 'text-[var(--color-foreground)]' : 'text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]')}>
      {children}
      {count !== undefined && count > 0 && (
        <span className="rounded bg-[var(--color-muted)] px-1 font-mono text-[9.5px] text-[var(--color-muted-foreground)]">{count}</span>
      )}
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />}
      {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[var(--color-primary)]" />}
    </button>
  );
}

export function EmptyState({ icon: Icon, title, description, children, className }: {
  icon: React.ElementType; title: string; description?: React.ReactNode; children?: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn('flex h-full flex-col items-center justify-center gap-3 p-8 text-center', className)}>
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-card)]">
        <Icon className="h-5 w-5 text-[var(--color-muted-foreground)]" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {description && <p className="max-w-sm text-xs leading-relaxed text-[var(--color-muted-foreground)]">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function SectionLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 pb-1 pt-3">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">{children}</span>
      {action}
    </div>
  );
}
