import { contextBridge, ipcRenderer } from 'electron';
import type {
  AnchorRect,
  CertificateErrorEvent,
  ClearSiteDataPayload,
  CursorAgentConfigUpdate,
  CursorAgentRunRequest,
  CursorAgentStateSnapshot,
  CursorAgentTargetMode,
  DesktopAppLaunchConfig,
  DesktopAppSessionInfo,
  DesktopWindowAction,
  DownloadAction,
  ElectronDownloadEvent,
  ExtensionCreateTabEvent,
  ExtensionSidePanelEvent,
  ExtensionTabCommandEvent,
  ExtensionTabGroupEvent,
  FrameMuseBridge,
  InstalledExtensionInfo,
  IslandMode,
  IslandStateSnapshot,
  OpenUrlInTabEvent,
  WindowBounds,
  WindowControlAction,
} from './types';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => {
    listener(payload);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const bridge: FrameMuseBridge = {
  getPlatformInfo: () => ipcRenderer.invoke('fm:get-platform-info'),
  openExternal: (url: string) => ipcRenderer.invoke('fm:open-external', url),
  setAdBlockEnabled: (enabled: boolean) => ipcRenderer.invoke('fm:set-adblock', Boolean(enabled)),
  getBlockedCount: (partition?: string) => ipcRenderer.invoke('fm:get-blocked-count', partition),
  clearSiteData: (payload: ClearSiteDataPayload) => ipcRenderer.invoke('fm:clear-site-data', payload),
  clearPartitionData: (partition: string) => ipcRenderer.invoke('fm:clear-partition-data', partition),
  downloadAction: (id: string, action: DownloadAction, savePath?: string) =>
    ipcRenderer.invoke('fm:download-action', { id, action, savePath }),
  windowControl: (action: WindowControlAction) => ipcRenderer.invoke('fm:window-control', action),
  isWindowMaximized: () => ipcRenderer.invoke('fm:is-window-maximized'),

  // Chrome Extensions
  listExtensions: () => ipcRenderer.invoke('fm:ext-list'),
  installExtensionFromWebStore: (urlOrId: string) =>
    ipcRenderer.invoke('fm:ext-install-webstore', urlOrId),
  installExtensionFromFile: () => ipcRenderer.invoke('fm:ext-install-file'),
  installExtensionUnpacked: () => ipcRenderer.invoke('fm:ext-install-unpacked'),
  toggleExtension: (extensionId: string, enabled: boolean) =>
    ipcRenderer.invoke('fm:ext-toggle', { extensionId, enabled }),
  removeExtension: (extensionId: string) => ipcRenderer.invoke('fm:ext-remove', extensionId),
  reloadExtension: (extensionId: string) => ipcRenderer.invoke('fm:ext-reload', extensionId),
  activateExtensionAction: (payload: {
    extensionId: string;
    partition: string;
    webContentsId?: number;
    anchorRect?: AnchorRect;
  }) => ipcRenderer.invoke('fm:ext-activate-action', payload),
  openExtensionSidePanel: (payload: {
    extensionId: string;
    partition: string;
    webContentsId?: number;
  }) => ipcRenderer.invoke('fm:ext-open-side-panel', payload),
  closeExtensionSidePanel: (payload: { extensionId: string; partition: string }) =>
    ipcRenderer.invoke('fm:ext-close-side-panel', payload),
  openExtensionOptions: (payload: { extensionId: string; partition: string }) =>
    ipcRenderer.invoke('fm:ext-open-options', payload),
  syncActiveTabForExtensions: (payload: { partition: string; webContentsId: number }) =>
    ipcRenderer.invoke('fm:ext-sync-active-tab', payload),
  resolveExtensionCreatedTab: (payload: { requestId: string; webContentsId: number }) =>
    ipcRenderer.invoke('fm:ext-resolve-created-tab', payload),

  // Desktop / Local Applications
  pickLocalExecutable: () => ipcRenderer.invoke('fm:desktop-pick-executable'),
  listDesktopWindows: (options?: { includeThumbnails?: boolean }) =>
    ipcRenderer.invoke('fm:desktop-list-windows', options),
  createDesktopAppSession: (config: DesktopAppLaunchConfig) =>
    ipcRenderer.invoke('fm:desktop-create-session', config),
  getDesktopAppSession: (sessionId: string) =>
    ipcRenderer.invoke('fm:desktop-get-session', sessionId),
  launchDesktopAppInSession: (sessionId: string, override?: Partial<DesktopAppLaunchConfig>) =>
    ipcRenderer.invoke('fm:desktop-launch-session', { sessionId, override }),
  attachDesktopWindowToSession: (
    sessionId: string,
    target: { hwnd?: string; sourceId?: string; windowTitle?: string }
  ) => ipcRenderer.invoke('fm:desktop-attach-window', { sessionId, target }),
  controlDesktopSessionWindow: (sessionId: string, action: DesktopWindowAction) =>
    ipcRenderer.invoke('fm:desktop-control-window', { sessionId, action }),
  dockDesktopSession: (sessionId: string, bounds: WindowBounds | null) =>
    ipcRenderer.invoke('fm:desktop-dock-session', { sessionId, bounds }),
  undockAllDesktopSessions: () => ipcRenderer.invoke('fm:desktop-undock-all'),
  disposeDesktopAppSession: (sessionId: string) =>
    ipcRenderer.invoke('fm:desktop-dispose-session', sessionId),

  // Built-in Multi-Provider Cursor Agent
  getCursorAgentConfig: () => ipcRenderer.invoke('fm:agent-get-config'),
  saveCursorAgentConfig: (patch: CursorAgentConfigUpdate) =>
    ipcRenderer.invoke('fm:agent-save-config', patch),
  testCursorAgentConnection: (override?: CursorAgentConfigUpdate) =>
    ipcRenderer.invoke('fm:agent-test-connection', override),
  getCursorAgentState: () => ipcRenderer.invoke('fm:agent-get-state'),
  startCursorAgentRun: (request: CursorAgentRunRequest) =>
    ipcRenderer.invoke('fm:agent-start', request),
  stopCursorAgentRun: () => ipcRenderer.invoke('fm:agent-stop'),
  respondCursorAgentApproval: (payload: { approved: boolean; userReply?: string }) =>
    ipcRenderer.invoke('fm:agent-approval', payload),
  museLearning: (change) => ipcRenderer.invoke('fm:learning', change),
  readMuseMemory: () => ipcRenderer.invoke("fm:memory-read"),
  saveMuseMemory: (value) => ipcRenderer.invoke("fm:memory-save", value),
  clearCursorAgentHistory: () => ipcRenderer.invoke('fm:agent-clear'),
  getAgentMemorySnapshot: () => ipcRenderer.invoke('fm:agent-memory-get'),
  saveAgentMemoryMarkdown: (markdown: string) =>
    ipcRenderer.invoke('fm:agent-memory-save-md', markdown),
  resetAgentMemoryMarkdown: () => ipcRenderer.invoke('fm:agent-memory-reset-md'),
  deleteAgentMemoryItem: (payload: { kind: 'skill' | 'episode' | 'fact'; id: string }) =>
    ipcRenderer.invoke('fm:agent-memory-delete', payload),
  consolidateAgentMemory: () => ipcRenderer.invoke('fm:agent-memory-consolidate'),
  clearAgentLearnedMemory: () => ipcRenderer.invoke('fm:agent-memory-clear'),
  teachAgentSkill: (payload: {
    appContext: string;
    intent: string;
    procedureSummary: string;
    lesson?: string;
  }) => ipcRenderer.invoke('fm:agent-memory-teach-skill', payload),
  rememberAgentFact: (payload: { topic: string; fact: string; appContext?: string }) =>
    ipcRenderer.invoke('fm:agent-memory-remember-fact', payload),
  listWindowsSkills: () => ipcRenderer.invoke('fm:agent-windows-skills'),
  listDailyTaskRecipes: () => ipcRenderer.invoke('fm:agent-daily-recipes'),
  getCognitiveStats: () => ipcRenderer.invoke('fm:agent-cognitive-stats'),
  listKnowledgeFiles: () => ipcRenderer.invoke('fm:agent-knowledge-list'),
  saveKnowledgePlaybook: (payload: { filename: string; content: string }) =>
    ipcRenderer.invoke('fm:agent-knowledge-save', payload),
  listScheduledTasks: () => ipcRenderer.invoke('fm:agent-schedule-list'),
  addScheduledTask: (payload: { name: string; prompt: string; intervalMinutes: number; targetMode?: CursorAgentTargetMode }) =>
    ipcRenderer.invoke('fm:agent-schedule-add', payload),
  toggleScheduledTask: (payload: { id: string; enabled: boolean }) =>
    ipcRenderer.invoke('fm:agent-schedule-toggle', payload),
  deleteScheduledTask: (id: string) => ipcRenderer.invoke('fm:agent-schedule-delete', id),
  runScheduledTaskNow: (id: string) => ipcRenderer.invoke('fm:agent-schedule-run-now', id),
  runAgentBenchmark: () => ipcRenderer.invoke('fm:agent-run-benchmark'),
  exportAgentSkillBundle: () => ipcRenderer.invoke('fm:agent-export-skill-bundle'),
  importAgentSkillBundle: () => ipcRenderer.invoke('fm:agent-import-skill-bundle'),
  listAutomationRules: () => ipcRenderer.invoke('fm:agent-automation-list'),
  addAutomationRule: (payload: {
    name: string;
    triggerType: 'app_opened' | 'downloads_clutter' | 'high_memory_pressure' | 'repeated_workflow_detected' | 'error_pattern_detected';
    triggerValue: string;
    actionPrompt: string;
    targetMode?: CursorAgentTargetMode;
    autonomyMode?: 'suggest_first' | 'auto_safe_only';
    cooldownMinutes?: number;
  }) => ipcRenderer.invoke('fm:agent-automation-add', payload),
  toggleAutomationRule: (payload: { id: string; enabled: boolean }) =>
    ipcRenderer.invoke('fm:agent-automation-toggle', payload),
  deleteAutomationRule: (id: string) => ipcRenderer.invoke('fm:agent-automation-delete', id),
  scanProactiveInitiatives: () => ipcRenderer.invoke('fm:agent-initiatives-scan'),
  setIslandMode: (payload: { mode?: IslandMode; autoHide?: boolean; pinned?: boolean }) =>
    ipcRenderer.invoke('fm:island-set-mode', payload),
  getIslandState: () => ipcRenderer.invoke('fm:island-get-state'),

  // Event Subscriptions
  onDownloadUpdated: (listener: (event: ElectronDownloadEvent) => void) =>
    subscribe<ElectronDownloadEvent>('fm:download-updated', listener),
  onOpenUrlInTab: (listener: (event: OpenUrlInTabEvent) => void) =>
    subscribe<OpenUrlInTabEvent>('fm:open-url-in-tab', listener),
  onCertificateError: (listener: (event: CertificateErrorEvent) => void) =>
    subscribe<CertificateErrorEvent>('fm:certificate-error', listener),
  onWindowMaximizedChange: (listener: (maximized: boolean) => void) =>
    subscribe<boolean>('fm:window-maximized', listener),
  onExtensionsUpdated: (listener: (extensions: InstalledExtensionInfo[]) => void) =>
    subscribe<InstalledExtensionInfo[]>('fm:extensions-updated', listener),
  onExtensionSidePanel: (listener: (event: ExtensionSidePanelEvent) => void) =>
    subscribe<ExtensionSidePanelEvent>('fm:extension-side-panel', listener),
  onExtensionCreateTab: (listener: (event: ExtensionCreateTabEvent) => void) =>
    subscribe<ExtensionCreateTabEvent>('fm:extension-create-tab', listener),
  onExtensionTabCommand: (listener: (event: ExtensionTabCommandEvent) => void) =>
    subscribe<ExtensionTabCommandEvent>('fm:extension-tab-command', listener),
  onExtensionTabGroup: (listener: (event: ExtensionTabGroupEvent) => void) =>
    subscribe<ExtensionTabGroupEvent>('fm:extension-tab-group', listener),
  onDesktopSessionUpdated: (listener: (session: DesktopAppSessionInfo) => void) =>
    subscribe<DesktopAppSessionInfo>('fm:desktop-session-updated', listener),
  onCursorAgentState: (listener: (state: CursorAgentStateSnapshot) => void) =>
    subscribe<CursorAgentStateSnapshot>('fm:agent-state', listener),
  onIslandState: (listener: (state: IslandStateSnapshot) => void) =>
    subscribe<IslandStateSnapshot>('fm:island-state', listener),
};

contextBridge.exposeInMainWorld('frameMuse', bridge);
