import { AlertTriangle, CheckCircle2, Eye, Loader2, Moon, Sun } from 'lucide-react';
import { useActiveTab, useStore } from '@/lib/store';
import { Tip } from './ui/misc';

export function StatusBar() {
  const app = useStore((s) => s.app);
  const statuses = useStore((s) => s.statuses);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const setDialog = useStore((s) => s.setDialog);
  const tab = useActiveTab();

  const all = Object.values(statuses);
  const loading = all.filter((s) => s.state === 'loading').length;
  const failed = all.filter((s) => s.state === 'error').length;
  const watched = (app?.sources ?? []).filter((s) => s.kind === 'files' || s.kind === 'folder').length;
  const env = app?.environments.find((e) => e.id === app.activeEnvironmentId);
  const server = app?.servers.find((s) => s.id === tab?.serverId);

  return (
    <div className="flex h-6 shrink-0 items-center gap-3 border-t border-[var(--color-border)] bg-[var(--color-sidebar)] px-3 text-[10.5px] text-[var(--color-muted-foreground)]">
      <button className="flex items-center gap-1.5 hover:text-[var(--color-foreground)]" onClick={() => setDialog({ type: 'environments' })}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: env?.color ?? 'var(--color-muted-foreground)' }} />
        {env?.name ?? 'No environment'}
      </button>
      {tab?.method && (
        <button className="flex items-center gap-1.5 hover:text-[var(--color-foreground)]" onClick={() => setDialog({ type: 'servers', editId: server?.id })}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: server?.color ?? 'var(--color-muted-foreground)' }} />
          {server ? `${server.name} · ${server.address}` : tab.address || 'No server'}
        </button>
      )}
      <div className="flex-1" />
      {loading > 0 && <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Loading {loading}</span>}
      {failed > 0 && <span className="flex items-center gap-1 text-red-500"><AlertTriangle className="h-3 w-3" />{failed} source(s) failed</span>}
      {failed === 0 && loading === 0 && all.length > 0 && <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-500" />{all.length} source(s) ready</span>}
      {watched > 0 && (
        <Tip content="Proto files on disk are watched and recompiled when they change" side="top">
          <span className="flex items-center gap-1"><Eye className="h-3 w-3" />Watching {watched}</span>
        </Tip>
      )}
      <button className="hover:text-[var(--color-foreground)]" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        {theme === 'dark' ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
      </button>
      <span>v{app?.version}</span>
    </div>
  );
}
