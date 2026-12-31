export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted' | 'paused';

export interface ElectronDownloadEvent {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  state: DownloadState;
  startedAt: number;
  updatedAt: number;
  isIncognito: boolean;
  partition: string;
  canResume: boolean;
}

export interface ClearSiteDataPayload {
  partition: string;
  origin?: string;
}

export interface CertificateErrorEvent {
  url: string;
  error: string;
  webContentsId: number;
}

export interface OpenUrlInTabEvent {
  url: string;
  partition: string;
  isIncognito: boolean;
}

export interface PlatformInfo {
  isElectron: true;
  platform: NodeJS.Platform;
  appVersion: string;
  electronVersion: string;
  chromiumVersion: string;
}

export type WindowControlAction = 'minimize' | 'maximize' | 'close' | 'toggle-fullscreen';
export type DownloadAction = 'pause' | 'resume' | 'cancel' | 'open' | 'show-in-folder';

// ── Chrome Extensions ────────────────────────────────────────────────────────

export type ExtensionSourceType = 'webstore' | 'crx' | 'unpacked';

export interface InstalledExtensionInfo {
  id: string;
  name: string;
  description: string;
  version: string;
  manifestVersion: number;
  enabled: boolean;
  source: ExtensionSourceType;
  installPath: string;
  storeUrl?: string;
  homepageUrl?: string;
  iconDataUrl?: string;
  hasSidePanel: boolean;
  sidePanelPath?: string;
  hasPopup: boolean;
  popupPath?: string;
  optionsPage?: string;
  installedAt: number;
  loadedPartitions: string[];
  lastError?: string;
}

export interface ExtensionSidePanelEvent {
  action: 'open' | 'close';
  extensionId: string;
  name?: string;
  iconDataUrl?: string;
  url?: string;
  partition: string;
}

export interface ExtensionCreateTabEvent {
  requestId: string;
  url: string;
  active: boolean;
  pinned?: boolean;
  partition: string;
}

export interface ExtensionTabCommandEvent {
  type: 'select' | 'remove' | 'pin' | 'unpin';
  webContentsId: number;
}

export interface ExtensionTabGroupEvent {
  groupId: number;
  title: string;
  color: string;
  collapsed: boolean;
  webContentsIds: number[];
  removed: boolean;
}

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ── Desktop / Local Application Frame & Controller ──────────────────────────

export type DesktopAppViewMode = 'interactive' | 'native-dock';
export type DesktopWindowAction =
  | 'focus'
  | 'minimize'
  | 'maximize'
  | 'restore'
  | 'restore-silent'
  | 'close'
  | 'kill';

export interface DesktopUiElementInfo {
  id: string;
  name: string;
  controlType: string;
  automationId?: string;
  normX: number;
  normY: number;
  normW: number;
  normH: number;
  isEnabled: boolean;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopWindowInfo {
  id: string;
  hwnd: string;
  pid: number;
  title: string;
  processName: string;
  executablePath?: string;
  sourceId?: string;
  thumbnailDataUrl?: string;
  appIconDataUrl?: string;
  bounds?: WindowBounds;
  isMinimized?: boolean;
  isMaximized?: boolean;
}

export interface DesktopAppLaunchConfig {
  sessionId?: string;
  name?: string;
  executablePath?: string;
  args?: string;
  workingDir?: string;
  windowTitleHint?: string;
  hwnd?: string;
  sourceId?: string;
  autoLaunch?: boolean;
  mode?: DesktopAppViewMode;
}

export interface DesktopAppSessionInfo {
  sessionId: string;
  frameUrl: string;
  name: string;
  executablePath?: string;
  args?: string;
  windowTitleHint?: string;
  hwnd?: string;
  pid?: number;
  sourceId?: string;
  windowTitle?: string;
  processName?: string;
  status: 'idle' | 'launching' | 'attached' | 'not-found' | 'exited' | 'error';
  mode: DesktopAppViewMode;
  error?: string;
}

export interface DesktopAppInputEvent {
  kind: 'mouse' | 'wheel' | 'key' | 'text';
  action?: 'move' | 'down' | 'up' | 'click' | 'dblclick' | 'rightclick' | 'drag' | 'press';
  normX?: number;
  normY?: number;
  toNormX?: number;
  toNormY?: number;
  steps?: number;
  button?: 'left' | 'right' | 'middle';
  deltaY?: number;
  key?: string;
  code?: string;
  text?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  backgroundMode?: boolean;
}

export interface FrameMuseBridge {
  getPlatformInfo: () => Promise<PlatformInfo>;
  openExternal: (url: string) => Promise<{ ok: boolean; error?: string }>;
  setAdBlockEnabled: (enabled: boolean) => Promise<boolean>;
  getBlockedCount: (partition?: string) => Promise<number>;
  clearSiteData: (payload: ClearSiteDataPayload) => Promise<{ ok: boolean; error?: string }>;
  clearPartitionData: (partition: string) => Promise<{ ok: boolean; error?: string }>;
  downloadAction: (id: string, action: DownloadAction, savePath?: string) => Promise<{ ok: boolean; error?: string }>;
  windowControl: (action: WindowControlAction) => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;

  // Chrome Extensions API
  listExtensions: () => Promise<InstalledExtensionInfo[]>;
  installExtensionFromWebStore: (
    urlOrId: string
  ) => Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }>;
  installExtensionFromFile: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    extension?: InstalledExtensionInfo;
    error?: string;
  }>;
  installExtensionUnpacked: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    extension?: InstalledExtensionInfo;
    error?: string;
  }>;
  toggleExtension: (
    extensionId: string,
    enabled: boolean
  ) => Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }>;
  removeExtension: (extensionId: string) => Promise<{ ok: boolean; error?: string }>;
  reloadExtension: (
    extensionId: string
  ) => Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }>;
  activateExtensionAction: (payload: {
    extensionId: string;
    partition: string;
    webContentsId?: number;
    anchorRect?: AnchorRect;
  }) => Promise<{ ok: boolean; opened?: 'side-panel' | 'popup' | 'clicked'; error?: string }>;
  openExtensionSidePanel: (payload: {
    extensionId: string;
    partition: string;
    webContentsId?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  closeExtensionSidePanel: (payload: {
    extensionId: string;
    partition: string;
  }) => Promise<{ ok: boolean }>;
  openExtensionOptions: (payload: {
    extensionId: string;
    partition: string;
  }) => Promise<{ ok: boolean; url?: string; error?: string }>;
  syncActiveTabForExtensions: (payload: {
    partition: string;
    webContentsId: number;
  }) => Promise<void>;
  resolveExtensionCreatedTab: (payload: {
    requestId: string;
    webContentsId: number;
  }) => Promise<void>;

  // Desktop / Local Apps API
  pickLocalExecutable: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    path?: string;
    name?: string;
  }>;
  listDesktopWindows: (options?: { includeThumbnails?: boolean }) => Promise<DesktopWindowInfo[]>;
  createDesktopAppSession: (
    config: DesktopAppLaunchConfig
  ) => Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }>;
  getDesktopAppSession: (
    sessionId: string
  ) => Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }>;
  launchDesktopAppInSession: (
    sessionId: string,
    override?: Partial<DesktopAppLaunchConfig>
  ) => Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }>;
  attachDesktopWindowToSession: (
    sessionId: string,
    target: { hwnd?: string; sourceId?: string; windowTitle?: string }
  ) => Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }>;
  controlDesktopSessionWindow: (
    sessionId: string,
    action: DesktopWindowAction
  ) => Promise<{ ok: boolean; error?: string }>;
  dockDesktopSession: (
    sessionId: string,
    bounds: WindowBounds | null
  ) => Promise<{ ok: boolean; error?: string }>;
  undockAllDesktopSessions: () => Promise<{ ok: boolean }>;
  disposeDesktopAppSession: (sessionId: string) => Promise<{ ok: boolean }>;

  // Built-in Multi-Provider Cursor Agent API
  getCursorAgentConfig: () => Promise<CursorAgentConfigPublic>;
  saveCursorAgentConfig: (
    patch: CursorAgentConfigUpdate
  ) => Promise<{ ok: boolean; config?: CursorAgentConfigPublic; error?: string }>;
  testCursorAgentConnection: (
    override?: CursorAgentConfigUpdate
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  getCursorAgentState: () => Promise<CursorAgentStateSnapshot>;
  startCursorAgentRun: (
    request: CursorAgentRunRequest
  ) => Promise<{ ok: boolean; runId?: string; error?: string }>;
  stopCursorAgentRun: () => Promise<{ ok: boolean }>;
  respondCursorAgentApproval: (payload: {
    approved: boolean;
    userReply?: string;
  }) => Promise<{ ok: boolean }>;
  museLearning: (change?: LearningChange) => Promise<MuseLearning>;
  readMuseMemory: () => Promise<MuseMemory>;
  saveMuseMemory: (value: MuseMemory) => Promise<void>;
  clearCursorAgentHistory: () => Promise<{ ok: boolean }>;

  // Event Subscriptions
  onDownloadUpdated: (listener: (event: ElectronDownloadEvent) => void) => () => void;
  onOpenUrlInTab: (listener: (event: OpenUrlInTabEvent) => void) => () => void;
  onCertificateError: (listener: (event: CertificateErrorEvent) => void) => () => void;
  onWindowMaximizedChange: (listener: (maximized: boolean) => void) => () => void;
  onExtensionsUpdated: (listener: (extensions: InstalledExtensionInfo[]) => void) => () => void;
  onExtensionSidePanel: (listener: (event: ExtensionSidePanelEvent) => void) => () => void;
  onExtensionCreateTab: (listener: (event: ExtensionCreateTabEvent) => void) => () => void;
  onExtensionTabCommand: (listener: (event: ExtensionTabCommandEvent) => void) => () => void;
  onExtensionTabGroup: (listener: (event: ExtensionTabGroupEvent) => void) => () => void;
  onDesktopSessionUpdated: (listener: (session: DesktopAppSessionInfo) => void) => () => void;
  onCursorAgentState: (listener: (state: CursorAgentStateSnapshot) => void) => () => void;
}

// ── Built-in Multi-Provider Cursor Agent ────────────────────────────────────

export type CursorAgentProvider = 'gemini' | 'openai' | 'openai-compatible';
export type CursorAgentTargetMode = 'auto' | 'screen' | 'window' | 'active-tab';
export type CursorAgentRunStatus =
  | 'idle'
  | 'running'
  | 'waiting-approval'
  | 'waiting-user'
  | 'completed'
  | 'stopped'
  | 'error';

export type CursorAgentActionType =
  | 'click'
  | 'double_click'
  | 'right_click'
  | 'move'
  | 'drag'
  | 'scroll'
  | 'type_text'
  | 'press_key'
  | 'launch_app'
  | 'switch_window'
  | 'open_url'
  | 'wait'
  | 'ask_user'
  | 'done';

export interface CursorAgentAction {
  thought: string;
  action: CursorAgentActionType;
  x?: number;
  y?: number;
  to_x?: number;
  to_y?: number;
  button?: 'left' | 'right' | 'middle';
  direction?: 'up' | 'down';
  amount?: number;
  text?: string;
  key?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  app_target?: string;
  app_args?: string;
  url?: string;
  wait_ms?: number;
  message?: string;
}

export interface CursorAgentConfigPublic {
  provider: CursorAgentProvider;
  geminiModel: string;
  openaiModel: string;
  customBaseUrl: string;
  customModel: string;
  hasGeminiKey: boolean;
  geminiKeyHint?: string;
  hasOpenaiKey: boolean;
  openaiKeyHint?: string;
  hasCustomKey: boolean;
  customKeyHint?: string;
  maxSteps: number;
  stepDelayMs: number;
  requireApproval: boolean;
  keepHostVisible: boolean;
}

export interface CursorAgentConfigUpdate {
  provider?: CursorAgentProvider;
  geminiApiKey?: string;
  clearGeminiApiKey?: boolean;
  geminiModel?: string;
  openaiApiKey?: string;
  clearOpenaiApiKey?: boolean;
  openaiModel?: string;
  customBaseUrl?: string;
  customApiKey?: string;
  clearCustomApiKey?: boolean;
  customModel?: string;
  maxSteps?: number;
  stepDelayMs?: number;
  requireApproval?: boolean;
  keepHostVisible?: boolean;
}

export interface CursorAgentStepLog {
  id: string;
  step: number;
  timestamp: number;
  thought: string;
  action: CursorAgentAction;
  summary: string;
  status: 'pending' | 'executed' | 'rejected' | 'error' | 'done';
  resultNote?: string;
  targetLabel?: string;
  thumbnailDataUrl?: string;
}

export interface CursorAgentRunRequest {
  incognito?: boolean;
  prompt: string;
  targetMode: CursorAgentTargetMode;
  targetHwnd?: string;
  desktopSessionId?: string;
  activeTabWebContentsId?: number;
  activeTabUrl?: string;
  activeTabTitle?: string;
}

export interface CursorAgentStateSnapshot {
  runId: string | null;
  status: CursorAgentRunStatus;
  prompt: string;
  provider: CursorAgentProvider;
  model: string;
  targetMode: CursorAgentTargetMode;
  currentTargetLabel: string;
  stepCount: number;
  maxSteps: number;
  steps: CursorAgentStepLog[];
  pendingAction?: CursorAgentAction;
  pendingSummary?: string;
  pendingQuestion?: string;
  finalMessage?: string;
  error?: string;
}

export interface MuseMemory {
  enabled: boolean;
  soul: string;
  memory: string;
}

export interface MuseLesson {
  key: string;
  field: 'soul' | 'memory';
  text: string;
  uses?: number;
}

export interface MuseLearning {
  active: boolean;
  lessons: MuseLesson[];
}

export type LearningChange = { active: boolean } | { forget: string } | { clear: true };
