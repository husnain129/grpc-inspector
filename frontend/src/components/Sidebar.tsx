import { EMPTY } from '@/lib/store';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle, ChevronDown, ChevronRight, Clock, FileCode2, FolderOpen, FolderTree, Globe, History,
  Layers, Link2, Loader2, MoreHorizontal, Pencil, Plus, Radio, RefreshCw, Search, Server, Settings, Star, Trash2, X,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { api, errorMessage } from '@/lib/api';
import type { Collection, HistoryEntry, MethodKind, Source, SourceStatus } from '@/lib/types';
import { cn, codeTone, formatDuration, isMac, methodParts, MOD, shortName, timeAgo } from '@/lib/utils';
import { EmptyState, KindBadge, Segmented, Tip } from './ui/misc';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from './ui/menu';
import { Button } from './ui/button';
import { EnvironmentSwitcher } from './EnvironmentSwitcher';
import { Logo } from './Logo';

const KIND_ICON: Record<Source['kind'], React.ElementType> = {
  files: FileCode2,
  folder: FolderTree,
  url: Link2,
  reflection: Radio,
};

export function Sidebar() {
  const sidebarView = useStore((s) => s.sidebarView);
  const setSidebarView = useStore((s) => s.setSidebarView);
  const setPalette = useStore((s) => s.setPalette);
  const setDialog = useStore((s) => s.setDialog);
  const history = useStore((s) => s.history);
  const collections = useStore((s) => s.app?.collections ?? EMPTY);
  const servers = useStore((s) => s.app?.servers ?? EMPTY);
  const [query, setQuery] = useState('');

  return (
    <div className="flex h-full flex-col bg-[var(--color-sidebar)]">
      {/* Title bar: on macOS it leaves room for the window buttons and drags the window. */}
      <div className={cn('drag flex h-[52px] shrink-0 items-center gap-2 border-b border-[var(--color-sidebar-border)] pr-2', isMac ? 'pl-[88px]' : 'pl-3')}>
        <Logo className="h-[22px] w-[22px] drop-shadow" />
        <span className="flex-1 truncate text-[13px] font-semibold tracking-tight">gRPC Inspector</span>
        <Tip content={<span>Command palette <span className="font-mono">{MOD}K</span></span>}>
          <button className="no-drag flex h-6 w-6 items-center justify-center rounded-md text-[var(--color-muted-foreground)] transition-colors hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]"
            onClick={() => setPalette(true)}>
            <Search className="h-3.5 w-3.5" />
          </button>
        </Tip>
      </div>

      <div className="space-y-2 border-b border-[var(--color-sidebar-border)] px-2.5 py-2.5">
        <EnvironmentSwitcher />
        <Segmented
          value={sidebarView}
          onChange={setSidebarView}
          options={[
            { value: 'services', label: <><Layers className="h-3 w-3" />Services</> },
            { value: 'collections', label: <><Star className="h-3 w-3" />Saved</>, count: collections.reduce((n, c) => n + c.requests.length, 0) },
            { value: 'history', label: <><History className="h-3 w-3" />History</> },
          ]}
        />
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={sidebarView === 'services' ? 'Filter methods…' : sidebarView === 'collections' ? 'Filter saved requests…' : 'Filter history…'}
            spellCheck={false}
            className="h-7 w-full rounded-md border border-transparent bg-[var(--color-muted)] pl-7 pr-6 text-[11.5px] outline-none placeholder:text-[var(--color-muted-foreground)] focus:border-[var(--color-primary)]/50"
          />
          {query && (
            <button className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]" onClick={() => setQuery('')}>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {sidebarView === 'services' && <ServicesTree query={query} />}
        {sidebarView === 'collections' && <CollectionsList query={query} collections={collections} />}
        {sidebarView === 'history' && <HistoryList query={query} history={history} />}
      </div>

      <div className="flex items-center gap-1 border-t border-[var(--color-sidebar-border)] p-2">
        <Menu>
          <MenuTrigger asChild>
            <Button size="sm" className="flex-1"><Plus />Add proto source</Button>
          </MenuTrigger>
          <MenuContent className="w-60">
            <MenuLabel>Track files on disk</MenuLabel>
            <MenuItem icon={FileCode2} shortcut={`${MOD}O`} onSelect={() => setDialog({ type: 'source', kind: 'files' })}>Proto files…</MenuItem>
            <MenuItem icon={FolderOpen} onSelect={() => setDialog({ type: 'source', kind: 'folder' })}>Proto folder…</MenuItem>
            <MenuSeparator />
            <MenuLabel>Remote</MenuLabel>
            <MenuItem icon={Radio} onSelect={() => setDialog({ type: 'source', kind: 'reflection' })}>Server reflection…</MenuItem>
            <MenuItem icon={Globe} onSelect={() => setDialog({ type: 'source', kind: 'url' })}>Proto file URL…</MenuItem>
          </MenuContent>
        </Menu>
        <Tip content={`Servers (${servers.length})`} side="top">
          <Button variant="ghost" size="icon" onClick={() => setDialog({ type: 'servers' })}><Server /></Button>
        </Tip>
        <Tip content={`Settings  ${MOD},`} side="top">
          <Button variant="ghost" size="icon" onClick={() => setDialog({ type: 'settings' })}><Settings /></Button>
        </Tip>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ServicesTree({ query }: { query: string }) {
  const sources = useStore((s) => s.app?.sources ?? EMPTY);
  const statuses = useStore((s) => s.statuses);
  const setDialog = useStore((s) => s.setDialog);

  if (sources.length === 0) {
    return (
      <EmptyState icon={FileCode2} title="No proto sources yet"
        description="Add .proto files or a folder (tracked on disk and reloaded when they change), a server with reflection, or a URL.">
        <div className="flex flex-col gap-1.5">
          <Button size="sm" onClick={() => setDialog({ type: 'source', kind: 'files' })}><FileCode2 />Select proto files</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ type: 'source', kind: 'reflection' })}><Radio />Use server reflection</Button>
        </div>
      </EmptyState>
    );
  }
  return (
    <div className="space-y-0.5">
      {sources.map((src) => (
        <SourceNode key={src.id} source={src} status={statuses[src.id]} query={query.trim().toLowerCase()} />
      ))}
    </div>
  );
}

function SourceNode({ source, status, query }: { source: Source; status?: SourceStatus; query: string }) {
  const expanded = useStore((s) => s.expanded[`src:${source.id}`] ?? true);
  const toggle = useStore((s) => s.toggleExpanded);
  const loadSource = useStore((s) => s.loadSource);
  const setDialog = useStore((s) => s.setDialog);
  const refreshState = useStore((s) => s.refreshState);
  const Icon = KIND_ICON[source.kind];
  const state = status?.state ?? 'idle';

  const services = useMemo(() => {
    const list = status?.services ?? [];
    if (!query) return list;
    return list
      .map((svc) => ({
        ...svc,
        methods: svc.methods.filter((m) =>
          `${svc.name}.${m.name} ${m.inputType} ${m.outputType}`.toLowerCase().includes(query)),
      }))
      .filter((svc) => svc.methods.length > 0);
  }, [status, query]);

  if (query && services.length === 0) return null;
  const open = expanded || !!query;

  const remove = async () => {
    try {
      await api.deleteSource(source.id);
      await refreshState();
      toast.success(`Removed ${source.name}`);
    } catch (err) {
      toast.error('Could not remove source', { description: errorMessage(err) });
    }
  };

  return (
    <div>
      <div className="group mx-1.5 flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-1.5 hover:bg-[var(--color-muted)]"
        onClick={() => toggle(`src:${source.id}`, !expanded)}>
        {open ? <ChevronDown className="h-3 w-3 shrink-0 text-[var(--color-muted-foreground)]" /> : <ChevronRight className="h-3 w-3 shrink-0 text-[var(--color-muted-foreground)]" />}
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: source.color || 'var(--color-primary)' }} />
        <Icon className="h-3 w-3 shrink-0 text-[var(--color-muted-foreground)]" />
        <span className="flex-1 truncate text-xs font-medium">{source.name}</span>
        {state === 'loading' && <Loader2 className="h-3 w-3 animate-spin text-[var(--color-muted-foreground)]" />}
        {state === 'error' && <AlertTriangle className="h-3 w-3 text-red-500" />}
        {state === 'ready' && status!.warnings.length > 0 && (
          <Tip content={`${status!.warnings.length} warning(s)`}><AlertTriangle className="h-3 w-3 text-amber-500" /></Tip>
        )}
        {state === 'ready' && (
          <span className="font-mono text-[10px] text-[var(--color-muted-foreground)] group-hover:hidden">{status!.methodCount}</span>
        )}
        <Menu>
          <MenuTrigger asChild>
            <button className="hidden h-5 w-5 items-center justify-center rounded text-[var(--color-muted-foreground)] hover:bg-[var(--color-background)] hover:text-[var(--color-foreground)] group-hover:flex data-[state=open]:flex"
              onClick={(e) => e.stopPropagation()}>
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={RefreshCw} onSelect={() => loadSource(source.id, true)}>Reload now</MenuItem>
            <MenuItem icon={Pencil} onSelect={() => setDialog({ type: 'source', editId: source.id })}>Edit source…</MenuItem>
            <MenuSeparator />
            <MenuItem icon={Trash2} destructive onSelect={remove}>Remove</MenuItem>
          </MenuContent>
        </Menu>
      </div>

      {open && (
        <div className="ml-[18px] border-l border-[var(--color-sidebar-border)] pl-1">
          {state === 'error' && (
            <div className="selectable mx-1.5 my-1 max-h-40 overflow-auto rounded-md border border-red-500/25 bg-red-500/8 p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap text-red-500">
              {status!.error}
              <button className="mt-1.5 flex items-center gap-1 font-sans text-[10.5px] font-medium text-[var(--color-foreground)] hover:underline"
                onClick={() => loadSource(source.id, true)}>
                <RefreshCw className="h-3 w-3" />Retry
              </button>
            </div>
          )}
          {state === 'idle' && <div className="px-2 py-1 text-[11px] text-[var(--color-muted-foreground)]">Not loaded</div>}
          {state === 'loading' && !status?.services?.length && (
            <div className="space-y-1.5 px-2 py-1.5">{[60, 80, 50].map((w) => <div key={w} className="skeleton h-3" style={{ width: `${w}%` }} />)}</div>
          )}
          {services.map((svc) => (
            <ServiceNode key={svc.name} sourceId={source.id} name={svc.name} pkg={svc.package} comment={svc.comment}
              methods={svc.methods} forceOpen={!!query} />
          ))}
        </div>
      )}
    </div>
  );
}

function ServiceNode({ sourceId, name, pkg, comment, methods, forceOpen }: {
  sourceId: string; name: string; pkg: string; comment: string;
  methods: { name: string; fullMethod: string; kind: MethodKind; comment: string; deprecated: boolean; inputType: string; outputType: string }[];
  forceOpen: boolean;
}) {
  const key = `svc:${sourceId}:${name}`;
  const expanded = useStore((s) => s.expanded[key] ?? true);
  const toggle = useStore((s) => s.toggleExpanded);
  const openMethod = useStore((s) => s.openMethod);
  const activeMethod = useStore((s) => {
    const t = s.tabs.find((x) => x.id === s.activeTabId);
    return t && t.sourceId === sourceId ? t.method : '';
  });
  const open = expanded || forceOpen;

  return (
    <div>
      <Tip content={<div className="space-y-0.5"><div className="font-mono">{name}</div>{comment && <div className="text-[var(--color-muted-foreground)]">{comment}</div>}</div>} side="right">
        <div className="mx-1 flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-1.5 hover:bg-[var(--color-muted)]" onClick={() => toggle(key, !expanded)}>
          {open ? <ChevronDown className="h-3 w-3 shrink-0 text-[var(--color-muted-foreground)]" /> : <ChevronRight className="h-3 w-3 shrink-0 text-[var(--color-muted-foreground)]" />}
          <span className="flex-1 truncate text-[11.5px]">
            {pkg && <span className="text-[var(--color-muted-foreground)]">{pkg}.</span>}
            <span className="font-medium">{shortName(name)}</span>
          </span>
        </div>
      </Tip>
      {open && methods.map((m) => (
        <div key={m.fullMethod}
          title={[m.comment, `${shortName(m.inputType)} → ${shortName(m.outputType)}`].filter(Boolean).join('\n\n')}
          onClick={() => openMethod(sourceId, m.fullMethod)}
          onDoubleClick={() => openMethod(sourceId, m.fullMethod, { newTab: true })}
          className={cn('mx-1 ml-4 flex h-6 cursor-pointer items-center gap-2 rounded-md px-1.5 transition-colors',
            activeMethod === m.fullMethod
              ? 'bg-[var(--color-accent)] text-[var(--color-accent-foreground)]'
              : 'text-[var(--color-foreground)]/85 hover:bg-[var(--color-muted)]')}>
          <KindBadge kind={m.kind} className="w-[34px] justify-center" />
          <span className={cn('truncate text-[11.5px]', m.deprecated && 'line-through opacity-60')}>{m.name}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function CollectionsList({ query, collections }: { query: string; collections: Collection[] }) {
  const openSaved = useStore((s) => s.openSaved);
  const refreshState = useStore((s) => s.refreshState);
  const expandedMap = useStore((s) => s.expanded);
  const toggle = useStore((s) => s.toggleExpanded);
  const statuses = useStore((s) => s.statuses);
  const activeSaved = useStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.saved?.requestId);
  const q = query.trim().toLowerCase();

  const kindOf = (sourceId: string, method: string): MethodKind => {
    for (const svc of statuses[sourceId]?.services ?? []) {
      const m = svc.methods.find((x) => x.fullMethod === method);
      if (m) return m.kind;
    }
    return 'unary';
  };

  const create = async () => {
    const name = window.prompt('Collection name');
    if (!name?.trim()) return;
    try {
      await api.saveCollection({ id: '', name, requests: [], createdAt: 0 });
      await refreshState();
    } catch (err) {
      toast.error('Could not create collection', { description: errorMessage(err) });
    }
  };

  if (collections.length === 0) {
    return (
      <EmptyState icon={Star} title="No saved requests"
        description={<>Save a request with <span className="font-mono">{MOD}S</span> to keep it in a collection.</>}>
        <Button size="sm" variant="outline" onClick={create}><Plus />New collection</Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-0.5">
      {collections.map((c) => {
        const requests = c.requests.filter((r) => !q || `${r.name} ${r.method}`.toLowerCase().includes(q));
        if (q && requests.length === 0) return null;
        const open = (expandedMap[`col:${c.id}`] ?? true) || !!q;
        return (
          <div key={c.id}>
            <div className="group mx-1.5 flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-1.5 hover:bg-[var(--color-muted)]"
              onClick={() => toggle(`col:${c.id}`, !open)}>
              {open ? <ChevronDown className="h-3 w-3 text-[var(--color-muted-foreground)]" /> : <ChevronRight className="h-3 w-3 text-[var(--color-muted-foreground)]" />}
              <FolderOpen className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              <span className="flex-1 truncate text-xs font-medium">{c.name}</span>
              <span className="font-mono text-[10px] text-[var(--color-muted-foreground)] group-hover:hidden">{c.requests.length}</span>
              <Menu>
                <MenuTrigger asChild>
                  <button className="hidden h-5 w-5 items-center justify-center rounded text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] group-hover:flex data-[state=open]:flex"
                    onClick={(e) => e.stopPropagation()}>
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem icon={Pencil} onSelect={async () => {
                    const name = window.prompt('Rename collection', c.name);
                    if (!name?.trim()) return;
                    await api.saveCollection({ ...c, name }).catch((e) => toast.error(errorMessage(e)));
                    refreshState();
                  }}>Rename…</MenuItem>
                  <MenuItem icon={Trash2} destructive onSelect={async () => {
                    if (!window.confirm(`Delete "${c.name}" and its ${c.requests.length} request(s)?`)) return;
                    await api.deleteCollection(c.id).catch((e) => toast.error(errorMessage(e)));
                    refreshState();
                  }}>Delete collection</MenuItem>
                </MenuContent>
              </Menu>
            </div>
            {open && (
              <div className="ml-[18px] border-l border-[var(--color-sidebar-border)] pl-1">
                {requests.length === 0 && <div className="px-2 py-1 text-[11px] text-[var(--color-muted-foreground)]">Empty</div>}
                {requests.map((r) => (
                  <div key={r.id} onClick={() => openSaved(c.id, r)}
                    className={cn('group/req mx-1 flex h-6 cursor-pointer items-center gap-2 rounded-md px-1.5',
                      activeSaved === r.id ? 'bg-[var(--color-accent)] text-[var(--color-accent-foreground)]' : 'hover:bg-[var(--color-muted)]')}>
                    <KindBadge kind={kindOf(r.sourceId, r.method)} className="w-[34px] justify-center" />
                    <span className="flex-1 truncate text-[11.5px]" title={r.method}>{r.name}</span>
                    <button className="hidden text-[var(--color-muted-foreground)] hover:text-red-500 group-hover/req:block"
                      onClick={async (e) => {
                        e.stopPropagation();
                        await api.deleteRequest(c.id, r.id).catch((err) => toast.error(errorMessage(err)));
                        refreshState();
                      }}>
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button className="mx-1.5 mt-1 flex h-7 w-[calc(100%-12px)] items-center gap-1.5 rounded-md px-1.5 text-[11.5px] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]"
        onClick={create}>
        <Plus className="h-3 w-3" />New collection
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function HistoryList({ query, history }: { query: string; history: HistoryEntry[] }) {
  const openHistory = useStore((s) => s.openHistory);
  const refreshHistory = useStore((s) => s.refreshHistory);
  const servers = useStore((s) => s.app?.servers ?? EMPTY);
  const q = query.trim().toLowerCase();
  const items = history.filter((h) => !q || `${h.method} ${h.code} ${h.address}`.toLowerCase().includes(q));

  if (history.length === 0) {
    return <EmptyState icon={Clock} title="No calls yet" description="Every request you send shows up here, with its status and timing." />;
  }
  return (
    <div>
      <div className="flex items-center justify-between px-3 py-1">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">{items.length} calls</span>
        <button className="text-[10.5px] text-[var(--color-muted-foreground)] hover:text-red-500"
          onClick={async () => {
            if (!window.confirm('Clear all history?')) return;
            await api.clearHistory();
            refreshHistory();
          }}>
          Clear
        </button>
      </div>
      {items.map((h) => {
        const tone = codeTone(h.code);
        const { method, service } = methodParts(h.method);
        const server = servers.find((s) => s.id === h.serverId);
        return (
          <div key={h.id} onClick={() => openHistory(h)}
            className="group mx-1.5 flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--color-muted)]">
            <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', tone === 'ok' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : 'bg-red-500')} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[11.5px] font-medium">{method}</span>
                <KindBadge kind={h.kind} />
              </div>
              <div className="truncate text-[10.5px] text-[var(--color-muted-foreground)]">
                {shortName(service)} · {server?.name ?? h.address}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className={cn('font-mono text-[10px]', tone === 'ok' ? 'text-emerald-500' : tone === 'warn' ? 'text-amber-500' : 'text-red-500')}>{h.code}</div>
              <div className="text-[10px] text-[var(--color-muted-foreground)]">{formatDuration(h.durationMs)} · {timeAgo(h.at)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
