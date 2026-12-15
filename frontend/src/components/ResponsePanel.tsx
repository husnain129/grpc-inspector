import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertOctagon, ArrowDown, ArrowDownToLine, ArrowUp, Check, ChevronRight, Columns2, Copy, Flag, Inbox, Loader2, Rows2, Search, Tag,
} from 'lucide-react';
import { useStore, type Tab } from '@/lib/store';
import { copyText } from '@/lib/api';
import type { KV, StreamEvent } from '@/lib/types';
import { clockTime, cn, codeTone, formatBytes, formatDuration, prettyJSON } from '@/lib/utils';
import { Button } from './ui/button';
import { EmptyState, Kbd, StatusPill, TabButton, Tip } from './ui/misc';
import { JsonEditor } from './JsonEditor';

export function ResponsePanel({ tab }: { tab: Tab }) {
  const updateTab = useStore((s) => s.updateTab);
  const layout = useStore((s) => s.layout);
  const setLayout = useStore((s) => s.setLayout);
  const cancel = useStore((s) => s.cancel);
  const res = tab.response;
  const streaming = tab.kind !== 'unary';
  const messages = tab.events.filter((e) => e.type === 'message' || e.type === 'sent');
  const headers = res?.headers ?? tab.events.find((e) => e.type === 'header')?.headers ?? [];
  const trailers = res?.trailers ?? [];
  const details = res?.details ?? [];

  // For streams the Response tab shows the last message received.
  const lastReceived = [...tab.events].reverse().find((e) => e.type === 'message');
  const body = streaming ? (lastReceived?.data ?? '') : (res?.body ?? '');

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--color-border)] px-1">
        <TabButton active={tab.resView === 'body'} onClick={() => updateTab(tab.id, { resView: 'body' })}>Response</TabButton>
        {streaming && (
          <TabButton active={tab.resView === 'stream'} count={messages.length} onClick={() => updateTab(tab.id, { resView: 'stream' })}
            dot={tab.running ? 'bg-emerald-500 pulse-dot' : undefined}>
            Stream
          </TabButton>
        )}
        <TabButton active={tab.resView === 'headers'} count={headers.length} onClick={() => updateTab(tab.id, { resView: 'headers' })}>Headers</TabButton>
        <TabButton active={tab.resView === 'trailers'} count={trailers.length} onClick={() => updateTab(tab.id, { resView: 'trailers' })}>Trailers</TabButton>
        {details.length > 0 && (
          <TabButton active={tab.resView === 'details'} count={details.length} onClick={() => updateTab(tab.id, { resView: 'details' })}>Error details</TabButton>
        )}
        <div className="flex-1" />
        <div className="flex items-center gap-2 pr-2">
          {res && <ResultSummary tab={tab} />}
          {tab.running && !res && (
            <span className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted-foreground)]">
              <Loader2 className="h-3 w-3 animate-spin" /><Elapsed since={tab.events[0]?.at} />
            </span>
          )}
          <Tip content={layout === 'horizontal' ? 'Stack request above response' : 'Put request and response side by side'}>
            <Button variant="ghost" size="icon-sm" onClick={() => setLayout(layout === 'horizontal' ? 'vertical' : 'horizontal')}>
              {layout === 'horizontal' ? <Rows2 /> : <Columns2 />}
            </Button>
          </Tip>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {tab.resView === 'body' && (
          <>
            {res && !res.ok && <ErrorBanner code={res.code} message={res.message} stage={res.stage} />}
            {tab.running && !streaming ? (
              <div className="flex h-full flex-col items-center justify-center gap-3">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
                <span className="text-xs text-[var(--color-muted-foreground)]">Waiting for {res?.target || 'the server'}…</span>
                <Button size="sm" variant="outline" onClick={() => cancel(tab.id)}>Cancel</Button>
              </div>
            ) : body ? (
              <div className={cn('h-full', res && !res.ok && 'h-[calc(100%-64px)]')}>
                <BodyToolbar text={body} label={streaming && lastReceived ? `Message #${lastReceived.index}` : undefined} />
                <div className="h-[calc(100%-30px)]">
                  <JsonEditor path={`inmemory://response/${tab.id}.json`} value={body} readOnly />
                </div>
              </div>
            ) : !res ? (
              <EmptyState icon={Inbox} title={tab.method ? 'No response yet' : 'Pick a method'}
                description={tab.method
                  ? <>Press <Kbd>⇧</Kbd> <Kbd>↵</Kbd> or click {streaming ? 'Start stream' : 'Send'} to call the method.</>
                  : 'Choose a method from the sidebar to build a request.'} />
            ) : res.ok ? (
              <EmptyState icon={Check} title="Call completed" description={streaming ? 'The server sent no messages.' : 'The response is empty.'} />
            ) : null}
          </>
        )}
        {tab.resView === 'stream' && <StreamLog tab={tab} />}
        {tab.resView === 'headers' && <KVTable rows={headers} empty="No response headers" />}
        {tab.resView === 'trailers' && <KVTable rows={trailers} empty="No trailers" />}
        {tab.resView === 'details' && (
          <div className="selectable h-full space-y-3 overflow-y-auto p-3">
            {details.map((d, i) => (
              <pre key={i} className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3 font-mono text-[11.5px] leading-relaxed">{d}</pre>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ResultSummary({ tab }: { tab: Tab }) {
  const res = tab.response!;
  const streaming = tab.kind !== 'unary';
  return (
    <div className="flex items-center gap-2.5 text-[11px] text-[var(--color-muted-foreground)]">
      <StatusPill code={res.code} />
      {res.stage === 'call' && (
        <>
          <Tip content="Round-trip time"><span className="font-mono text-[var(--color-foreground)]">{formatDuration(res.durationMs)}</span></Tip>
          <Tip content={`Request ${formatBytes(res.requestBytes)} · Response ${formatBytes(res.responseBytes)} (protobuf wire size)`}>
            <span className="font-mono">{formatBytes(res.responseBytes)}</span>
          </Tip>
          {streaming && <span className="font-mono">↑{res.sentMessages} ↓{res.recvMessages}</span>}
        </>
      )}
    </div>
  );
}

function ErrorBanner({ code, message, stage }: { code: string; message: string; stage: string }) {
  const tone = codeTone(code);
  return (
    <div className={cn('selectable flex h-16 items-start gap-3 overflow-y-auto border-b px-4 py-2.5',
      tone === 'warn' ? 'border-amber-500/25 bg-amber-500/8' : 'border-red-500/25 bg-red-500/8')}>
      <AlertOctagon className={cn('mt-0.5 h-4 w-4 shrink-0', tone === 'warn' ? 'text-amber-500' : 'text-red-500')} />
      <div className="min-w-0 text-xs">
        <div className="font-semibold">{stage === 'prepare' ? 'Request not sent' : code}</div>
        <div className="mt-0.5 whitespace-pre-wrap break-words font-mono text-[11px] text-[var(--color-foreground)]/80">{message || 'No message'}</div>
      </div>
    </div>
  );
}

function BodyToolbar({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex h-[30px] items-center gap-2 border-b border-[var(--color-border)] px-3 text-[10.5px] text-[var(--color-muted-foreground)]">
      {label && <span>{label}</span>}
      <span className="font-mono">{text.split('\n').length} lines</span>
      <div className="flex-1" />
      <button className="flex items-center gap-1 hover:text-[var(--color-foreground)]"
        onClick={async () => {
          await copyText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}>
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}{copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function Elapsed({ since }: { since?: number }) {
  const [start] = useState(() => since ?? Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono">{formatDuration(now - start)}</span>;
}

function KVTable({ rows, empty }: { rows: KV[]; empty: string }) {
  if (!rows.length) return <EmptyState icon={Tag} title={empty} />;
  return (
    <div className="selectable h-full overflow-y-auto">
      <table className="w-full text-[11.5px]">
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="group border-b border-[var(--color-border)] hover:bg-[var(--color-muted)]/40">
              <td className="w-[35%] px-3 py-1.5 align-top font-mono font-medium text-[var(--color-primary)]">{r.key}</td>
              <td className="break-all px-3 py-1.5 font-mono">{r.value}</td>
              <td className="w-8 pr-2">
                <button className="opacity-0 group-hover:opacity-100" onClick={() => copyText(r.value).then(() => toast.success('Copied'))}>
                  <Copy className="h-3 w-3 text-[var(--color-muted-foreground)]" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------

function StreamLog({ tab }: { tab: Tab }) {
  const [filter, setFilter] = useState('');
  const [follow, setFollow] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const start = tab.events[0]?.at ?? 0;

  const events = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return tab.events.filter((e) => !q || e.data.toLowerCase().includes(q) || e.type.includes(q));
  }, [tab.events, filter]);

  useEffect(() => {
    if (follow && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [events.length, follow]);

  if (tab.events.length === 0) {
    return <EmptyState icon={ArrowDownToLine} title={tab.running ? 'Stream open — waiting for messages' : 'No stream messages'}
      description="Messages you send and receive appear here in order, with timing." />;
  }

  const copyAll = () => {
    const all = tab.events.filter((e) => e.type === 'message').map((e) => JSON.parse(e.data || 'null'));
    copyText(JSON.stringify(all, null, 2)).then(() => toast.success(`Copied ${all.length} received messages`));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[34px] shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3">
        <div className="relative w-56">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter messages…" spellCheck={false}
            className="h-6 w-full rounded-md bg-[var(--color-muted)] pl-6 pr-2 text-[11px] outline-none" />
        </div>
        <span className="text-[10.5px] text-[var(--color-muted-foreground)]">{events.length} events</span>
        <div className="flex-1" />
        <button onClick={() => setFollow(!follow)}
          className={cn('flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px]', follow ? 'bg-[var(--color-accent)] text-[var(--color-accent-foreground)]' : 'text-[var(--color-muted-foreground)]')}>
          <ArrowDownToLine className="h-3 w-3" />Follow
        </button>
        <button onClick={copyAll} className="flex items-center gap-1 text-[10.5px] text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]">
          <Copy className="h-3 w-3" />Copy received
        </button>
      </div>
      <div ref={scroller} className="selectable min-h-0 flex-1 overflow-y-auto font-mono text-[11px]"
        onWheel={(e) => { if (e.deltaY < 0) setFollow(false); }}>
        {events.map((ev, i) => {
          const key = `${ev.type}-${ev.index}-${i}`;
          return <StreamRow key={key} ev={ev} start={start} open={!!expanded[key]} toggle={() => setExpanded({ ...expanded, [key]: !expanded[key] })} />;
        })}
      </div>
    </div>
  );
}

function StreamRow({ ev, start, open, toggle }: { ev: StreamEvent; start: number; open: boolean; toggle: () => void }) {
  const offset = `+${formatDuration(ev.at - start)}`;
  if (ev.type === 'header' || ev.type === 'end') {
    const res = ev.result;
    return (
      <div className="flex items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-card)] px-3 py-1.5 text-[10.5px] text-[var(--color-muted-foreground)]">
        {ev.type === 'header' ? <Tag className="h-3 w-3" /> : <Flag className="h-3 w-3" />}
        <span className="w-24">{clockTime(ev.at)}</span>
        {ev.type === 'header'
          ? <span>Headers received ({ev.headers?.length ?? 0})</span>
          : <span className="flex items-center gap-2">Stream closed <StatusPill code={res?.code ?? 'UNKNOWN'} className="h-4" />{res?.message && <span className="truncate">{res.message}</span>}</span>}
        <span className="ml-auto">{offset}</span>
      </div>
    );
  }
  const sent = ev.type === 'sent';
  const compact = ev.data.replace(/\s+/g, ' ');
  return (
    <div className={cn('border-b border-[var(--color-border)]', open && 'bg-[var(--color-muted)]/30')}>
      <div className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-[var(--color-muted)]/50" onClick={toggle}>
        <ChevronRight className={cn('h-3 w-3 shrink-0 text-[var(--color-muted-foreground)] transition-transform', open && 'rotate-90')} />
        <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded', sent ? 'bg-indigo-500/15 text-indigo-400' : 'bg-emerald-500/15 text-emerald-500')}>
          {sent ? <ArrowUp className="h-2.5 w-2.5" /> : <ArrowDown className="h-2.5 w-2.5" />}
        </span>
        <span className="w-8 shrink-0 text-[var(--color-muted-foreground)]">#{ev.index}</span>
        <span className="w-24 shrink-0 text-[10.5px] text-[var(--color-muted-foreground)]">{clockTime(ev.at)}</span>
        <span className="min-w-0 flex-1 truncate text-[var(--color-foreground)]/85">{compact}</span>
        <span className="shrink-0 text-[10px] text-[var(--color-muted-foreground)]">{formatBytes(ev.bytes)}</span>
        <span className="w-16 shrink-0 text-right text-[10px] text-[var(--color-muted-foreground)]">{offset}</span>
      </div>
      {open && (
        <pre className="mx-3 mb-2 ml-[54px] overflow-x-auto rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-2.5 leading-relaxed">{prettyJSON(ev.data)}</pre>
      )}
    </div>
  );
}
