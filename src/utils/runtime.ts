import type {
  AgentMemorySnapshot,
  AnchorRect,
  CursorAgentConfigPublic,
  CursorAgentConfigUpdate,
  CursorAgentRunRequest,
  CursorAgentStateSnapshot,
  CursorAgentTargetMode,
  DesktopAppLaunchConfig,
  DesktopAppSessionInfo,
  DesktopWindowAction,
  DailyTaskRecipe,
  DesktopWindowInfo,
  DownloadAction,
  InstalledExtensionInfo,
  IslandMode,
  IslandStateSnapshot,
  WindowBounds,
  WindowControlAction,
} from '../../electron/types';
import { canOpenExternally } from './url';

export const MOBILE_USER_AGENT_STRING =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.frameMuse);
}

export async function openExternalUrl(rawUrl: string): Promise<{ ok: boolean; error?: string }> {
  if (!canOpenExternally(rawUrl)) {
    return { ok: false, error: 'Hanya tautan HTTP/HTTPS yang dapat dibuka secara eksternal.' };
  }
  if (window.frameMuse) {
    return window.frameMuse.openExternal(rawUrl);
  }
  window.open(rawUrl, '_blank', 'noopener,noreferrer');
  return { ok: true };
}

export async function setElectronAdBlock(enabled: boolean): Promise<void> {
  if (window.frameMuse) {
    await window.frameMuse.setAdBlockEnabled(enabled);
  }
}

export async function clearSiteStorage(
  partition: string,
  origin?: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.frameMuse) {
    return window.frameMuse.clearSiteData({ partition, origin });
  }
  return {
    ok: true,
    error: 'Pada mode Web, cache & cookies situs eksternal dikelola oleh browser utama Anda.',
  };
}

export async function clearPartitionStorage(
  partition: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.frameMuse) {
    return window.frameMuse.clearPartitionData(partition);
  }
  return { ok: true };
}

export async function runDownloadAction(
  id: string,
  action: DownloadAction,
  savePath?: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.frameMuse) {
    return window.frameMuse.downloadAction(id, action, savePath);
  }
  return { ok: false, error: 'Aksi file unduhan tersedia pada aplikasi desktop Electron.' };
}

export async function runWindowControl(action: WindowControlAction): Promise<void> {
  if (window.frameMuse) {
    await window.frameMuse.windowControl(action);
  }
}

// ── Chrome Extension Helpers ─────────────────────────────────────────────────

export async function fetchInstalledExtensions(): Promise<InstalledExtensionInfo[]> {
  if (!window.frameMuse) {
    return [];
  }
  return window.frameMuse.listExtensions();
}

export async function installExtensionByWebStore(
  urlOrId: string
): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Instalasi ekstensi Chrome Web Store tersedia pada aplikasi desktop Electron frameMuse.',
    };
  }
  return window.frameMuse.installExtensionFromWebStore(urlOrId);
}

export async function installExtensionArchiveFile(): Promise<{
  ok: boolean;
  canceled?: boolean;
  extension?: InstalledExtensionInfo;
  error?: string;
}> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Instalasi paket .CRX/.ZIP tersedia pada aplikasi desktop Electron frameMuse.',
    };
  }
  return window.frameMuse.installExtensionFromFile();
}

export async function installExtensionUnpackedFolder(): Promise<{
  ok: boolean;
  canceled?: boolean;
  extension?: InstalledExtensionInfo;
  error?: string;
}> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Memuat folder ekstensi unpacked tersedia pada aplikasi desktop Electron frameMuse.',
    };
  }
  return window.frameMuse.installExtensionUnpacked();
}

export async function setExtensionEnabled(
  extensionId: string,
  enabled: boolean
): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.toggleExtension(extensionId, enabled);
}

export async function uninstallExtensionById(
  extensionId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.removeExtension(extensionId);
}

export async function reloadExtensionById(
  extensionId: string
): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.reloadExtension(extensionId);
}

export async function triggerExtensionAction(payload: {
  extensionId: string;
  partition: string;
  webContentsId?: number;
  anchorRect?: AnchorRect;
}): Promise<{ ok: boolean; opened?: 'side-panel' | 'popup' | 'clicked'; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Ekstensi Chrome hanya dapat dijalankan pada mode Desktop Electron.' };
  }
  return window.frameMuse.activateExtensionAction(payload);
}

export async function openExtensionSidePanelView(payload: {
  extensionId: string;
  partition: string;
  webContentsId?: number;
}): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Side Panel ekstensi tersedia pada mode Desktop Electron.' };
  }
  return window.frameMuse.openExtensionSidePanel(payload);
}

export async function notifyExtensionSidePanelClosed(payload: {
  extensionId: string;
  partition: string;
}): Promise<void> {
  if (window.frameMuse) {
    await window.frameMuse.closeExtensionSidePanel(payload);
  }
}

export async function getExtensionOptionsUrl(payload: {
  extensionId: string;
  partition: string;
}): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.openExtensionOptions(payload);
}

export function syncActiveExtensionTab(partition: string, webContentsId: number): void {
  if (window.frameMuse) {
    void window.frameMuse.syncActiveTabForExtensions({ partition, webContentsId });
  }
}

export function resolveExtensionNewTab(requestId: string, webContentsId: number): void {
  if (window.frameMuse) {
    void window.frameMuse.resolveExtensionCreatedTab({ requestId, webContentsId });
  }
}

// ── Desktop / Local App Helpers ──────────────────────────────────────────────

export async function pickLocalExecutableFile(): Promise<{
  ok: boolean;
  canceled?: boolean;
  path?: string;
  name?: string;
}> {
  if (!window.frameMuse) {
    return { ok: false, canceled: true };
  }
  return window.frameMuse.pickLocalExecutable();
}

export async function fetchOpenDesktopWindows(
  includeThumbnails = true
): Promise<DesktopWindowInfo[]> {
  if (!window.frameMuse) {
    return [];
  }
  return window.frameMuse.listDesktopWindows({ includeThumbnails });
}

export async function startDesktopAppSession(
  config: DesktopAppLaunchConfig
): Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Menjalankan dan membingkai aplikasi desktop lokal memerlukan versi Desktop Electron.',
    };
  }
  return window.frameMuse.createDesktopAppSession(config);
}

export async function launchDesktopSession(
  sessionId: string,
  override?: Partial<DesktopAppLaunchConfig>
): Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.launchDesktopAppInSession(sessionId, override);
}

export async function controlDesktopWindow(
  sessionId: string,
  action: DesktopWindowAction
): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.controlDesktopSessionWindow(sessionId, action);
}

export async function dockDesktopSessionToRect(
  sessionId: string,
  bounds: WindowBounds | null
): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.dockDesktopSession(sessionId, bounds);
}

export function undockAllDesktopWindows(): void {
  if (window.frameMuse) {
    void window.frameMuse.undockAllDesktopSessions();
  }
}

export function disposeDesktopSession(sessionId: string): void {
  if (window.frameMuse) {
    void window.frameMuse.disposeDesktopAppSession(sessionId);
  }
}

// ── Built-in Multi-Provider Cursor Agent Helpers ─────────────────────────────

export const DEFAULT_WEB_AGENT_CONFIG: CursorAgentConfigPublic = {
  provider: 'gemini',
  geminiModel: 'gemini-helium',
  openaiModel: 'gpt-4o',
  customBaseUrl: 'http://127.0.0.1:11434/v1',
  customModel: 'qwen2.5vl:7b',
  hasGeminiKey: false,
  hasOpenaiKey: false,
  hasCustomKey: false,
  maxSteps: 25,
  stepDelayMs: 250,
  requireApproval: false,
  keepHostVisible: false,
  fastMode: true,
  turboMode: false,
  autoApprovePowerShell: false,
  autoApproveConfirmations: false,
  shareProfileWithCloud: false,
};

export const DEFAULT_WEB_AGENT_STATE: CursorAgentStateSnapshot = {
  runId: null,
  status: 'idle',
  prompt: '',
  provider: 'gemini',
  model: 'gemini-helium',
  targetMode: 'auto',
  currentTargetLabel: 'Otomatis',
  stepCount: 0,
  maxSteps: 15,
  steps: [],
};

export async function fetchCursorAgentConfig(): Promise<CursorAgentConfigPublic> {
  if (!window.frameMuse) {
    return DEFAULT_WEB_AGENT_CONFIG;
  }
  return window.frameMuse.getCursorAgentConfig();
}

export async function updateCursorAgentConfig(
  patch: CursorAgentConfigUpdate
): Promise<{ ok: boolean; config?: CursorAgentConfigPublic; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Pengaturan API Agen Kursor disimpan secara lokal pada aplikasi desktop Electron.',
    };
  }
  return window.frameMuse.saveCursorAgentConfig(patch);
}

export async function testCursorAgentProvider(
  override?: CursorAgentConfigUpdate
): Promise<{ ok: boolean; message?: string; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Uji koneksi Agen Kursor memerlukan aplikasi desktop Electron.',
    };
  }
  return window.frameMuse.testCursorAgentConnection(override);
}

export async function fetchCursorAgentState(): Promise<CursorAgentStateSnapshot> {
  if (!window.frameMuse) {
    return DEFAULT_WEB_AGENT_STATE;
  }
  return window.frameMuse.getCursorAgentState();
}

export async function launchCursorAgentRun(
  request: CursorAgentRunRequest
): Promise<{ ok: boolean; runId?: string; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Agen Kursor desktop memerlukan aplikasi desktop Windows/Electron frameMuse.',
    };
  }
  return window.frameMuse.startCursorAgentRun(request);
}

export async function abortCursorAgentRun(): Promise<{ ok: boolean }> {
  if (!window.frameMuse) {
    return { ok: true };
  }
  return window.frameMuse.stopCursorAgentRun();
}

export async function sendCursorAgentApproval(payload: {
  approved: boolean;
  userReply?: string;
}): Promise<{ ok: boolean }> {
  if (!window.frameMuse) {
    return { ok: false };
  }
  return window.frameMuse.respondCursorAgentApproval(payload);
}

export async function resetCursorAgentHistory(): Promise<{ ok: boolean }> {
  if (!window.frameMuse) {
    return { ok: true };
  }
  return window.frameMuse.clearCursorAgentHistory();
}

export const DEFAULT_WEB_MEMORY_SNAPSHOT: AgentMemorySnapshot = {
  parameters: {
    schemaVersion: '2.0',
    agentArchetype: 'enterprise_office_worker',
    maxIdenticalRepeats: 2,
    maxStrategyFailures: 3,
    rollingContextSteps: 6,
    visualChangeThresholdPct: 1.2,
    dedupSimilarityThreshold: 0.9,
    skillPromotionSuccesses: 2,
    circuitBreakerFailRate: 0.25,
    decayDays: 90,
  },
  memoryMarkdown: '',
  skills: [],
  episodes: [],
  facts: [],
  anchors: [],
  builtinSkillsCount: 21,
  totalRunsLearned: 0,
};

export async function fetchAgentMemorySnapshot(): Promise<AgentMemorySnapshot> {
  if (!window.frameMuse) {
    return DEFAULT_WEB_MEMORY_SNAPSHOT;
  }
  return window.frameMuse.getAgentMemorySnapshot();
}

export async function updateAgentMemoryMarkdown(
  markdown: string
): Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memori persisten memerlukan aplikasi desktop Electron.' };
  }
  return window.frameMuse.saveAgentMemoryMarkdown(markdown);
}

export async function restoreDefaultAgentMemoryMarkdown(): Promise<{
  ok: boolean;
  snapshot?: AgentMemorySnapshot;
  error?: string;
}> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memori persisten memerlukan aplikasi desktop Electron.' };
  }
  return window.frameMuse.resetAgentMemoryMarkdown();
}

export async function removeAgentMemoryItem(payload: {
  kind: 'skill' | 'episode' | 'fact';
  id: string;
}): Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot }> {
  if (!window.frameMuse) {
    return { ok: false };
  }
  return window.frameMuse.deleteAgentMemoryItem(payload);
}

export async function runAgentMemoryConsolidation(): Promise<{
  ok: boolean;
  promoted: number;
  decayed: number;
  snapshot?: AgentMemorySnapshot;
}> {
  if (!window.frameMuse) {
    return { ok: false, promoted: 0, decayed: 0 };
  }
  return window.frameMuse.consolidateAgentMemory();
}

export async function wipeAgentLearnedMemory(): Promise<{
  ok: boolean;
  snapshot?: AgentMemorySnapshot;
}> {
  if (!window.frameMuse) {
    return { ok: false };
  }
  return window.frameMuse.clearAgentLearnedMemory();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) {
    return 'Baru saja';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin} mnt lalu`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return `${diffHr} jam lalu`;
  }
  return new Date(timestamp).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: diffHr > 24 * 300 ? 'numeric' : undefined,
  });
}

export async function teachNewAgentSkill(payload: {
  appContext: string;
  intent: string;
  procedureSummary: string;
  lesson?: string;
}): Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan aplikasi desktop Electron.' };
  }
  return window.frameMuse.teachAgentSkill(payload);
}

export async function saveAgentSemanticFact(payload: {
  topic: string;
  fact: string;
  appContext?: string;
}): Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan aplikasi desktop Electron.' };
  }
  return window.frameMuse.rememberAgentFact(payload);
}

export async function fetchDailyTaskRecipes(): Promise<DailyTaskRecipe[]> {
  if (!window.frameMuse?.listDailyTaskRecipes) {
    return [];
  }
  return window.frameMuse.listDailyTaskRecipes();
}

export async function fetchCognitiveStats() {
  if (!window.frameMuse?.getCognitiveStats) {
    return null;
  }
  return window.frameMuse.getCognitiveStats();
}

export async function fetchKnowledgeFiles() {
  if (!window.frameMuse?.listKnowledgeFiles) return [];
  return window.frameMuse.listKnowledgeFiles();
}

export async function createKnowledgePlaybook(filename: string, content: string) {
  if (!window.frameMuse?.saveKnowledgePlaybook) {
    return { ok: false, error: 'Hanya tersedia di aplikasi desktop Electron.' };
  }
  return window.frameMuse.saveKnowledgePlaybook({ filename, content });
}

export async function fetchScheduledTasks() {
  if (!window.frameMuse?.listScheduledTasks) return [];
  return window.frameMuse.listScheduledTasks();
}

export async function createScheduledTask(payload: {
  name: string;
  prompt: string;
  intervalMinutes: number;
  targetMode?: CursorAgentTargetMode;
}) {
  if (!window.frameMuse?.addScheduledTask) {
    return { ok: false, error: 'Hanya tersedia di aplikasi desktop Electron.' };
  }
  return window.frameMuse.addScheduledTask(payload);
}

export async function setScheduledTaskEnabled(id: string, enabled: boolean) {
  if (!window.frameMuse?.toggleScheduledTask) return { ok: false };
  return window.frameMuse.toggleScheduledTask({ id, enabled });
}

export async function removeScheduledTask(id: string) {
  if (!window.frameMuse?.deleteScheduledTask) return { ok: false };
  return window.frameMuse.deleteScheduledTask(id);
}

export async function triggerScheduledTaskNow(id: string) {
  if (!window.frameMuse?.runScheduledTaskNow) return { ok: false };
  return window.frameMuse.runScheduledTaskNow(id);
}

export async function runLiveAgentBenchmark() {
  if (!window.frameMuse?.runAgentBenchmark) {
    return null;
  }
  return window.frameMuse.runAgentBenchmark();
}

export async function exportSkillMacroBundle() {
  if (!window.frameMuse?.exportAgentSkillBundle) {
    return { ok: false, error: 'Hanya tersedia di aplikasi desktop Electron.' };
  }
  return window.frameMuse.exportAgentSkillBundle();
}

export async function importSkillMacroBundle() {
  if (!window.frameMuse?.importAgentSkillBundle) {
    return { ok: false, error: 'Hanya tersedia di aplikasi desktop Electron.' };
  }
  return window.frameMuse.importAgentSkillBundle();
}

export async function fetchAutomationRules() {
  if (!window.frameMuse?.listAutomationRules) return [];
  return window.frameMuse.listAutomationRules();
}

export async function createAutomationRule(payload: {
  name: string;
  triggerType: 'app_opened' | 'downloads_clutter' | 'high_memory_pressure' | 'repeated_workflow_detected' | 'error_pattern_detected';
  triggerValue: string;
  actionPrompt: string;
  targetMode?: CursorAgentTargetMode;
  autonomyMode?: 'suggest_first' | 'auto_safe_only';
  cooldownMinutes?: number;
}) {
  if (!window.frameMuse?.addAutomationRule) {
    return { ok: false, error: 'Hanya tersedia di aplikasi desktop Electron.' };
  }
  return window.frameMuse.addAutomationRule(payload);
}

export async function setAutomationRuleEnabled(id: string, enabled: boolean) {
  if (!window.frameMuse?.toggleAutomationRule) return { ok: false };
  return window.frameMuse.toggleAutomationRule({ id, enabled });
}

export async function removeAutomationRule(id: string) {
  if (!window.frameMuse?.deleteAutomationRule) return { ok: false };
  return window.frameMuse.deleteAutomationRule(id);
}

export async function fetchProactiveInitiatives() {
  if (!window.frameMuse?.scanProactiveInitiatives) return [];
  return window.frameMuse.scanProactiveInitiatives();
}

export async function setIslandUiMode(payload: {
  mode?: IslandMode;
  autoHide?: boolean;
  pinned?: boolean;
}): Promise<IslandStateSnapshot> {
  if (window.frameMuse?.setIslandMode) {
    return window.frameMuse.setIslandMode(payload);
  }
  return {
    mode: payload.mode ?? 'bar',
    autoHide: payload.autoHide ?? true,
    pinned: payload.pinned ?? false,
    dimmed: false,
  };
}

export async function fetchIslandState(): Promise<IslandStateSnapshot> {
  if (window.frameMuse?.getIslandState) {
    return window.frameMuse.getIslandState();
  }
  return {
    mode: 'bar',
    autoHide: true,
    pinned: false,
    dimmed: false,
  };
}

export function subscribeIslandState(
  listener: (state: IslandStateSnapshot) => void
): () => void {
  if (window.frameMuse?.onIslandState) {
    return window.frameMuse.onIslandState(listener);
  }
  return () => {};
}
