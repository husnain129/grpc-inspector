import { Check, ChevronsUpDown, Settings2, Variable } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '@/lib/store';
import { api, errorMessage } from '@/lib/api';
import { MOD } from '@/lib/utils';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from './ui/menu';

export function EnvironmentSwitcher() {
  const app = useStore((s) => s.app);
  const refreshState = useStore((s) => s.refreshState);
  const setDialog = useStore((s) => s.setDialog);
  const envs = app?.environments ?? [];
  const active = envs.find((e) => e.id === app?.activeEnvironmentId);

  const select = async (id: string) => {
    try {
      await api.setActiveEnvironment(id);
      await refreshState();
    } catch (err) {
      toast.error('Could not switch environment', { description: errorMessage(err) });
    }
  };

  return (
    <Menu>
      <MenuTrigger asChild>
        <button className="flex h-8 w-full items-center gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 text-left transition-colors hover:border-[var(--color-muted-foreground)]/40">
          <Variable className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted-foreground)]" />
          <div className="min-w-0 flex-1">
            <div className="text-[9px] font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">Environment</div>
            <div className="-mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] font-medium">
              {active && <span className="h-1.5 w-1.5 rounded-full" style={{ background: active.color || 'var(--color-primary)' }} />}
              {active ? active.name : <span className="text-[var(--color-muted-foreground)]">No environment</span>}
            </div>
          </div>
          <ChevronsUpDown className="h-3 w-3 text-[var(--color-muted-foreground)]" />
        </button>
      </MenuTrigger>
      <MenuContent className="w-[var(--radix-dropdown-menu-trigger-width)]">
        <MenuLabel>Variables like {'{{token}}'} resolve from</MenuLabel>
        <MenuItem onSelect={() => select('')} icon={!active ? Check : undefined} className={active ? 'pl-[30px]' : ''}>No environment</MenuItem>
        {envs.map((e) => (
          <MenuItem key={e.id} onSelect={() => select(e.id)} icon={active?.id === e.id ? Check : undefined} className={active?.id === e.id ? '' : 'pl-[30px]'}>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: e.color || 'var(--color-primary)' }} />
              {e.name}
              <span className="text-[10px] text-[var(--color-muted-foreground)]">{e.variables.length} vars</span>
            </span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={Settings2} shortcut={`${MOD}E`} onSelect={() => setDialog({ type: 'environments' })}>Manage environments…</MenuItem>
      </MenuContent>
    </Menu>
  );
}
