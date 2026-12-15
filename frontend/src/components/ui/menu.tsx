import * as React from 'react';
import * as DM from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';

export const Menu = DM.Root;
export const MenuTrigger = DM.Trigger;

export function MenuContent({ children, align = 'start', className }: { children: React.ReactNode; align?: 'start' | 'end' | 'center'; className?: string }) {
  return (
    <DM.Portal>
      <DM.Content align={align} sideOffset={4}
        className={cn('z-[90] min-w-[200px] overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-popover)] p-1 shadow-2xl slide-in', className)}>
        {children}
      </DM.Content>
    </DM.Portal>
  );
}

export function MenuItem({ children, onSelect, destructive, icon: Icon, shortcut, className }: {
  children: React.ReactNode; onSelect?: () => void; destructive?: boolean; icon?: React.ElementType; shortcut?: string; className?: string;
}) {
  return (
    <DM.Item onSelect={onSelect}
      className={cn('flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs outline-none data-[highlighted]:bg-[var(--color-accent)] data-[highlighted]:text-[var(--color-accent-foreground)]',
        destructive && 'text-red-500 data-[highlighted]:bg-red-500/10 data-[highlighted]:text-red-500', className)}>
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <span className="font-mono text-[10px] text-[var(--color-muted-foreground)]">{shortcut}</span>}
    </DM.Item>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <DM.Label className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">{children}</DM.Label>;
}

export function MenuSeparator() {
  return <DM.Separator className="my-1 h-px bg-[var(--color-border)]" />;
}
