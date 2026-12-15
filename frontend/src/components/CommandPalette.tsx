import { Command } from 'cmdk';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Columns2, FileCode2, FolderTree, History, Keyboard, Moon, Plus, Radio, RefreshCw, Server, Settings, Star, Sun, Variable,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { api } from '@/lib/api';
import { shortName } from '@/lib/utils';
import { KindBadge } from './ui/misc';

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen);
  const setPalette = useStore((s) => s.setPalette);
  const app = useStore((s) => s.app);
  const statuses = useStore((s) => s.statuses);
  const openMethod = useStore((s) => s.openMethod);
  const openSaved = useStore((s) => s.openSaved);
  const setDialog = useStore((s) => s.setDialog);
  const newTab = useStore((s) => s.newTab);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const layout = useStore((s) => s.layout);
  const setLayout = useStore((s) => s.setLayout);
  const setSidebarView = useStore((s) => s.setSidebarView);
  const loadSource = useStore((s) => s.loadSource);
  const refreshState = useStore((s) => s.refreshState);
  const activeTabId = useStore((s) => s.activeTabId);
  const selectServer = useStore((s) => s.selectServer);

  const run = (fn: () => void) => {
    setPalette(false);
    fn();
  };

  const sources = app?.sources ?? [];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setPalette}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px]" />
        <DialogPrimitive.Content aria-describedby={undefined}
          className="fixed left-1/2 top-[16%] z-50 w-[620px] max-w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-popover)] shadow-2xl slide-in">
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <Command loop>
            <Command.Input autoFocus placeholder="Search methods, saved requests, servers and actions…" />
            <Command.List>
              <Command.Empty>No results.</Command.Empty>
              <Command.Group heading="Methods">
                {sources.flatMap((src) =>
                  (statuses[src.id]?.services ?? []).flatMap((svc) =>
                    svc.methods.map((m) => (
                      <Command.Item key={`${src.id}${m.fullMethod}`} value={`${m.name} ${svc.name} ${src.name} ${m.fullMethod}`}
                        onSelect={() => run(() => openMethod(src.id, m.fullMethod))}>
                        <KindBadge kind={m.kind} className="w-[34px] justify-center" />
                        <span className="font-medium">{m.name}</span>
                        <span className="truncate text-[11px] text-[var(--color-muted-foreground)]">{shortName(svc.name)} · {src.name}</span>
                      </Command.Item>
                    )),
                  ),
                )}
              </Command.Group>
              {(app?.collections ?? []).some((c) => c.requests.length) && (
                <Command.Group heading="Saved requests">
                  {(app?.collections ?? []).flatMap((c) =>
                    c.requests.map((r) => (
                      <Command.Item key={r.id} value={`saved ${r.name} ${c.name} ${r.method}`} onSelect={() => run(() => openSaved(c.id, r))}>
                        <Star className="h-3.5 w-3.5 text-amber-500" />
                        <span className="font-medium">{r.name}</span>
                        <span className="text-[11px] text-[var(--color-muted-foreground)]">{c.name}</span>
                      </Command.Item>
                    )),
                  )}
                </Command.Group>
              )}
              {activeTabId && (app?.servers ?? []).length > 0 && (
                <Command.Group heading="Send to server">
                  {(app?.servers ?? []).map((s) => (
                    <Command.Item key={s.id} value={`server ${s.name} ${s.address}`} onSelect={() => run(() => selectServer(activeTabId, s.id))}>
                      <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                      <span className="font-medium">{s.name}</span>
                      <span className="font-mono text-[11px] text-[var(--color-muted-foreground)]">{s.address}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {(app?.environments ?? []).length > 0 && (
                <Command.Group heading="Environments">
                  {(app?.environments ?? []).map((e) => (
                    <Command.Item key={e.id} value={`environment ${e.name}`}
                      onSelect={() => run(async () => { await api.setActiveEnvironment(e.id); refreshState(); })}>
                      <Variable className="h-3.5 w-3.5" style={{ color: e.color }} />Use {e.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Actions">
                <Command.Item onSelect={() => run(newTab)}><Plus className="h-3.5 w-3.5" />New tab</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'source', kind: 'files' }))}><FileCode2 className="h-3.5 w-3.5" />Add proto files</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'source', kind: 'folder' }))}><FolderTree className="h-3.5 w-3.5" />Add proto folder</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'source', kind: 'reflection' }))}><Radio className="h-3.5 w-3.5" />Add server reflection source</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'servers' }))}><Server className="h-3.5 w-3.5" />Manage servers</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'environments' }))}><Variable className="h-3.5 w-3.5" />Manage environments</Command.Item>
                <Command.Item onSelect={() => run(() => sources.forEach((s) => loadSource(s.id, true)))}><RefreshCw className="h-3.5 w-3.5" />Reload all sources</Command.Item>
                <Command.Item onSelect={() => run(() => setSidebarView('history'))}><History className="h-3.5 w-3.5" />Show history</Command.Item>
                <Command.Item onSelect={() => run(() => setTheme(theme === 'dark' ? 'light' : 'dark'))}>
                  {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}Switch to {theme === 'dark' ? 'light' : 'dark'} theme
                </Command.Item>
                <Command.Item onSelect={() => run(() => setLayout(layout === 'horizontal' ? 'vertical' : 'horizontal'))}><Columns2 className="h-3.5 w-3.5" />Toggle request/response layout</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'settings' }))}><Settings className="h-3.5 w-3.5" />Settings</Command.Item>
                <Command.Item onSelect={() => run(() => setDialog({ type: 'shortcuts' }))}><Keyboard className="h-3.5 w-3.5" />Keyboard shortcuts</Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
