import { EMPTY } from '@/lib/store';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Plug, Plus, Server as ServerIcon, Trash2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { api, errorMessage } from '@/lib/api';
import { emptyTLS, type Server } from '@/lib/types';
import { cn, formatDuration } from '@/lib/utils';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';
import { Field, Input } from './ui/input';
import { EmptyState } from './ui/misc';
import { TLSFields } from './RequestPanel';
import { TLSIcon } from './RequestBar';

export const SWATCHES = ['#818cf8', '#34d399', '#f472b6', '#fbbf24', '#60a5fa', '#a78bfa', '#fb7185', '#2dd4bf', '#f97316', '#a3a3a3'];

const blank = (): Server => ({ id: '', name: '', address: '', tls: emptyTLS(), color: '' });

export function ServersDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const servers = useStore((s) => s.app?.servers ?? EMPTY);
  const refreshState = useStore((s) => s.refreshState);
  const activeTab = useStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
  const selectServer = useStore((s) => s.selectServer);
  const activeEnv = useStore((s) => s.app?.activeEnvironmentId ?? '');
  const open = dialog?.type === 'servers';

  const [draft, setDraft] = useState<Server>(blank());
  const [busy, setBusy] = useState<'' | 'save' | 'test'>('');

  useEffect(() => {
    if (!open) return;
    if (dialog.create) {
      setDraft({ ...blank(), name: '', address: activeTab?.address ?? '', tls: { ...emptyTLS(), ...activeTab?.tls }, color: SWATCHES[servers.length % SWATCHES.length] });
    } else {
      const target = servers.find((s) => s.id === dialog.editId) ?? servers[0];
      setDraft(target ? { ...target, tls: { ...emptyTLS(), ...target.tls } } : { ...blank(), color: SWATCHES[0] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    setBusy('save');
    try {
      const saved = await api.saveServer(draft);
      await refreshState();
      setDraft(saved);
      // A server created from the request bar is used by that tab straight away.
      if (!draft.id && activeTab && open && dialog.create) selectServer(activeTab.id, saved.id);
      toast.success(`Saved ${saved.name}`);
    } catch (err) {
      toast.error('Could not save server', { description: errorMessage(err) });
    } finally {
      setBusy('');
    }
  };

  const test = async () => {
    setBusy('test');
    try {
      const rep = await api.testConnection(draft.address, draft.tls, activeEnv);
      if (rep.error) toast.error(`Cannot reach ${rep.target || draft.address}`, { description: rep.error });
      else toast.success(`Connected to ${rep.target}`, { description: `${formatDuration(rep.latencyMs)} · health: ${rep.health}` });
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    if (!draft.id || !window.confirm(`Delete server "${draft.name}"?`)) return;
    await api.deleteServer(draft.id).catch((e) => toast.error(errorMessage(e)));
    await refreshState();
    setDraft({ ...blank(), color: SWATCHES[0] });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)} className="w-[780px]" icon={ServerIcon}
      title="Servers"
      description="Name the places you call, such as Local or Develop, and pick one per request from the request bar.">
      <div className="flex h-[460px]">
        <div className="flex w-56 shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-card)]">
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {servers.map((s) => (
              <button key={s.id} onClick={() => setDraft({ ...s, tls: { ...emptyTLS(), ...s.tls } })}
                className={cn('mb-0.5 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left',
                  draft.id === s.id ? 'bg-[var(--color-accent)] text-[var(--color-accent-foreground)]' : 'hover:bg-[var(--color-muted)]')}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{s.name}</span>
                  <span className="flex items-center gap-1 truncate font-mono text-[10px] text-[var(--color-muted-foreground)]"><TLSIcon tls={s.tls} className="h-2.5 w-2.5" />{s.address}</span>
                </span>
              </button>
            ))}
            {servers.length === 0 && <EmptyState icon={ServerIcon} title="No servers" className="p-3" />}
          </div>
          <div className="border-t border-[var(--color-border)] p-2">
            <Button variant="outline" size="sm" className="w-full" onClick={() => setDraft({ ...blank(), color: SWATCHES[servers.length % SWATCHES.length] })}>
              <Plus />New server
            </Button>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid grid-cols-[1fr_1.6fr] gap-3">
              <Field label="Name">
                <Input value={draft.name} placeholder="Local, Develop, Staging…" autoFocus onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label="Address">
                <Input value={draft.address} className="font-mono" placeholder="localhost:50051 or https://api.dev.example.com"
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
              </Field>
            </div>
            <Field label="Color">
              <div className="flex gap-1.5">
                {SWATCHES.map((c) => (
                  <button key={c} onClick={() => setDraft({ ...draft, color: c })}
                    className={cn('h-5 w-5 rounded-full transition-transform hover:scale-110', draft.color === c && 'ring-2 ring-[var(--color-foreground)] ring-offset-2 ring-offset-[var(--color-popover)]')}
                    style={{ background: c }} />
                ))}
              </div>
            </Field>
            <p className="text-[10.5px] leading-relaxed text-[var(--color-muted-foreground)]">
              An <span className="font-mono">https://</span> or <span className="font-mono">grpcs://</span> address turns on TLS. {'{{variables}}'} from the active environment work in the address.
            </p>
            <TLSFields value={draft.tls} onChange={(tls) => setDraft({ ...draft, tls })} />
          </div>
          <div className="flex items-center gap-2 border-t border-[var(--color-border)] bg-[var(--color-card)] px-5 py-3">
            {draft.id && <Button variant="ghost" className="text-red-500 hover:text-red-500" onClick={remove}><Trash2 />Delete</Button>}
            <div className="flex-1" />
            <Button variant="outline" onClick={test} disabled={!draft.address || busy !== ''}>
              {busy === 'test' ? <Loader2 className="animate-spin" /> : <Plug />}Test
            </Button>
            <Button onClick={save} disabled={busy !== ''}>{busy === 'save' && <Loader2 className="animate-spin" />}{draft.id ? 'Save changes' : 'Create server'}</Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
