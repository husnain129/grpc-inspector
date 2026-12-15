import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Eye, FileCode2, FolderOpen, FolderPlus, FolderTree, Globe, Loader2, Plus, Radio, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { api, errorMessage } from '@/lib/api';
import { emptyTLS, type Source, type SourceKind } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';
import { Field, Input } from './ui/input';
import { TLSFields } from './RequestPanel';

const KINDS: { kind: SourceKind; icon: React.ElementType; title: string; desc: string }[] = [
  { kind: 'files', icon: FileCode2, title: 'Proto files', desc: 'Pick one or more files' },
  { kind: 'folder', icon: FolderTree, title: 'Proto folder', desc: 'Every .proto inside' },
  { kind: 'reflection', icon: Radio, title: 'Server reflection', desc: 'Read from a live server' },
  { kind: 'url', icon: Globe, title: 'URL', desc: 'Download .proto files' },
];

function emptySource(kind: SourceKind): Source {
  return { id: '', name: '', kind, paths: [], importPaths: [], urls: [], address: '', tls: emptyTLS(), color: '', createdAt: 0, updatedAt: 0 };
}

export function SourceDialog() {
  const dialog = useStore((s) => s.dialog);
  const setDialog = useStore((s) => s.setDialog);
  const app = useStore((s) => s.app);
  const refreshState = useStore((s) => s.refreshState);
  const loadSource = useStore((s) => s.loadSource);
  const toggleExpanded = useStore((s) => s.toggleExpanded);
  const setSidebarView = useStore((s) => s.setSidebarView);
  const open = dialog?.type === 'source';
  const editing = open && dialog.editId ? app?.sources.find((s) => s.id === dialog.editId) : undefined;

  const [src, setSrc] = useState<Source>(emptySource('files'));
  const [urlText, setUrlText] = useState('');
  const [saving, setSaving] = useState(false);
  const autoPicked = useRef(false);

  useEffect(() => {
    if (!open) {
      autoPicked.current = false;
      return;
    }
    if (editing) {
      setSrc({ ...editing, tls: { ...emptyTLS(), ...editing.tls }, paths: editing.paths ?? [], importPaths: editing.importPaths ?? [], urls: editing.urls ?? [] });
      setUrlText((editing.urls ?? []).join('\n'));
      return;
    }
    const dropped = dialog.paths ?? [];
    if (dropped.length === 1 && !dropped[0].endsWith('.proto')) {
      setSrc({ ...emptySource('folder'), paths: dropped });
    } else if (dropped.length) {
      setSrc({ ...emptySource('files'), paths: dropped.filter((p) => p.endsWith('.proto')) });
    } else {
      setSrc(emptySource(dialog.kind ?? 'files'));
    }
    setUrlText('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dialog && 'editId' in dialog ? dialog.editId : undefined]);

  // Opening "Proto files…" goes straight to the native picker.
  useEffect(() => {
    if (open && !editing && src.kind === 'files' && src.paths.length === 0 && !autoPicked.current && !(dialog.paths?.length)) {
      autoPicked.current = true;
      addFiles();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, src.kind]);

  const addFiles = async () => {
    try {
      const picked = (await api.pickProtoFiles()) ?? [];
      if (picked.length) setSrc((s) => ({ ...s, paths: [...new Set([...s.paths, ...picked])] }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const pickFolder = async (target: 'root' | 'import') => {
    const dir = await api.pickFolder(target === 'root' ? 'Select the folder with your .proto files' : 'Select an import path').catch(() => '');
    if (!dir) return;
    if (target === 'root') setSrc((s) => ({ ...s, paths: [dir] }));
    else setSrc((s) => ({ ...s, importPaths: [...new Set([...s.importPaths, dir])] }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...src, urls: src.kind === 'url' ? urlText.split('\n').map((u) => u.trim()).filter(Boolean) : src.urls };
      const saved = await api.saveSource(payload);
      await refreshState();
      setDialog(null);
      setSidebarView('services');
      toggleExpanded(`src:${saved.id}`, true);
      const status = await loadSource(saved.id, true);
      if (status?.state === 'ready') {
        toast.success(`${saved.name} loaded`, {
          description: `${status.services.length} service(s), ${status.methodCount} method(s)${status.warnings.length ? ` · ${status.warnings.length} warning(s)` : ''}`,
        });
      } else if (status) {
        toast.error(`${saved.name} failed to load`, { description: status.error.split('\n')[0] });
      }
    } catch (err) {
      toast.error('Could not save source', { description: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const tracked = src.kind === 'files' || src.kind === 'folder';

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)} className="w-[640px]"
      icon={FileCode2}
      title={editing ? `Edit ${editing.name}` : 'Add proto source'}
      description="Where the service definitions come from. Requests are built from them."
      footer={
        <>
          <Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="animate-spin" />}{editing ? 'Save & reload' : 'Add & load'}</Button>
        </>
      }>
      <div className="space-y-5 p-5">
        {!editing && (
          <div className="grid grid-cols-4 gap-2">
            {KINDS.map(({ kind, icon: Icon, title, desc }) => (
              <button key={kind} onClick={() => setSrc({ ...emptySource(kind), name: src.name })}
                className={cn('flex flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left transition-all',
                  src.kind === kind ? 'border-[var(--color-primary)] bg-[var(--color-accent)]/60 ring-2 ring-[var(--color-primary)]/15' : 'border-[var(--color-border)] hover:border-[var(--color-muted-foreground)]/40')}>
                <Icon className={cn('h-4 w-4', src.kind === kind ? 'text-[var(--color-primary)]' : 'text-[var(--color-muted-foreground)]')} />
                <span className="text-xs font-semibold">{title}</span>
                <span className="text-[10.5px] text-[var(--color-muted-foreground)]">{desc}</span>
              </button>
            ))}
          </div>
        )}

        {tracked && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/8 px-3 py-2 text-[11px] leading-relaxed">
            <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>
              The file locations are saved and watched. When a proto file or one of its imports changes, it is recompiled automatically,
              so every request uses the latest definitions. You never need to select them again.
            </span>
          </div>
        )}

        {src.kind === 'files' && (
          <Field label={`Proto files (${src.paths.length})`}>
            <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
              {src.paths.length === 0 && <div className="px-3 py-4 text-center text-[11.5px] text-[var(--color-muted-foreground)]">No files selected. You can also drop .proto files onto the window.</div>}
              {src.paths.map((p) => (
                <div key={p} className="group flex items-center gap-2 border-b border-[var(--color-border)] px-3 py-1.5 last:border-b-0">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" />
                  <span className="text-[11.5px] font-medium">{p.split('/').pop()}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-[var(--color-muted-foreground)]" title={p}>{p}</span>
                  <button className="text-[var(--color-muted-foreground)] opacity-0 hover:text-red-500 group-hover:opacity-100"
                    onClick={() => setSrc({ ...src, paths: src.paths.filter((x) => x !== p) })}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <Button variant="outline" size="sm" className="self-start" onClick={addFiles}><Plus />Add files… (multi-select)</Button>
          </Field>
        )}

        {src.kind === 'folder' && (
          <Field label="Folder" hint="Every .proto file under it is compiled; the folder is also the root for imports. node_modules and hidden folders are skipped.">
            <div className="flex gap-1.5">
              <Input value={src.paths[0] ?? ''} className="font-mono" placeholder="/path/to/protos"
                onChange={(e) => setSrc({ ...src, paths: [e.target.value] })} />
              <Button variant="outline" onClick={() => pickFolder('root')}><FolderOpen />Browse</Button>
            </div>
          </Field>
        )}

        {src.kind === 'url' && (
          <Field label="URLs, one per line" hint="Raw .proto links. GitHub and GitLab file page links are converted to raw links. Files are downloaded again on reload.">
            <textarea value={urlText} onChange={(e) => setUrlText(e.target.value)} rows={4} spellCheck={false}
              placeholder="https://github.com/org/repo/blob/main/api/v1/service.proto"
              className="w-full resize-y rounded-md border border-[var(--color-input)] bg-[var(--color-background)] p-2.5 font-mono text-[11.5px] outline-none focus:border-[var(--color-primary)]" />
          </Field>
        )}

        {src.kind === 'reflection' && (
          <>
            <Field label="Server address" hint="The server must register the gRPC reflection service. {{variables}} from the active environment work here.">
              <Input value={src.address} className="font-mono" placeholder="localhost:50051"
                onChange={(e) => setSrc({ ...src, address: e.target.value })} />
            </Field>
            <TLSFields value={src.tls} onChange={(tls) => setSrc({ ...src, tls })} />
          </>
        )}

        {src.kind !== 'reflection' && (
          <Field label="Import paths" hint={<>Extra folders searched for imports such as <span className="font-mono">google/api/annotations.proto</span> or <span className="font-mono">common/v1/types.proto</span>. The selected files' own folders are always searched.</>}>
            {src.importPaths.map((p) => (
              <div key={p} className="flex items-center gap-2 rounded-md border border-[var(--color-border)] px-2.5 py-1">
                <FolderTree className="h-3.5 w-3.5 text-[var(--color-muted-foreground)]" />
                <span className="flex-1 truncate font-mono text-[11px]">{p}</span>
                <button className="text-[var(--color-muted-foreground)] hover:text-red-500" onClick={() => setSrc({ ...src, importPaths: src.importPaths.filter((x) => x !== p) })}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <Button variant="outline" size="sm" className="self-start" onClick={() => pickFolder('import')}><FolderPlus />Add import path…</Button>
          </Field>
        )}

        <Field label="Display name" hint="Optional. Defaults to the file, folder or server name.">
          <Input value={src.name} placeholder="e.g. Payments API" onChange={(e) => setSrc({ ...src, name: e.target.value })} />
        </Field>
      </div>
    </Dialog>
  );
}
