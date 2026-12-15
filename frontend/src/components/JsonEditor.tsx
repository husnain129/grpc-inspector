import { useEffect, useRef } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { monaco, setModelSchema } from '@/lib/monaco';
import { useStore } from '@/lib/store';

type Props = {
  value: string;
  onChange?: (v: string) => void;
  path: string; // one model per path keeps undo history per tab
  schema?: string;
  readOnly?: boolean;
  onRun?: () => void;
  onSave?: () => void;
  language?: string;
};

export function JsonEditor({ value, onChange, path, schema, readOnly, onRun, onSave, language = 'json' }: Props) {
  const theme = useStore((s) => s.theme);
  const runRef = useRef(onRun);
  const saveRef = useRef(onSave);
  runRef.current = onRun;
  saveRef.current = onSave;

  useEffect(() => {
    const uri = monaco.Uri.parse(path).toString();
    setModelSchema(uri, readOnly ? undefined : schema);
    return () => setModelSchema(uri, undefined);
  }, [path, schema, readOnly]);

  const onMount: OnMount = (editor, m) => {
    // Shift+Enter and Cmd/Ctrl+Enter send instead of inserting a line break.
    editor.addCommand(m.KeyMod.Shift | m.KeyCode.Enter, () => runRef.current?.());
    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.Enter, () => runRef.current?.());
    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => saveRef.current?.());
    // Monaco uses ⌘K to start chords; here it opens the command palette like everywhere else.
    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyK, () => useStore.getState().setPalette(true));
  };

  return (
    <Editor
      path={path}
      value={value}
      language={language}
      theme={theme === 'dark' ? 'inspector-dark' : 'inspector-light'}
      onChange={(v) => onChange?.(v ?? '')}
      onMount={onMount}
      loading={<div className="skeleton m-3 h-4 w-40" />}
      options={{
        readOnly,
        domReadOnly: readOnly,
        minimap: { enabled: false },
        fontSize: 12.5,
        lineHeight: 19,
        fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
        fontLigatures: true,
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 2,
        padding: { top: 10, bottom: 10 },
        renderLineHighlight: readOnly ? 'none' : 'line',
        lineNumbersMinChars: 3,
        glyphMargin: false,
        folding: true,
        showFoldingControls: 'mouseover',
        bracketPairColorization: { enabled: true },
        guides: { indentation: true, bracketPairs: false },
        quickSuggestions: { strings: true, other: true, comments: false },
        suggest: { showWords: false, preview: true },
        formatOnPaste: !readOnly,
        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8, useShadows: false },
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        stickyScroll: { enabled: true },
        wordWrap: readOnly ? 'on' : 'off',
        contextmenu: true,
      }}
    />
  );
}

// Formats the model's JSON in place, as Shift+Alt+F would.
export function formatJSON(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}
