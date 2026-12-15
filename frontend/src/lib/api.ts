// Thin typed wrapper over the Go methods Wails binds on window.go.main.App.
import type {
  AppState, CallResult, Server, Collection, ConnectionReport, Environment, HistoryEntry, InvokeRequest,
  MethodDetail, SavedRequest, Settings, Source, SourceStatus, TLSConfig,
} from './types';

type Bound = Record<string, (...args: unknown[]) => Promise<unknown>>;

declare global {
  interface Window {
    go?: { main?: { App?: Bound } };
    runtime?: {
      EventsOn: (name: string, cb: (...data: unknown[]) => void) => () => void;
      BrowserOpenURL: (url: string) => void;
      ClipboardSetText: (text: string) => Promise<boolean>;
    };
  }
}

function call<T>(name: string, ...args: unknown[]): Promise<T> {
  const fn = window.go?.main?.App?.[name];
  if (!fn) return Promise.reject(new Error('Backend unavailable: run the app through Wails'));
  return fn(...args) as Promise<T>;
}

export const api = {
  getState: () => call<AppState>('GetState'),
  saveSettings: (s: Settings) => call<Settings>('SaveSettings', s),

  pickProtoFiles: () => call<string[] | null>('PickProtoFiles'),
  pickFolder: (title: string) => call<string>('PickFolder', title),
  pickFile: (title: string) => call<string>('PickFile', title),
  openDataDir: () => call<void>('OpenDataDir'),

  saveSource: (s: Source) => call<Source>('SaveSource', s),
  deleteSource: (id: string) => call<void>('DeleteSource', id),
  sourceStatuses: () => call<SourceStatus[]>('SourceStatuses'),
  loadSource: (id: string, force: boolean) => call<SourceStatus>('LoadSource', id, force),

  methodDetail: (sourceId: string, method: string) => call<MethodDetail>('MethodDetail', sourceId, method),

  invoke: (req: InvokeRequest) => call<CallResult>('Invoke', req),
  cancelCall: (id: string) => call<void>('CancelCall', id),
  startStream: (req: InvokeRequest, sendFirst: boolean) => call<string>('StartStream', req, sendFirst),
  streamSend: (id: string, body: string) => call<void>('StreamSend', id, body),
  streamCloseSend: (id: string) => call<void>('StreamCloseSend', id),
  testConnection: (address: string, tls: TLSConfig, envId: string) =>
    call<ConnectionReport>('TestConnection', address, tls, envId),
  testServer: (serverId: string, envId: string) => call<ConnectionReport>('TestServer', serverId, envId),
  saveServer: (s: Server) => call<Server>('SaveServer', s),
  deleteServer: (id: string) => call<void>('DeleteServer', id),
  resetConnections: () => call<void>('ResetConnections'),
  grpcurl: (req: InvokeRequest) => call<string>('GrpcurlCommand', req),

  history: () => call<HistoryEntry[]>('History'),
  clearHistory: () => call<void>('ClearHistory'),
  deleteHistoryEntry: (id: string) => call<void>('DeleteHistoryEntry', id),

  saveEnvironment: (e: Environment) => call<Environment>('SaveEnvironment', e),
  deleteEnvironment: (id: string) => call<void>('DeleteEnvironment', id),
  setActiveEnvironment: (id: string) => call<void>('SetActiveEnvironment', id),

  saveCollection: (c: Collection) => call<Collection>('SaveCollection', c),
  deleteCollection: (id: string) => call<void>('DeleteCollection', id),
  saveRequest: (collectionId: string, r: SavedRequest) => call<SavedRequest>('SaveRequest', collectionId, r),
  deleteRequest: (collectionId: string, requestId: string) => call<void>('DeleteRequest', collectionId, requestId),
};

export function onEvent<T>(name: string, cb: (data: T) => void): () => void {
  const off = window.runtime?.EventsOn(name, (data) => cb(data as T));
  return off ?? (() => {});
}

export async function copyText(text: string) {
  try {
    if (window.runtime?.ClipboardSetText) {
      await window.runtime.ClipboardSetText(text);
      return;
    }
  } catch {
    /* fall through to the web clipboard */
  }
  await navigator.clipboard.writeText(text);
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
