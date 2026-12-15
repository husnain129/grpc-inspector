import { useState } from 'react';
import { toast } from 'sonner';
import {
  Check, ChevronDown, Copy, Loader2, Lock, LockOpen, MoreHorizontal, PenLine, Plug, Plus, Save, Server as ServerIcon, Square, Terminal,
} from 'lucide-react';
import { useStore, type Tab } from '@/lib/store';
import { api, copyText, errorMessage } from '@/lib/api';
import type { Server, TLSConfig } from '@/lib/types';
import { cn, formatDuration, methodParts, MOD, shortName } from '@/lib/utils';
import { Button } from './ui/button';
import { KindBadge, Tip } from './ui/misc';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from './ui/menu';

export function TLSIcon({ tls, className }: { tls: TLSConfig; className?: string }) {
  const secure = tls.mode && tls.mode !== 'plaintext';
  const Icon = secure ? Lock : LockOpen;
  return <Icon className={cn('h-3 w-3', secure ? 'text-emerald-500' : 'text-[var(--color-muted-foreground)]', className)} />;
}

const TLS_LABEL: Record<string, string> = { '': 'Plaintext', plaintext: 'Plaintext', tls: 'TLS', insecure: 'TLS (no verify)', mtls: 'mTLS' };

export function RequestBar({ tab }: { tab: Tab }) {
  const app = useStore((s) => s.app);
  const detail = useStore((s) => s.details[`${tab.sourceId}|${tab.method}`]);
  const updateTab = useStore((s) => s.updateTab);
  const selectServer = useStore((s) => s.selectServer);
  const send = useStore((s) => s.send);
  const cancel = useStore((s) => s.cancel);
  const setDialog = useStore((s) => s.setDialog);
  const buildRequest = useStore((s) => s.buildRequest);
  const [testing, setTesting] = useState(false);

  const servers = app?.servers ?? [];
  const server = servers.find((s) => s.id === tab.serverId);
  const source = app?.sources.find((s) => s.id === tab.sourceId);
  const { service, method } = methodParts(tab.method);
  const streaming = tab.kind !== 'unary';

  const testConnection = async () => {
    setTesting(true);
    try {
      const envId = app?.activeEnvironmentId ?? '';
      const rep = server ? await api.testServer(server.id, envId) : await api.testConnection(tab.address, tab.tls, envId);
      if (rep.error) {
        toast.error(`Cannot reach ${rep.target || tab.address}`, { description: rep.error });
      } else {
        const health = rep.health === 'UNIMPLEMENTED' ? 'no health service' : `health: ${rep.health}`;
        toast.success(`Connected to ${rep.target}`, { description: `${formatDuration(rep.latencyMs)} · ${health}` });
      }
    } catch (err) {
      toast.error('Connection test failed', { description: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  };

  const copyGrpcurl = async () => {
    try {
      const cmd = await api.grpcurl(buildRequest(tab));
      setDialog({ type: 'grpcurl', command: cmd });
    } catch (err) {
      toast.error('Could not build command', { description: errorMessage(err) });
    }
  };

  const sendLabel = tab.kind === 'unary' ? 'Send' : tab.kind === 'server' ? 'Start stream' : 'Open stream';

  return (
    <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-background)]">
      {/* Breadcrumb: source › package.Service › Method */}
      <div className="flex h-8 items-center gap-2 px-3 text-[11.5px]">
        {source && (
          <span className="flex items-center gap-1.5 text-[var(--color-muted-foreground)]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: source.color }} />
            {source.name}
            <span className="opacity-50">›</span>
          </span>
        )}
        <span className="truncate text-[var(--color-muted-foreground)]">{service}</span>
        <span className="opacity-50">/</span>
        <span className="font-semibold">{method}</span>
        <KindBadge kind={tab.kind} long />
        {detail && (
          <span className="ml-1 hidden truncate font-mono text-[10.5px] text-[var(--color-muted-foreground)] xl:inline">
            ({shortName(detail.method.inputType)}{tab.kind === 'client' || tab.kind === 'bidi' ? ' stream' : ''}) → {shortName(detail.method.outputType)}
            {tab.kind === 'server' || tab.kind === 'bidi' ? ' stream' : ''}
          </span>
        )}
        <div className="flex-1" />
        {tab.saved && (
          <span className="flex items-center gap-1 text-[10.5px] text-[var(--color-muted-foreground)]">
            <Save className="h-3 w-3" />{tab.saved.name}{tab.dirty && ' • edited'}
          </span>
        )}
      </div>

      {/* Server + address + send */}
      <div className="flex items-center gap-2 px-3 pb-2.5">
        <div className="flex h-9 min-w-0 flex-1 items-center rounded-lg border border-[var(--color-input)] bg-[var(--color-card)] transition-colors focus-within:border-[var(--color-primary)] focus-within:ring-2 focus-within:ring-[var(--color-primary)]/15">
          <ServerPicker tab={tab} servers={servers} onSelect={(id) => selectServer(tab.id, id)} />
          <div className="h-5 w-px bg-[var(--color-border)]" />
          {server ? (
            <button className="group flex h-full min-w-0 flex-1 items-center gap-2 px-3 text-left" onClick={() => setDialog({ type: 'servers', editId: server.id })}>
              <TLSIcon tls={server.tls} />
              <span className="truncate font-mono text-[12px]">{server.address}</span>
              <span className="text-[10px] text-[var(--color-muted-foreground)]">{TLS_LABEL[server.tls.mode]}</span>
              <PenLine className="h-3 w-3 text-[var(--color-muted-foreground)] opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ) : (
            <>
              <input
                value={tab.address}
                onChange={(e) => updateTab(tab.id, { address: e.target.value }, true)}
                onKeyDown={(e) => { if (e.key === 'Enter') send(tab.id); }}
                placeholder="localhost:50051 or https://api.example.com"
                spellCheck={false}
                className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-[12px] outline-none placeholder:font-sans placeholder:text-[var(--color-muted-foreground)]"
              />
              <Menu>
                <MenuTrigger asChild>
                  <button className="mr-1 flex h-6 items-center gap-1 rounded-md px-1.5 text-[10.5px] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]">
                    <TLSIcon tls={tab.tls} />{TLS_LABEL[tab.tls.mode]}<ChevronDown className="h-3 w-3" />
                  </button>
                </MenuTrigger>
                <MenuContent align="end">
                  {(['plaintext', 'tls', 'insecure', 'mtls'] as const).map((mode) => (
                    <MenuItem key={mode} icon={tab.tls.mode === mode ? Check : undefined} className={tab.tls.mode === mode ? '' : 'pl-[30px]'}
                      onSelect={() => {
                        updateTab(tab.id, { tls: { ...tab.tls, mode } }, true);
                        if (mode === 'mtls') updateTab(tab.id, { reqView: 'options' });
                      }}>
                      {TLS_LABEL[mode]}
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            </>
          )}
          <Tip content="Test connection">
            <button onClick={testConnection} disabled={testing}
              className="mr-1.5 flex h-6 w-6 items-center justify-center rounded-md text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]">
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
            </button>
          </Tip>
        </div>

        {tab.running ? (
          <Button size="lg" variant="destructive" className="w-[132px]" onClick={() => cancel(tab.id)}>
            <Square className="fill-current" />{streaming ? 'Cancel stream' : 'Cancel'}
          </Button>
        ) : (
          <Tip content={`Send  ⇧↵ or ${MOD}↵`}>
            <Button size="lg" className="w-[132px]" onClick={() => send(tab.id)} disabled={!tab.method}>
            {sendLabel}
            </Button>
          </Tip>
        )}

        <Menu>
          <MenuTrigger asChild>
            <Button variant="outline" size="icon" className="h-9 w-9"><MoreHorizontal /></Button>
          </MenuTrigger>
          <MenuContent align="end" className="w-56">
            <MenuItem icon={Save} shortcut={`${MOD}S`} onSelect={() => setDialog({ type: 'save-request', tabId: tab.id })}>
              {tab.saved ? 'Save changes' : 'Save to collection…'}
            </MenuItem>
            <MenuItem icon={Terminal} onSelect={copyGrpcurl}>Copy as grpcurl</MenuItem>
            <MenuItem icon={Copy} onSelect={() => copyText(tab.body).then(() => toast.success('Request body copied'))}>Copy request body</MenuItem>
            <MenuSeparator />
            <MenuItem icon={Plug} onSelect={testConnection}>Test connection</MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  );
}

function ServerPicker({ tab, servers, onSelect }: { tab: Tab; servers: Server[]; onSelect: (id: string) => void }) {
  const setDialog = useStore((s) => s.setDialog);
  const server = servers.find((s) => s.id === tab.serverId);
  return (
    <Menu>
      <MenuTrigger asChild>
        <button className="flex h-full max-w-[200px] shrink-0 items-center gap-2 rounded-l-lg pl-3 pr-2 text-left hover:bg-[var(--color-muted)]/60">
          {server ? (
            <span className="h-2 w-2 shrink-0 rounded-full ring-2 ring-[var(--color-background)]" style={{ background: server.color }} />
          ) : (
            <ServerIcon className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted-foreground)]" />
          )}
          <span className={cn('truncate text-[12px] font-semibold', !server && 'font-medium text-[var(--color-muted-foreground)]')}>
            {server ? server.name : 'Custom'}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-[var(--color-muted-foreground)]" />
        </button>
      </MenuTrigger>
      <MenuContent className="w-72">
        <MenuLabel>Send to</MenuLabel>
        {servers.length === 0 && (
          <div className="px-2 py-2 text-[11px] leading-relaxed text-[var(--color-muted-foreground)]">
            Save servers like <span className="font-medium text-[var(--color-foreground)]">Local</span> or{' '}
            <span className="font-medium text-[var(--color-foreground)]">Develop</span> to switch between them in one click.
          </div>
        )}
        {servers.map((s) => (
          <MenuItem key={s.id} onSelect={() => onSelect(s.id)}>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="flex items-center gap-1 truncate font-mono text-[10px] text-[var(--color-muted-foreground)]">
                  <TLSIcon tls={s.tls} className="h-2.5 w-2.5" />{s.address}
                </span>
              </span>
              {s.id === tab.serverId && <Check className="h-3.5 w-3.5 text-[var(--color-primary)]" />}
            </span>
          </MenuItem>
        ))}
        <MenuItem onSelect={() => onSelect('')}>
          <span className="flex items-center gap-2">
            <PenLine className="h-3 w-3 text-[var(--color-muted-foreground)]" />
            <span className="flex-1">Custom address</span>
            {!tab.serverId && <Check className="h-3.5 w-3.5 text-[var(--color-primary)]" />}
          </span>
        </MenuItem>
        <MenuSeparator />
        {!tab.serverId && tab.address.trim() && (
          <MenuItem icon={Plus} onSelect={() => setDialog({ type: 'servers', create: true })}>Save "{tab.address}" as a server…</MenuItem>
        )}
        <MenuItem icon={ServerIcon} onSelect={() => setDialog({ type: 'servers' })}>Manage servers…</MenuItem>
      </MenuContent>
    </Menu>
  );
}
