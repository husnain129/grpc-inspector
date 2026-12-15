import { ArrowRight, Clock, FileCode2, FolderTree, Radio, Server } from 'lucide-react';
import { useStore } from '@/lib/store';
import { cn, codeTone, formatDuration, methodParts, MOD, timeAgo } from '@/lib/utils';
import { Kbd, KindBadge } from './ui/misc';
import { Logo } from './Logo';

export function Welcome() {
  const app = useStore((s) => s.app);
  const statuses = useStore((s) => s.statuses);
  const history = useStore((s) => s.history);
  const setDialog = useStore((s) => s.setDialog);
  const setPalette = useStore((s) => s.setPalette);
  const openHistory = useStore((s) => s.openHistory);
  const methodCount = Object.values(statuses).reduce((n, s) => n + (s.methodCount || 0), 0);

  const actions = [
    { icon: FileCode2, title: 'Select proto files', desc: 'Multi-select; tracked and auto-reloaded', onClick: () => setDialog({ type: 'source', kind: 'files' }) },
    { icon: FolderTree, title: 'Open a proto folder', desc: 'Every .proto file inside', onClick: () => setDialog({ type: 'source', kind: 'folder' }) },
    { icon: Radio, title: 'Server reflection', desc: 'Read services from a live server', onClick: () => setDialog({ type: 'source', kind: 'reflection' }) },
    { icon: Server, title: 'Servers', desc: `${app?.servers.length ?? 0} saved · Local, Develop…`, onClick: () => setDialog({ type: 'servers' }) },
  ];

  return (
    <div className="flex h-full overflow-y-auto">
      <div className="m-auto w-full max-w-2xl px-8 py-10">
        <div className="mb-8 flex items-center gap-3">
          <Logo className="h-12 w-12 drop-shadow-[0_8px_24px_rgba(34,211,238,0.25)]" />
          <div>
            <h1 className="text-lg font-semibold tracking-tight">gRPC Inspector</h1>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {methodCount > 0
                ? <>{methodCount} methods ready. Pick one from the sidebar or press <Kbd>{MOD}</Kbd> <Kbd>K</Kbd>.</>
                : 'Load your proto definitions to start calling services.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {actions.map(({ icon: Icon, title, desc, onClick }) => (
            <button key={title} onClick={onClick}
              className="group flex items-start gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-3.5 text-left transition-all hover:border-[var(--color-primary)]/50 hover:shadow-lg hover:shadow-indigo-500/5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent)]">
                <Icon className="h-4 w-4 text-[var(--color-accent-foreground)]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-xs font-semibold">{title}<ArrowRight className="h-3 w-3 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" /></div>
                <div className="mt-0.5 text-[11px] text-[var(--color-muted-foreground)]">{desc}</div>
              </div>
            </button>
          ))}
        </div>

        {methodCount > 0 && (
          <button onClick={() => setPalette(true)}
            className="mt-3 flex h-10 w-full items-center gap-2 rounded-xl border border-[var(--color-border)] px-3.5 text-xs text-[var(--color-muted-foreground)] hover:border-[var(--color-muted-foreground)]/40">
            Search {methodCount} methods…<span className="ml-auto flex gap-1"><Kbd>{MOD}</Kbd><Kbd>K</Kbd></span>
          </button>
        )}

        {history.length > 0 && (
          <div className="mt-8">
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">
              <Clock className="h-3 w-3" />Recent calls
            </div>
            <div className="overflow-hidden rounded-xl border border-[var(--color-border)]">
              {history.slice(0, 6).map((h) => {
                const tone = codeTone(h.code);
                const { method, service } = methodParts(h.method);
                return (
                  <button key={h.id} onClick={() => openHistory(h)}
                    className="flex w-full items-center gap-3 border-b border-[var(--color-border)] px-3.5 py-2 text-left last:border-b-0 hover:bg-[var(--color-muted)]/50">
                    <KindBadge kind={h.kind} className="w-[34px] justify-center" />
                    <span className="text-xs font-medium">{method}</span>
                    <span className="truncate text-[11px] text-[var(--color-muted-foreground)]">{service}</span>
                    <span className="flex-1" />
                    <span className={cn('font-mono text-[10.5px]', tone === 'ok' ? 'text-emerald-500' : tone === 'warn' ? 'text-amber-500' : 'text-red-500')}>{h.code}</span>
                    <span className="w-14 text-right font-mono text-[10.5px] text-[var(--color-muted-foreground)]">{formatDuration(h.durationMs)}</span>
                    <span className="w-16 text-right text-[10.5px] text-[var(--color-muted-foreground)]">{timeAgo(h.at)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
