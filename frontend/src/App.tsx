import { useEffect } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { useHotkeys } from 'react-hotkeys-hook';
import { Toaster, toast } from 'sonner';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { useActiveTab, useStore } from '@/lib/store';
import { onEvent } from '@/lib/api';
import type { SourceReloaded, SourceStatus, StreamEvent } from '@/lib/types';
import { Sidebar } from '@/components/Sidebar';
import { TabBar } from '@/components/TabBar';
import { RequestBar } from '@/components/RequestBar';
import { RequestPanel } from '@/components/RequestPanel';
import { ResponsePanel } from '@/components/ResponsePanel';
import { Welcome } from '@/components/Welcome';
import { StatusBar } from '@/components/StatusBar';
import { CommandPalette } from '@/components/CommandPalette';
import { Dialogs, saveTabToCollection } from '@/components/Dialogs';

export default function App() {
  const theme = useStore((s) => s.theme);
  const layout = useStore((s) => s.layout);
  const tab = useActiveTab();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const s = useStore.getState();
    s.refreshState().then(() => useStore.getState().loadAllSources());
    s.refreshHistory();

    const offs = [
      onEvent<SourceStatus>('source:status', (st) => useStore.getState().setStatus(st)),
      onEvent<SourceReloaded>('source:reloaded', (ev) => {
        useStore.getState().forgetDetails(ev.sourceId);
        if (ev.state === 'ready') toast.success(`${ev.name} reloaded`, { description: 'Proto files changed on disk; requests now use the latest definitions.' });
        else toast.error(`${ev.name} no longer compiles`, { description: ev.error.split('\n')[0] });
      }),
      onEvent<StreamEvent>('stream:event', (ev) => useStore.getState().onStreamEvent(ev)),
      onEvent('history:changed', () => useStore.getState().refreshHistory()),
      onEvent<string[]>('files:dropped', (paths) => {
        if (paths?.length) useStore.getState().setDialog({ type: 'source', paths });
      }),
      onEvent<string>('menu:action', (action) => handleMenu(action)),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  // Keys the native menu does not own.
  // Inside the request editor, Monaco handles these keys itself (see JsonEditor).
  useHotkeys('shift+enter, mod+enter', (e) => {
    e.preventDefault();
    const { activeTabId, send, dialog, paletteOpen } = useStore.getState();
    if (dialog || paletteOpen) return;
    if (activeTabId) send(activeTabId);
  }, { enableOnFormTags: ['INPUT', 'SELECT'] });
  useHotkeys('ctrl+tab, ctrl+shift+tab', (e) => {
    e.preventDefault();
    const { tabs, activeTabId, setActiveTab } = useStore.getState();
    if (tabs.length < 2) return;
    const i = tabs.findIndex((t) => t.id === activeTabId);
    const next = (i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length;
    setActiveTab(tabs[next].id);
  }, { enableOnFormTags: true });
  // The native menu also binds ⌘K; both only open the palette, so firing twice is harmless.
  useHotkeys('mod+k', (e) => { e.preventDefault(); useStore.getState().setPalette(true); }, { enableOnFormTags: true });

  const horizontal = layout === 'horizontal';

  return (
    <TooltipPrimitive.Provider>
      <div className="flex h-full flex-col">
        <PanelGroup direction="horizontal" autoSaveId="grpc-inspector-main" className="min-h-0 flex-1">
          <Panel defaultSize={20} minSize={14} maxSize={36}>
            <Sidebar />
          </Panel>
          <PanelResizeHandle className="resize-h" />
          <Panel minSize={40}>
            <div className="flex h-full flex-col bg-[var(--color-background)]">
              <TabBar />
              {tab?.method ? (
                <>
                  <RequestBar tab={tab} />
                  <PanelGroup key={layout} direction={horizontal ? 'horizontal' : 'vertical'} autoSaveId={`grpc-inspector-split-${layout}`} className="min-h-0 flex-1">
                    <Panel defaultSize={50} minSize={20}>
                      <RequestPanel tab={tab} />
                    </Panel>
                    <PanelResizeHandle className={horizontal ? 'resize-h' : 'resize-v'} />
                    <Panel defaultSize={50} minSize={20}>
                      <ResponsePanel tab={tab} />
                    </Panel>
                  </PanelGroup>
                </>
              ) : (
                <Welcome />
              )}
            </div>
          </Panel>
        </PanelGroup>
        <StatusBar />
      </div>
      <CommandPalette />
      <Dialogs />
      <Toaster position="bottom-right" theme={theme} offset={36}
        toastOptions={{
          style: {
            fontFamily: 'var(--font-sans)', fontSize: '12.5px', background: 'var(--color-popover)',
            color: 'var(--color-foreground)', border: '1px solid var(--color-border)',
          },
        }} />
    </TooltipPrimitive.Provider>
  );
}

function handleMenu(action: string) {
  const s = useStore.getState();
  const active = s.tabs.find((t) => t.id === s.activeTabId);
  switch (action) {
    case 'new-tab': return s.newTab();
    case 'close-tab': return active && s.closeTab(active.id);
    case 'import-files': return s.setDialog({ type: 'source', kind: 'files' });
    case 'import-folder': return s.setDialog({ type: 'source', kind: 'folder' });
    case 'add-reflection': return s.setDialog({ type: 'source', kind: 'reflection' });
    case 'settings': return s.setDialog({ type: 'settings' });
    case 'palette': return s.setPalette(true);
    case 'environments': return s.setDialog({ type: 'environments' });
    case 'history': return s.setSidebarView('history');
    case 'shortcuts': return s.setDialog({ type: 'shortcuts' });
    case 'save-request':
      if (!active?.method) return;
      // A tab opened from a collection saves in place; anything else asks where.
      if (active.saved) {
        saveTabToCollection(active.id, active.saved.collectionId, active.saved.name)
          .then(() => toast.success(`Saved "${active.saved!.name}"`))
          .catch((err) => toast.error(String(err)));
        return;
      }
      return s.setDialog({ type: 'save-request', tabId: active.id });
  }
}
