// Mirrors the Go types exposed through Wails bindings.

export type TLSMode = 'plaintext' | 'tls' | 'insecure' | 'mtls';

export interface TLSConfig {
  mode: TLSMode | '';
  caCert: string;
  clientCert: string;
  clientKey: string;
  serverName: string;
}

export type SourceKind = 'files' | 'folder' | 'url' | 'reflection';

export interface Source {
  id: string;
  name: string;
  kind: SourceKind;
  paths: string[];
  importPaths: string[];
  urls: string[];
  address: string;
  tls: TLSConfig;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export interface Server { id: string; name: string; address: string; tls: TLSConfig; color: string }

export interface Variable { key: string; value: string; secret: boolean; enabled: boolean }
export interface Environment { id: string; name: string; color: string; variables: Variable[] }
export interface MetadataEntry { key: string; value: string; enabled: boolean }

export interface SavedRequest {
  id: string;
  name: string;
  sourceId: string;
  method: string;
  serverId: string;
  address: string;
  tls: TLSConfig;
  metadata: MetadataEntry[];
  body: string;
  timeoutMs: number;
  updatedAt: number;
}

export interface Collection { id: string; name: string; requests: SavedRequest[]; createdAt: number }

export interface HistoryEntry {
  id: string;
  sourceId: string;
  method: string;
  kind: MethodKind;
  serverId: string;
  address: string;
  tls: TLSConfig;
  metadata: MetadataEntry[];
  body: string;
  code: string;
  durationMs: number;
  response: string;
  at: number;
}

export interface Settings {
  defaultTimeoutMs: number;
  historyLimit: number;
  emitDefaults: boolean;
  useProtoNames: boolean;
  maxMessageMB: number;
}

export interface AppState {
  sources: Source[];
  servers: Server[];
  environments: Environment[];
  activeEnvironmentId: string;
  collections: Collection[];
  settings: Settings;
  dataDir: string;
  version: string;
}

export type MethodKind = 'unary' | 'server' | 'client' | 'bidi';

export interface MethodInfo {
  name: string;
  fullMethod: string;
  service: string;
  inputType: string;
  outputType: string;
  kind: MethodKind;
  comment: string;
  deprecated: boolean;
}

export interface ServiceInfo {
  name: string;
  shortName: string;
  package: string;
  file: string;
  comment: string;
  methods: MethodInfo[];
}

export interface SourceStatus {
  sourceId: string;
  state: 'idle' | 'loading' | 'ready' | 'error';
  error: string;
  warnings: string[];
  services: ServiceInfo[];
  files: string[];
  methodCount: number;
  loadedAt: number;
  loadMs: number;
}

export interface SchemaField {
  name: string;
  jsonName: string;
  number: number;
  type: string;
  label: '' | 'repeated' | 'optional' | 'map';
  comment: string;
  oneof: string;
  deprecated: boolean;
  enumValues: string[] | null;
  recursive: boolean;
  children: SchemaField[] | null;
}

export interface SchemaMessage { name: string; comment: string; fields: SchemaField[] }

export interface MethodDetail {
  method: MethodInfo;
  template: string;
  inputSchema: string;
  input: SchemaMessage;
  output: SchemaMessage;
}

export interface InvokeRequest {
  requestId: string;
  sourceId: string;
  method: string;
  serverId: string;
  address: string;
  tls: TLSConfig;
  metadata: MetadataEntry[];
  body: string;
  timeoutMs: number;
  environmentId: string;
}

export interface KV { key: string; value: string }

export interface CallResult {
  requestId: string;
  ok: boolean;
  code: string;
  codeNum: number;
  message: string;
  details: string[] | null;
  body: string;
  headers: KV[] | null;
  trailers: KV[] | null;
  durationMs: number;
  requestBytes: number;
  responseBytes: number;
  target: string;
  startedAt: number;
  stage: 'prepare' | 'call';
  sentMessages: number;
  recvMessages: number;
}

export interface StreamEvent {
  requestId: string;
  type: 'header' | 'sent' | 'message' | 'end';
  at: number;
  index: number;
  data: string;
  bytes: number;
  headers: KV[] | null;
  result: CallResult | null;
}

export interface ConnectionReport {
  target: string;
  state: string;
  latencyMs: number;
  health: string;
  error: string;
}

export const emptyTLS = (): TLSConfig => ({ mode: 'plaintext', caCert: '', clientCert: '', clientKey: '', serverName: '' });

export interface SourceReloaded { sourceId: string; name: string; state: string; error: string }
