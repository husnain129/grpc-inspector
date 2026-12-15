// Monaco runs fully offline: the editor and the JSON worker are bundled by Vite.
import 'monaco-editor/esm/vs/editor/edcore.main';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/language/json/monaco.contribution';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import { loader } from '@monaco-editor/react';

self.MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    return label === 'json' ? new JsonWorker() : new EditorWorker();
  },
};

loader.config({ monaco });

monaco.editor.defineTheme('inspector-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'string.key.json', foreground: 'a5b4fc' },
    { token: 'string.value.json', foreground: '86efac' },
    { token: 'number', foreground: 'fbbf24' },
    { token: 'keyword.json', foreground: 'f472b6' },
  ],
  colors: {
    'editor.background': '#0a0a0a',
    'editor.lineHighlightBackground': '#141417',
    'editor.lineHighlightBorder': '#00000000',
    'editorLineNumber.foreground': '#3f3f46',
    'editorLineNumber.activeForeground': '#a1a1aa',
    'editorIndentGuide.background1': '#1c1c1e',
    'editor.selectionBackground': '#312e81aa',
    'editorWidget.background': '#111113',
    'editorWidget.border': '#27272a',
    'editorSuggestWidget.background': '#111113',
    'editorSuggestWidget.border': '#27272a',
    'editorSuggestWidget.selectedBackground': '#1e1b4b',
    'editorHoverWidget.background': '#111113',
    'editorHoverWidget.border': '#27272a',
    'scrollbarSlider.background': '#27272a88',
  },
});

monaco.editor.defineTheme('inspector-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'string.key.json', foreground: '4f46e5' },
    { token: 'string.value.json', foreground: '15803d' },
    { token: 'number', foreground: 'b45309' },
    { token: 'keyword.json', foreground: 'be185d' },
  ],
  colors: {
    'editor.background': '#ffffff',
    'editor.lineHighlightBackground': '#f4f4f5',
    'editor.lineHighlightBorder': '#00000000',
    'editorLineNumber.foreground': '#d4d4d8',
    'editorLineNumber.activeForeground': '#71717a',
  },
});

// One JSON Schema per open request editor, keyed by the editor model's URI.
const schemas = new Map<string, { uri: string; fileMatch: string[]; schema: unknown }>();

function applySchemas() {
  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    enableSchemaRequest: false,
    schemaValidation: 'error',
    schemas: [...schemas.values()],
  });
}

export function setModelSchema(modelUri: string, schemaJson: string | undefined) {
  if (!schemaJson) {
    if (schemas.delete(modelUri)) applySchemas();
    return;
  }
  try {
    schemas.set(modelUri, {
      uri: `grpc-inspector://schema/${encodeURIComponent(modelUri)}`,
      fileMatch: [modelUri],
      schema: JSON.parse(schemaJson),
    });
    applySchemas();
  } catch {
    /* a schema that does not parse is simply not applied */
  }
}

applySchemas();

export { monaco };
