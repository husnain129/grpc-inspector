import { useEffect } from 'react';
import { toast } from 'sonner';
import { AlignLeft, ArrowUp, BookOpen, FileKey, FolderOpen, Info, RotateCcw, Square, Trash2 } from 'lucide-react';
import { useStore, type Tab } from '@/lib/store';
import { api } from '@/lib/api';
import type { MetadataEntry, TLSConfig } from '@/lib/types';
import { cn, shortName } from '@/lib/utils';
import { Button } from './ui/button';
import { Field, Input, Select } from './ui/input';
import { Kbd, TabButton } from './ui/misc';
import { JsonEditor, formatJSON } from './JsonEditor';
import { SchemaDocs } from './SchemaDocs';

export function RequestPanel({ tab }: { tab: Tab }) {
  const detail = useStore((s) => s.details[`${tab.sourceId}|${tab.method}`]);
  const fetchDetail = useStore((s) => s.fetchDetail);
  const updateTab = useStore((s) => s.updateTab);
  const send = useStore((s) => s.send);
  const sendStreamMessage = useStore((s) => s.sendStreamMessage);
  const endStream = useStore((s) => s.endStream);
  const resetBody = useStore((s) => s.resetBody);
  const setDialog = useStore((s) => s.setDialog);

  // Details are dropped when a source reloads; fetch them again for the open tab.
  useEffect(() => {
    if (tab.method && !detail) fetchDetail(tab.sourceId, tab.method);
  }, [tab.sourceId, tab.method, detail, fetchDetail]);

  const metaCount = tab.metadata.filter((m) => m.enabled && m.key.trim()).length;
  const canCompose = tab.streamOpen && (tab.kind === 'client' || tab.kind === 'bidi');

  const run = () => (canCompose ? sendStreamMessage(tab.id) : send(tab.id));
  const format = () => {
    const out = formatJSON(tab.body);
    if (out === null) toast.error('The body is not valid JSON');
    else updateTab(tab.id, { body: out }, true);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--color-border)] px-1">
        <TabButton active={tab.reqView === 'body'} onClick={() => updateTab(tab.id, { reqView: 'body' })}>
          {canCompose ? 'Message' : 'Body'}
        </TabButton>
        <TabButton active={tab.reqView === 'metadata'} count={metaCount} onClick={() => updateTab(tab.id, { reqView: 'metadata' })}>Metadata</TabButton>
        <TabButton active={tab.reqView === 'options'} onClick={() => updateTab(tab.id, { reqView: 'options' })}
          dot={tab.tls.mode === 'mtls' && !tab.serverId && (!tab.tls.clientCert || !tab.tls.clientKey) ? 'bg-amber-500' : undefined}>
          Options
        </TabButton>
        <TabButton active={tab.reqView === 'docs'} onClick={() => updateTab(tab.id, { reqView: 'docs' })}>
          <BookOpen className="h-3 w-3" />Docs
        </TabButton>
        <div className="flex-1" />
        {tab.reqView === 'body' && (
          <div className="flex items-center gap-0.5 pr-1">
            {detail && <span className="mr-2 font-mono text-[10.5px] text-[var(--color-muted-foreground)]">{shortName(detail.method.inputType)}</span>}
            <Button variant="ghost" size="sm" onClick={format}><AlignLeft />Format</Button>
            <Button variant="ghost" size="sm" onClick={() => resetBody(tab.id)} disabled={!tab.method}><RotateCcw />Template</Button>
          </div>
        )}
      </div>

      <div className="relative min-h-0 flex-1">
        {tab.reqView === 'body' && (
          <div className="flex h-full flex-col">
            <div className="min-h-0 flex-1">
              <JsonEditor
                path={`inmemory://request/${tab.id}.json`}
                value={tab.body}
                schema={detail?.inputSchema}
                onChange={(body) => updateTab(tab.id, { body }, true)}
                onRun={run}
                onSave={() => setDialog({ type: 'save-request', tabId: tab.id })}
              />
            </div>
            {(tab.kind === 'client' || tab.kind === 'bidi') && <StreamComposerBar tab={tab} onSend={() => sendStreamMessage(tab.id)} onEnd={() => endStream(tab.id)} />}
          </div>
        )}
        {tab.reqView === 'metadata' && (
          <MetadataEditor value={tab.metadata} onChange={(metadata) => updateTab(tab.id, { metadata }, true)} />
        )}
        {tab.reqView === 'options' && <OptionsPane tab={tab} />}
        {tab.reqView === 'docs' && (detail ? <SchemaDocs detail={detail} /> : <div className="skeleton m-4 h-4 w-48" />)}
      </div>
    </div>
  );
}

function StreamComposerBar({ tab, onSend, onEnd }: { tab: Tab; onSend: () => void; onEnd: () => void }) {
  const sent = tab.events.filter((e) => e.type === 'sent').length;
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-t border-[var(--color-border)] bg-[var(--color-card)] px-3">
      {tab.streamOpen ? (
        <>
          <span className="flex items-center gap-1.5 text-[11px] text-emerald-500">
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-emerald-500" />Stream open
          </span>
          <span className="text-[11px] text-[var(--color-muted-foreground)]">· {sent} sent</span>
          <div className="flex-1" />
          <Button size="sm" onClick={onSend}><ArrowUp />Send message<Kbd className="border-white/20 bg-white/15 text-current">⇧↵</Kbd></Button>
          <Button size="sm" variant="outline" onClick={onEnd}><Square className="h-3 w-3" />End stream</Button>
        </>
      ) : (
        <span className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted-foreground)]">
          <Info className="h-3 w-3" />
          Opening the stream sends this message first. Edit it and press <span className="font-medium text-[var(--color-foreground)]">Send message</span> to send more, then End stream.
        </span>
      )}
    </div>
  );
}

const COMMON_KEYS = ['authorization', 'x-api-key', 'x-request-id', 'x-correlation-id', 'x-tenant-id', 'grpc-timeout', 'user-agent'];

export function MetadataEditor({ value, onChange }: { value: MetadataEntry[]; onChange: (v: MetadataEntry[]) => void }) {
  const rows = value.length && !value[value.length - 1].key && !value[value.length - 1].value
    ? value
    : [...value, { key: '', value: '', enabled: true }];

  const update = (i: number, patch: Partial<MetadataEntry>) => {
    const next = rows.map((r, j) => (j === i ? { ...r, ...patch } : r));
    onChange(next.filter((r, j) => j === next.length - 1 || r.key || r.value));
  };

  return (
    <div className="h-full overflow-y-auto p-3">
      <datalist id="metadata-keys">{COMMON_KEYS.map((k) => <option key={k} value={k} />)}</datalist>
      <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
        <div className="grid grid-cols-[28px_1fr_1.4fr_32px] border-b border-[var(--color-border)] bg-[var(--color-card)] text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
          <div />
          <div className="px-2 py-1.5">Key</div>
          <div className="px-2 py-1.5">Value</div>
          <div />
        </div>
        {rows.map((row, i) => {
          const isLast = i === rows.length - 1;
          return (
            <div key={i} className="group grid grid-cols-[28px_1fr_1.4fr_32px] items-center border-b border-[var(--color-border)] last:border-b-0">
              <div className="flex justify-center">
                {!isLast && (
                  <input type="checkbox" checked={row.enabled} onChange={(e) => update(i, { enabled: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--color-primary)]" />
                )}
              </div>
              <input list="metadata-keys" value={row.key} placeholder={isLast ? 'Add key' : ''} spellCheck={false}
                onChange={(e) => update(i, { key: e.target.value })}
                className={cn('h-8 border-r border-[var(--color-border)] bg-transparent px-2 font-mono text-[11.5px] outline-none focus:bg-[var(--color-muted)]/50', !row.enabled && !isLast && 'opacity-40')} />
              <input value={row.value} placeholder={isLast ? 'Value — {{variables}} work here' : ''} spellCheck={false}
                onChange={(e) => update(i, { value: e.target.value })}
                className={cn('h-8 bg-transparent px-2 font-mono text-[11.5px] outline-none focus:bg-[var(--color-muted)]/50', !row.enabled && !isLast && 'opacity-40')} />
              <div className="flex justify-center">
                {!isLast && (
                  <button className="text-[var(--color-muted-foreground)] opacity-0 hover:text-red-500 group-hover:opacity-100"
                    onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[
          { key: 'authorization', value: 'Bearer {{token}}' },
          { key: 'x-api-key', value: '{{apiKey}}' },
          { key: 'x-request-id', value: '{{$uuid}}' },
        ].map((preset) => (
          <button key={preset.key}
            onClick={() => onChange([...rows.filter((r) => r.key || r.value), { ...preset, enabled: true }])}
            className="rounded-md border border-dashed border-[var(--color-border)] px-2 py-1 font-mono text-[10.5px] text-[var(--color-muted-foreground)] hover:border-[var(--color-primary)] hover:text-[var(--color-foreground)]">
            + {preset.key}: {preset.value}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[10.5px] leading-relaxed text-[var(--color-muted-foreground)]">
        Keys are sent lower-case. Values of keys ending in <span className="font-mono">-bin</span> are read as base64.
        Built-ins: <span className="font-mono">{'{{$uuid}}'} {'{{$timestamp}}'} {'{{$isoTimestamp}}'} {'{{$randomInt}}'}</span>
      </p>
    </div>
  );
}

function OptionsPane({ tab }: { tab: Tab }) {
  const updateTab = useStore((s) => s.updateTab);
  const setDialog = useStore((s) => s.setDialog);
  const server = useStore((s) => s.app?.servers.find((x) => x.id === tab.serverId));
  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="max-w-xl space-y-5">
        <Field label="Timeout (ms)" hint="Deadline sent with the call. Applies to unary and server-streaming calls; client and bidi streams stay open until you end them.">
          <Input type="number" min={0} value={tab.timeoutMs} className="w-40"
            onChange={(e) => updateTab(tab.id, { timeoutMs: Number(e.target.value) || 0 }, true)} />
        </Field>
        {server ? (
          <div className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3 text-xs">
            <span className="h-2 w-2 rounded-full" style={{ background: server.color }} />
            <span className="flex-1">Connection and TLS settings come from the server <span className="font-semibold">{server.name}</span>.</span>
            <Button size="sm" variant="outline" onClick={() => setDialog({ type: 'servers', editId: server.id })}>Edit server</Button>
          </div>
        ) : (
          <TLSFields value={tab.tls} onChange={(tls) => updateTab(tab.id, { tls }, true)} />
        )}
      </div>
    </div>
  );
}

export function TLSFields({ value, onChange }: { value: TLSConfig; onChange: (v: TLSConfig) => void }) {
  const pick = async (field: 'caCert' | 'clientCert' | 'clientKey', title: string) => {
    const path = await api.pickFile(title).catch(() => '');
    if (path) onChange({ ...value, [field]: path });
  };
  const fileField = (field: 'caCert' | 'clientCert' | 'clientKey', label: string, hint: string) => (
    <Field label={label} hint={hint}>
      <div className="flex gap-1.5">
        <Input value={value[field]} placeholder="/path/to/file.pem" className="font-mono"
          onChange={(e) => onChange({ ...value, [field]: e.target.value })} />
        <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => pick(field, label)}><FolderOpen /></Button>
      </div>
    </Field>
  );
  return (
    <div className="space-y-4">
      <Field label="Transport security">
        <Select value={value.mode || 'plaintext'} onChange={(e) => onChange({ ...value, mode: e.target.value as TLSConfig['mode'] })} className="w-64">
          <option value="plaintext">Plaintext (no TLS)</option>
          <option value="tls">TLS</option>
          <option value="insecure">TLS without certificate verification</option>
          <option value="mtls">Mutual TLS (client certificate)</option>
        </Select>
      </Field>
      {(value.mode === 'tls' || value.mode === 'mtls') && fileField('caCert', 'CA certificate', 'Optional. Leave empty to trust the system roots.')}
      {value.mode === 'mtls' && (
        <>
          {fileField('clientCert', 'Client certificate', 'PEM certificate presented to the server.')}
          {fileField('clientKey', 'Client key', 'PEM private key for the client certificate.')}
        </>
      )}
      {value.mode && value.mode !== 'plaintext' && (
        <Field label="Server name override" hint="Optional. The name checked against the server's certificate (SNI).">
          <Input value={value.serverName} placeholder="api.internal" onChange={(e) => onChange({ ...value, serverName: e.target.value })} />
        </Field>
      )}
      {value.mode === 'mtls' && (!value.clientCert || !value.clientKey) && (
        <p className="flex items-center gap-1.5 text-[11px] text-amber-500"><FileKey className="h-3 w-3" />mTLS needs a client certificate and key.</p>
      )}
    </div>
  );
}
