import { EMPTY } from '@/lib/store';
import { useState } from 'react';
import { Copy, Plus, X, XCircle } from 'lucide-react';
import * as CM from '@radix-ui/react-dropdown-menu';
import { tabTitle, useStore } from '@/lib/store';
import { cn, MOD } from '@/lib/utils';
import { KindBadge, Tip } from './ui/misc';
import { MenuContent, MenuItem, MenuSeparator } from './ui/menu';

export function TabBar() {
  const tabs = useStore((s) => s.tabs);
  const activeTabId = useStore((s) => s.activeTabId);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const closeTab = useStore((s) => s.closeTab);
  const closeOthers = useStore((s) => s.closeOtherTabs);
  const duplicateTab = useStore((s) => s.duplicateTab);
  const newTab = useStore((s) => s.newTab);
  const sources = useStore((s) => s.app?.sources ?? EMPTY);
  // Right-click opens a tab's menu; a left click only selects the tab.
  const [menuFor, setMenuFor] = useState('');

  return (
    <div className="drag flex h-[52px] shrink-0 items-end gap-0.5 overflow-x-auto border-b border-[var(--color-border)] bg-[var(--color-sidebar)] px-2 pt-1">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        const color = sources.find((s) => s.id === tab.sourceId)?.color;
        return (
          <CM.Root key={tab.id} open={menuFor === tab.id} onOpenChange={(o) => setMenuFor(o ? tab.id : '')}>
            <CM.Trigger asChild>
            <div
              onPointerDown={(e) => {
                e.preventDefault();
                if (e.button === 0) setActiveTab(tab.id);
                if (e.button === 1) closeTab(tab.id);
              }}
              onContextMenu={(e) => { e.preventDefault(); setMenuFor(tab.id); }}
              className={cn('no-drag group relative flex h-[36px] min-w-[130px] max-w-[220px] cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 px-2.5 transition-colors',
                active
                  ? 'border-[var(--color-border)] bg-[var(--color-background)]'
                  : 'border-transparent text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]/60 hover:text-[var(--color-foreground)]')}>
              {active && <span className="absolute inset-x-0 -bottom-px h-px bg-[var(--color-background)]" />}
              {active && color && <span className="absolute inset-x-3 top-0 h-[2px] rounded-b" style={{ background: color }} />}
              {tab.method ? <KindBadge kind={tab.kind} /> : <span className="h-4 w-4 rounded border border-dashed border-[var(--color-muted-foreground)]/50" />}
              <span className="flex-1 truncate text-[11.5px] font-medium">{tabTitle(tab)}</span>
              {tab.running && <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[var(--color-primary)]" />}
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); closeTab(tab.id); }}
                className={cn('flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--color-muted)]',
                  tab.dirty && !active ? '' : 'opacity-0 group-hover:opacity-100', active && 'opacity-60')}>
                {tab.dirty && tab.saved ? <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-foreground)] group-hover:hidden" /> : null}
                <X className={cn('h-3 w-3', tab.dirty && tab.saved && 'hidden group-hover:block')} />
              </button>
            </div>
            </CM.Trigger>
            <MenuContent>
              <MenuItem icon={Copy} onSelect={() => duplicateTab(tab.id)}>Duplicate tab</MenuItem>
              <MenuSeparator />
              <MenuItem icon={X} shortcut={`${MOD}W`} onSelect={() => closeTab(tab.id)}>Close</MenuItem>
              <MenuItem icon={XCircle} onSelect={() => closeOthers(tab.id)}>Close others</MenuItem>
            </MenuContent>
          </CM.Root>
        );
      })}
      <Tip content={`New tab  ${MOD}T`}>
        <button onClick={newTab}
          className="no-drag mb-1.5 ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]">
          <Plus className="h-3.5 w-3.5" />
        </button>
      </Tip>
      <div className="flex-1" />
    </div>
  );
}
