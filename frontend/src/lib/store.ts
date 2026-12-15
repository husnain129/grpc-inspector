import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { toast } from 'sonner';
import { api, errorMessage } from './api';
import {
  emptyTLS,
  type AppState, type CallResult, type HistoryEntry, type InvokeRequest, type MetadataEntry,
  type MethodDetail, type MethodKind, type SavedRequest, type SourceStatus, type StreamEvent, type TLSConfig,
} from './types';
import { methodParts, uid } from './utils';

export type ReqView = 'body' | 'metadata' | 'options' | 'docs';
export type ResView = 'body' | 'stream' | 'headers' | 'trailers' | 'details';

export interface Tab {
  id: string;
  sourceId: string;
  method: string; // /pkg.Service/Method; empty for a blank tab
  kind: MethodKind;
  // A saved server supplies the address and TLS; empty means the custom address below.
  serverId: string;
  address: string;
  tls: TLSConfig;
  metadata: MetadataEntry[];
  body: string;
  timeoutMs: number;
  saved: { collectionId: string; requestId: string; name: string } | null;
  dirty: boolean;
  running: boolean;
  requestId: string;
  streamOpen: boolean;
  response: CallResult | null;
  events: StreamEvent[];
  reqView: ReqView;
  resView: ResView;
}

export type Dialog =
  | { type: 'source'; kind?: 'files' | 'folder' | 'url' | 'reflection'; editId?: string; paths?: string[] }
  | { type: 'environments' }
  | { type: 'servers'; editId?: string; create?: boolean }
  | { type: 'settings' }
  | { type: 'save-request'; tabId: string }
  | { type: 'grpcurl'; command: string }
  | { type: 'shortcuts' }
  | null;

export type SidebarView = 'services' | 'collections' | 'history';

const MAX_EVENTS = 2000;

interface Store {
  // Backend data (not persisted)
  app: AppState | null;
  statuses: Record<string, SourceStatus>;
  history: HistoryEntry[];
  details: Record<string, MethodDetail>;

  // UI state (persisted)
  tabs: Tab[];
  activeTabId: string;
  theme: 'dark' | 'light';
  sidebarView: SidebarView;
  expanded: Record<string, boolean>;
  layout: 'horizontal' | 'vertical';
  lastServerId: string;

  // Ephemeral UI
  dialog: Dialog;
  paletteOpen: boolean;

  refreshState: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  loadAllSources: () => Promise<void>;
  loadSource: (id: string, force?: boolean) => Promise<SourceStatus | undefined>;
  setStatus: (s: SourceStatus) => void;
  fetchDetail: (sourceId: string, method: string) => Promise<MethodDetail | undefined>;

  openMethod: (sourceId: string, method: string, opts?: { newTab?: boolean }) => Promise<void>;
  openSaved: (collectionId: string, req: SavedRequest) => void;
  openHistory: (entry: HistoryEntry) => void;
  newTab: () => void;
  closeTab: (id: string) => void;
  closeOtherTabs: (id: string) => void;
  duplicateTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  updateTab: (id: string, patch: Partial<Tab>, markDirty?: boolean) => void;
  resetBody: (id: string) => Promise<void>;

  send: (id: string) => Promise<void>;
  sendStreamMessage: (id: string) => Promise<void>;
  endStream: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  onStreamEvent: (ev: StreamEvent) => void;
  buildRequest: (tab: Tab) => InvokeRequest;

  setDialog: (d: Dialog) => void;
  setPalette: (open: boolean) => void;
  setTheme: (t: 'dark' | 'light') => void;
  setSidebarView: (v: SidebarView) => void;
  toggleExpanded: (key: string, value?: boolean) => void;
  setLayout: (l: 'horizontal' | 'vertical') => void;
  selectServer: (tabId: string, serverId: string) => void;
  forgetDetails: (sourceId: string) => void;
}

const detailKey = (sourceId: string, method: string) => `${sourceId}|${method}`;

function blankTab(app: AppState | null): Tab {
  return {
    id: uid(),
    sourceId: '',
    method: '',
    kind: 'unary',
    serverId: '',
    address: '',
    tls: emptyTLS(),
    metadata: [{ key: '', value: '', enabled: true }],
    body: '{}',
    timeoutMs: app?.settings.defaultTimeoutMs ?? 30000,
    saved: null,
    dirty: false,
    running: false,
    requestId: '',
    streamOpen: false,
    response: null,
    events: [],
    reqView: 'body',
    resView: 'body',
  };
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      app: null,
      statuses: {},
      history: [],
      details: {},
      tabs: [],
      activeTabId: '',
      theme: 'dark',
      sidebarView: 'services',
      expanded: {},
      layout: 'horizontal',
      lastServerId: '',
      dialog: null,
      paletteOpen: false,

      refreshState: async () => {
        try {
          const app = await api.getState();
          set({ app });
        } catch (err) {
          toast.error('Could not read app state', { description: errorMessage(err) });
        }
      },

      refreshHistory: async () => {
        try {
          set({ history: await api.history() });
        } catch {
          /* the backend is not ready yet */
        }
      },

      loadAllSources: async () => {
        const app = get().app;
        if (!app) return;
        await Promise.all(app.sources.map((s) => get().loadSource(s.id)));
      },

      loadSource: async (id, force = false) => {
        try {
          const status = await api.loadSource(id, force);
          get().setStatus(status);
          // Schemas may have changed: drop cached details for this source.
          if (force) get().forgetDetails(id);
          return status;
        } catch (err) {
          toast.error('Loading source failed', { description: errorMessage(err) });
          return undefined;
        }
      },

      setStatus: (s) => set({ statuses: { ...get().statuses, [s.sourceId]: s } }),

      fetchDetail: async (sourceId, method) => {
        const key = detailKey(sourceId, method);
        const cached = get().details[key];
        if (cached) return cached;
        try {
          const detail = await api.methodDetail(sourceId, method);
          set({ details: { ...get().details, [key]: detail } });
          return detail;
        } catch (err) {
          toast.error('Could not read method', { description: errorMessage(err) });
          return undefined;
        }
      },

      openMethod: async (sourceId, method, opts) => {
        const { tabs, app } = get();
        const existing = tabs.find((t) => t.sourceId === sourceId && t.method === method && !t.saved);
        if (existing && !opts?.newTab) {
          set({ activeTabId: existing.id });
          return;
        }
        const detail = await get().fetchDetail(sourceId, method);
        if (!detail) return;
        const source = app?.sources.find((s) => s.id === sourceId);
        const active = get().tabs.find((t) => t.id === get().activeTabId);
        const servers = app?.servers ?? [];
        // Keep using the server picked last; a reflection source's own server comes first.
        const serverId =
          (active?.serverId && servers.some((x) => x.id === active.serverId) && active.serverId) ||
          (!source?.address && servers.some((x) => x.id === get().lastServerId) && get().lastServerId) ||
          (!source?.address && servers[0]?.id) ||
          '';
        const tab: Tab = {
          ...blankTab(app),
          sourceId,
          method,
          kind: detail.method.kind,
          serverId,
          address: source?.address || active?.address || 'localhost:50051',
          tls: source?.tls?.mode ? { ...source.tls } : active ? { ...active.tls } : emptyTLS(),
          metadata: active?.metadata?.some((m) => m.key) ? active.metadata.map((m) => ({ ...m })) : [{ key: '', value: '', enabled: true }],
          body: detail.template,
        };
        // A blank, untouched active tab is reused instead of piling up tabs.
        const reuse = active && !active.method && !active.dirty && !opts?.newTab;
        set({
          tabs: reuse ? get().tabs.map((t) => (t.id === active!.id ? { ...tab, id: active!.id } : t)) : [...get().tabs, tab],
          activeTabId: reuse ? active!.id : tab.id,
        });
      },

      openSaved: (collectionId, req) => {
        const open = get().tabs.find((t) => t.saved?.requestId === req.id);
        if (open) {
          set({ activeTabId: open.id });
          return;
        }
        const tab: Tab = {
          ...blankTab(get().app),
          sourceId: req.sourceId,
          method: req.method,
          serverId: req.serverId ?? '',
          address: req.address,
          tls: { ...emptyTLS(), ...req.tls },
          metadata: req.metadata?.length ? req.metadata : [{ key: '', value: '', enabled: true }],
          body: req.body,
          timeoutMs: req.timeoutMs || get().app?.settings.defaultTimeoutMs || 30000,
          saved: { collectionId, requestId: req.id, name: req.name },
        };
        set({ tabs: [...get().tabs, tab], activeTabId: tab.id });
        get().fetchDetail(req.sourceId, req.method).then((d) => {
          if (d) get().updateTab(tab.id, { kind: d.method.kind });
        });
      },

      openHistory: (entry) => {
        const tab: Tab = {
          ...blankTab(get().app),
          sourceId: entry.sourceId,
          method: entry.method,
          kind: entry.kind,
          serverId: entry.serverId ?? '',
          address: entry.address,
          tls: { ...emptyTLS(), ...entry.tls },
          metadata: entry.metadata?.length ? entry.metadata : [{ key: '', value: '', enabled: true }],
          body: entry.body,
        };
        set({ tabs: [...get().tabs, tab], activeTabId: tab.id });
        get().fetchDetail(entry.sourceId, entry.method);
      },

      newTab: () => {
        const tab = blankTab(get().app);
        set({ tabs: [...get().tabs, tab], activeTabId: tab.id });
      },

      closeTab: (id) => {
        const { tabs, activeTabId } = get();
        const tab = tabs.find((t) => t.id === id);
        if (tab?.running) api.cancelCall(tab.requestId).catch(() => {});
        const idx = tabs.findIndex((t) => t.id === id);
        const next = tabs.filter((t) => t.id !== id);
        let active = activeTabId;
        if (activeTabId === id) active = next[Math.min(idx, next.length - 1)]?.id ?? '';
        set({ tabs: next, activeTabId: active });
      },

      closeOtherTabs: (id) => set({ tabs: get().tabs.filter((t) => t.id === id), activeTabId: id }),

      duplicateTab: (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab) return;
        const copy: Tab = { ...tab, id: uid(), saved: null, running: false, requestId: '', streamOpen: false, response: null, events: [] };
        set({ tabs: [...get().tabs, copy], activeTabId: copy.id });
      },

      setActiveTab: (id) => set({ activeTabId: id }),

      updateTab: (id, patch, markDirty = false) =>
        set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, ...patch, dirty: markDirty ? true : (patch.dirty ?? t.dirty) } : t)) }),

      resetBody: async (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab?.method) return;
        const detail = await get().fetchDetail(tab.sourceId, tab.method);
        if (detail) get().updateTab(id, { body: detail.template }, true);
      },

      buildRequest: (tab) => ({
        requestId: tab.requestId || uid(),
        sourceId: tab.sourceId,
        method: tab.method,
        serverId: tab.serverId,
        address: tab.address,
        tls: tab.tls,
        metadata: tab.metadata.filter((m) => m.key.trim()),
        body: tab.body,
        timeoutMs: tab.timeoutMs,
        environmentId: get().app?.activeEnvironmentId ?? '',
      }),

      send: async (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab || !tab.method || tab.running) return;
        if (tab.serverId && !get().app?.servers.some((x) => x.id === tab.serverId)) {
          get().updateTab(id, { serverId: '' });
          toast.error('The selected server was deleted; pick another one');
          return;
        }
        if (!tab.serverId && !tab.address.trim()) {
          toast.error('Pick a server or enter an address first');
          return;
        }
        const requestId = uid();
        const req = { ...get().buildRequest(tab), requestId };
        get().updateTab(id, { running: true, requestId, response: null, events: [] });

        if (tab.kind === 'unary') {
          try {
            const res = await api.invoke(req);
            if (get().tabs.find((t) => t.id === id)?.requestId !== requestId) return;
            get().updateTab(id, { running: false, response: res, resView: 'body' });
          } catch (err) {
            get().updateTab(id, { running: false });
            toast.error('Call failed', { description: errorMessage(err) });
          }
          get().refreshHistory();
          return;
        }
        try {
          await api.startStream(req, true);
          get().updateTab(id, { streamOpen: tab.kind !== 'server', resView: 'stream' });
        } catch (err) {
          get().updateTab(id, {
            running: false,
            response: {
              requestId, ok: false, code: 'INVALID_REQUEST', codeNum: -1, message: errorMessage(err),
              details: null, body: '', headers: null, trailers: null, durationMs: 0, requestBytes: 0,
              responseBytes: 0, target: '', startedAt: Date.now(), stage: 'prepare', sentMessages: 0, recvMessages: 0,
            },
            resView: 'body',
          });
        }
      },

      sendStreamMessage: async (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab?.streamOpen) return;
        try {
          await api.streamSend(tab.requestId, tab.body);
        } catch (err) {
          toast.error('Message not sent', { description: errorMessage(err) });
        }
      },

      endStream: async (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab?.streamOpen) return;
        try {
          await api.streamCloseSend(tab.requestId);
          get().updateTab(id, { streamOpen: false });
        } catch (err) {
          toast.error('Could not end the stream', { description: errorMessage(err) });
        }
      },

      cancel: async (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab?.running) return;
        await api.cancelCall(tab.requestId).catch(() => {});
      },

      onStreamEvent: (ev) => {
        const tab = get().tabs.find((t) => t.requestId === ev.requestId);
        if (!tab) return;
        const events = tab.events.length >= MAX_EVENTS ? [...tab.events.slice(-MAX_EVENTS + 1), ev] : [...tab.events, ev];
        if (ev.type === 'end') {
          get().updateTab(tab.id, { events, running: false, streamOpen: false, response: ev.result });
          get().refreshHistory();
        } else {
          get().updateTab(tab.id, { events });
        }
      },

      setDialog: (dialog) => set({ dialog }),
      setPalette: (paletteOpen) => set({ paletteOpen }),
      setTheme: (theme) => set({ theme }),
      setSidebarView: (sidebarView) => set({ sidebarView }),
      toggleExpanded: (key, value) => set({ expanded: { ...get().expanded, [key]: value ?? !get().expanded[key] } }),
      setLayout: (layout) => set({ layout }),
      selectServer: (tabId, serverId) => {
        get().updateTab(tabId, { serverId }, true);
        if (serverId) set({ lastServerId: serverId });
      },
      forgetDetails: (sourceId) => {
        const details = { ...get().details };
        for (const key of Object.keys(details)) if (key.startsWith(`${sourceId}|`)) delete details[key];
        set({ details });
      },
    }),
    {
      name: 'grpc-inspector-ui',
      version: 1,
      partialize: (s) => ({
        tabs: s.tabs.map((t) => ({ ...t, running: false, streamOpen: false, events: t.events.slice(-200) })),
        activeTabId: s.activeTabId,
        theme: s.theme,
        sidebarView: s.sidebarView,
        expanded: s.expanded,
        layout: s.layout,
        lastServerId: s.lastServerId,
      }),
    },
  ),
);

export const useActiveTab = () =>
  useStore((s) => s.tabs.find((t) => t.id === s.activeTabId));

export function tabTitle(tab: Tab): string {
  if (tab.saved) return tab.saved.name;
  if (!tab.method) return 'New request';
  return methodParts(tab.method).method;
}

// A stable empty list for selectors: returning a fresh [] from a selector re-renders forever.
export const EMPTY: never[] = [];
