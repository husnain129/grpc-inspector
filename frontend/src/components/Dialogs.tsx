import { EMPTY } from '@/lib/store';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, Copy, Eye, EyeOff, FolderOpen, Keyboard, Loader2, Plus, Save, Settings as SettingsIcon, Terminal, Trash2, Variable } from 'lucide-react';
import { tabTitle, useStore } from '@/lib/store';
import { api, copyText, errorMessage } from '@/lib/api';
import type { Environment, Settings } from '@/lib/types';
import { cn, MOD } from '@/lib/utils';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';
import { Field, Input, Select } from './ui/input';
import { EmptyState, Kbd, Switch } from './ui/misc';
import { SourceDialog } from './SourceDialog';
import { ServersDialog, SWATCHES } from './ServersDialog';

export function Dialogs() {
  return (
    <>
      <SourceDialog />
      <ServersDialog />
      <EnvironmentsDialog />
      <SettingsDialog />
      <SaveRequestDialog />
      <GrpcurlDialog />
      <ShortcutsDialog />
    </>
  );
}

// ---------------------------------------------------------------------------

function EnvironmentsDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const app = useStore((s) => s.app);
  const refreshState = useStore((s) => s.refreshState);
  const open = dialog?.type === 'environments';
  const envs = app?.environments ?? [];
  const [draft, setDraft] = useState<Environment | null>(null);
  const [reveal, setReveal] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const active = envs.find((e) => e.id === app?.activeEnvironmentId) ?? envs[0];
    setDraft(active ? structuredClone(active) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const create = () => {
    setDraft({ id: '', name: `Environment ${envs.length + 1}`, color: SWATCHES[envs.length % SWATCHES.length], variables: [{ key: 'token', value: '', secret: true, enabled: true }] });
    setReveal({});
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await api.saveEnvironment({ ...draft, variables: draft.variables.filter((v) => v.key.trim()) });
      await refreshState();
      setDraft(saved);
      toast.success(`Saved ${saved.name}`);
    } catch (err) {
      toast.error('Could not save environment', { description: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const vars = draft ? [...draft.variables, ...(draft.variables.at(-1)?.key === '' ? [] : [{ key: '', value: '', secret: false, enabled: true }])] : [];
  const setVar = (i: number, patch: Partial<Environment['variables'][number]>) => {
    if (!draft) return;
    const next = vars.map((v, j) => (j === i ? { ...v, ...patch } : v)).filter((v, j, all) => j === all.length - 1 || v.key || v.value);
    setDraft({ ...draft, variables: next });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)} className="w-[820px]" icon={Variable}
      title="Environments"
      description={<>Variables used as <span className="font-mono">{'{{name}}'}</span> in addresses, metadata and request bodies.</>}>
      <div className="flex h-[460px]">
        <div className="flex w-52 shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-card)]">
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {envs.map((e) => (
              <button key={e.id} onClick={() => { setDraft(structuredClone(e)); setReveal({}); }}
                className={cn('mb-0.5 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs',
                  draft?.id === e.id ? 'bg-[var(--color-accent)] text-[var(--color-accent-foreground)]' : 'hover:bg-[var(--color-muted)]')}>
                <span className="h-2 w-2 rounded-full" style={{ background: e.color || 'var(--color-primary)' }} />
                <span className="flex-1 truncate font-medium">{e.name}</span>
                {app?.activeEnvironmentId === e.id && <Check className="h-3 w-3" />}
              </button>
            ))}
          </div>
          <div className="border-t border-[var(--color-border)] p-2">
            <Button variant="outline" size="sm" className="w-full" onClick={create}><Plus />New environment</Button>
          </div>
        </div>
        {draft ? (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              <div className="flex items-end gap-3">
                <Field label="Name" className="flex-1"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
                <div className="flex gap-1.5 pb-1.5">
                  {SWATCHES.slice(0, 8).map((c) => (
                    <button key={c} onClick={() => setDraft({ ...draft, color: c })} style={{ background: c }}
                      className={cn('h-4 w-4 rounded-full', draft.color === c && 'ring-2 ring-[var(--color-foreground)] ring-offset-2 ring-offset-[var(--color-popover)]')} />
                  ))}
                </div>
              </div>
              <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
                <div className="grid grid-cols-[28px_1fr_1.5fr_60px] border-b border-[var(--color-border)] bg-[var(--color-card)] text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                  <div /><div className="px-2 py-1.5">Variable</div><div className="px-2 py-1.5">Value</div><div />
                </div>
                {vars.map((v, i) => {
                  const last = i === vars.length - 1;
                  const hidden = v.secret && !reveal[i];
                  return (
                    <div key={i} className="group grid grid-cols-[28px_1fr_1.5fr_60px] items-center border-b border-[var(--color-border)] last:border-b-0">
                      <div className="flex justify-center">
                        {!last && <input type="checkbox" checked={v.enabled} onChange={(e) => setVar(i, { enabled: e.target.checked })} className="h-3.5 w-3.5 accent-[var(--color-primary)]" />}
                      </div>
                      <input value={v.key} placeholder={last ? 'Add variable' : ''} spellCheck={false} onChange={(e) => setVar(i, { key: e.target.value })}
                        className="h-8 border-r border-[var(--color-border)] bg-transparent px-2 font-mono text-[11.5px] outline-none" />
                      <input value={v.value} type={hidden ? 'password' : 'text'} spellCheck={false} onChange={(e) => setVar(i, { value: e.target.value })}
                        className="h-8 bg-transparent px-2 font-mono text-[11.5px] outline-none" />
                      <div className="flex items-center justify-center gap-1.5">
                        {!last && (
                          <>
                            <button title={v.secret ? 'Secret: hidden on screen' : 'Mark as secret'}
                              onClick={() => (v.secret ? setReveal({ ...reveal, [i]: !reveal[i] }) : setVar(i, { secret: true }))}
                              onDoubleClick={() => setVar(i, { secret: !v.secret })}
                              className={cn('text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]', v.secret && 'text-amber-500')}>
                              {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                            <button className="text-[var(--color-muted-foreground)] opacity-0 hover:text-red-500 group-hover:opacity-100"
                              onClick={() => setDraft({ ...draft, variables: draft.variables.filter((_, j) => j !== i) })}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[10.5px] text-[var(--color-muted-foreground)]">Click the eye to mark a variable secret; double-click it to unmark. Values are stored locally in the app's data folder.</p>
            </div>
            <div className="flex items-center gap-2 border-t border-[var(--color-border)] bg-[var(--color-card)] px-5 py-3">
              {draft.id && (
                <Button variant="ghost" className="text-red-500 hover:text-red-500" onClick={async () => {
                  if (!window.confirm(`Delete "${draft.name}"?`)) return;
                  await api.deleteEnvironment(draft.id);
                  await refreshState();
                  setDraft(null);
                }}><Trash2 />Delete</Button>
              )}
              <div className="flex-1" />
              {draft.id && app?.activeEnvironmentId !== draft.id && (
                <Button variant="outline" onClick={async () => { await api.setActiveEnvironment(draft.id); refreshState(); }}>Make active</Button>
              )}
              <Button onClick={save} disabled={saving}>{saving && <Loader2 className="animate-spin" />}Save</Button>
            </div>
          </div>
        ) : (
          <EmptyState icon={Variable} title="No environments" description="Create one to keep tokens and hostnames out of your requests.">
            <Button size="sm" onClick={create}><Plus />New environment</Button>
          </EmptyState>
        )}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

function SettingsDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const app = useStore((s) => s.app);
  const refreshState = useStore((s) => s.refreshState);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const details = useStore((s) => s.details);
  const open = dialog?.type === 'settings';
  const [draft, setDraft] = useState<Settings | null>(null);

  useEffect(() => {
    if (open && app) setDraft({ ...app.settings });
  }, [open, app]);

  const save = async () => {
    if (!draft) return;
    try {
      await api.saveSettings(draft);
      await refreshState();
      // Templates depend on the naming setting.
      if (draft.useProtoNames !== app?.settings.useProtoNames) {
        for (const key of Object.keys(details)) useStore.getState().forgetDetails(key.split('|')[0]);
      }
      toast.success('Settings saved');
      setDialog(null);
    } catch (err) {
      toast.error('Could not save settings', { description: errorMessage(err) });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)} icon={SettingsIcon} title="Settings"
      footer={<><Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
      {draft && (
        <div className="space-y-5 p-5">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Default timeout (ms)"><Input type="number" value={draft.defaultTimeoutMs} onChange={(e) => setDraft({ ...draft, defaultTimeoutMs: Number(e.target.value) })} /></Field>
            <Field label="History size"><Input type="number" value={draft.historyLimit} onChange={(e) => setDraft({ ...draft, historyLimit: Number(e.target.value) })} /></Field>
            <Field label="Max message (MB)"><Input type="number" value={draft.maxMessageMB} onChange={(e) => setDraft({ ...draft, maxMessageMB: Number(e.target.value) })} /></Field>
          </div>
          <SettingRow title="Show default values" desc="Include zero-valued fields (empty strings, 0, false) in responses.">
            <Switch checked={draft.emitDefaults} onChange={(v) => setDraft({ ...draft, emitDefaults: v })} />
          </SettingRow>
          <SettingRow title="Use proto field names" desc="snake_case names as written in the .proto instead of lowerCamelCase JSON names.">
            <Switch checked={draft.useProtoNames} onChange={(v) => setDraft({ ...draft, useProtoNames: v })} />
          </SettingRow>
          <SettingRow title="Theme" desc="Dark matches the Kafka Event Inspector.">
            <Select value={theme} onChange={(e) => setTheme(e.target.value as 'dark' | 'light')} className="w-28">
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </Select>
          </SettingRow>
          <SettingRow title="Data folder" desc={<span className="font-mono">{app?.dataDir}</span>}>
            <Button variant="outline" size="sm" onClick={() => api.openDataDir()}><FolderOpen />Open</Button>
          </SettingRow>
          <SettingRow title="Connections" desc="Close cached connections, e.g. after replacing certificate files.">
            <Button variant="outline" size="sm" onClick={() => api.resetConnections().then(() => toast.success('Connections reset'))}>Reset</Button>
          </SettingRow>
          <p className="text-[10.5px] text-[var(--color-muted-foreground)]">gRPC Inspector v{app?.version}</p>
        </div>
      )}
    </Dialog>
  );
}

function SettingRow({ title, desc, children }: { title: string; desc: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium">{title}</div>
        <div className="truncate text-[11px] text-[var(--color-muted-foreground)]">{desc}</div>
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------

export async function saveTabToCollection(tabId: string, collectionId: string, name: string) {
  const { tabs, updateTab, refreshState } = useStore.getState();
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab) return;
  const saved = await api.saveRequest(collectionId, {
    id: tab.saved?.collectionId === collectionId ? tab.saved.requestId : '',
    name,
    sourceId: tab.sourceId,
    method: tab.method,
    serverId: tab.serverId,
    address: tab.address,
    tls: tab.tls,
    metadata: tab.metadata.filter((m) => m.key.trim()),
    body: tab.body,
    timeoutMs: tab.timeoutMs,
    updatedAt: 0,
  });
  updateTab(tabId, { saved: { collectionId, requestId: saved.id, name: saved.name }, dirty: false });
  await refreshState();
}

function SaveRequestDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const collections = useStore((s) => s.app?.collections ?? EMPTY);
  const tab = useStore((s) => (s.dialog?.type === 'save-request' ? s.tabs.find((t) => t.id === (s.dialog as { tabId: string }).tabId) : undefined));
  const open = dialog?.type === 'save-request';
  const [name, setName] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [newCollection, setNewCollection] = useState('');

  useEffect(() => {
    if (!open || !tab) return;
    setName(tab.saved?.name ?? tabTitle(tab));
    setCollectionId(tab.saved?.collectionId ?? collections[0]?.id ?? '__new');
    setNewCollection(collections.length ? '' : 'My requests');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    if (!tab) return;
    try {
      let target = collectionId;
      if (target === '__new') {
        const c = await api.saveCollection({ id: '', name: newCollection || 'My requests', requests: [], createdAt: 0 });
        target = c.id;
      }
      await saveTabToCollection(tab.id, target, name);
      toast.success(`Saved "${name}"`);
      setDialog(null);
    } catch (err) {
      toast.error('Could not save request', { description: errorMessage(err) });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)} icon={Save} title={tab?.saved ? 'Save request as…' : 'Save request'} className="w-[440px]"
      footer={<><Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={save} disabled={!name.trim()}>Save</Button></>}>
      <div className="space-y-4 p-5">
        <Field label="Name"><Input value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} /></Field>
        <Field label="Collection">
          <Select value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
            {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="__new">+ New collection…</option>
          </Select>
        </Field>
        {collectionId === '__new' && (
          <Field label="New collection name"><Input value={newCollection} onChange={(e) => setNewCollection(e.target.value)} placeholder="e.g. Payments" /></Field>
        )}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

function GrpcurlDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const open = dialog?.type === 'grpcurl';
  const command = open ? dialog.command : '';
  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)} icon={Terminal} title="grpcurl command" className="w-[680px]"
      description="The same call from a terminal, with variables resolved."
      footer={<Button onClick={() => copyText(command).then(() => { toast.success('Command copied'); setDialog(null); })}><Copy />Copy</Button>}>
      <pre className="selectable m-5 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3 font-mono text-[11.5px] leading-relaxed">{command}</pre>
    </Dialog>
  );
}

function ShortcutsDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const rows: [string, string[]][] = [
    ['Send request / send stream message', ['⇧', '↵']],
    ['Send request (alternative)', [MOD, '↵']],
    ['Command palette', [MOD, 'K']],
    ['New tab', [MOD, 'T']],
    ['Close tab', [MOD, 'W']],
    ['Next / previous tab', ['Ctrl', 'Tab']],
    ['Save request', [MOD, 'S']],
    ['Add proto files', [MOD, 'O']],
    ['Environments', [MOD, 'E']],
    ['History', [MOD, 'Y']],
    ['Settings', [MOD, ',']],
    ['Format JSON in editor', ['⇧', '⌥', 'F']],
    ['Trigger completion', ['Ctrl', 'Space']],
  ];
  return (
    <Dialog open={dialog?.type === 'shortcuts'} onOpenChange={(o) => !o && setDialog(null)} icon={Keyboard} title="Keyboard shortcuts" className="w-[420px]">
      <div className="space-y-2 p-5">
        {rows.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between">
            <span className="text-xs text-[var(--color-muted-foreground)]">{label}</span>
            <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
