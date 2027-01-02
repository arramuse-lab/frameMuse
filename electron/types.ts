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
  | 'snap-left'
  | 'snap-right'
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
  value?: string;
  hasKeyboardFocus?: boolean;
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
  getAgentMemorySnapshot: () => Promise<AgentMemorySnapshot>;
  saveAgentMemoryMarkdown: (markdown: string) => Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }>;
  resetAgentMemoryMarkdown: () => Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }>;
  deleteAgentMemoryItem: (payload: { kind: 'skill' | 'episode' | 'fact'; id: string }) => Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot }>;
  consolidateAgentMemory: () => Promise<{ ok: boolean; promoted: number; decayed: number; snapshot?: AgentMemorySnapshot }>;
  clearAgentLearnedMemory: () => Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot }>;
  teachAgentSkill: (payload: {
    appContext: string;
    intent: string;
    procedureSummary: string;
    lesson?: string;
  }) => Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }>;
  rememberAgentFact: (payload: {
    topic: string;
    fact: string;
    appContext?: string;
  }) => Promise<{ ok: boolean; snapshot?: AgentMemorySnapshot; error?: string }>;
  listWindowsSkills: () => Promise<WindowsSkillDefinition[]>;
  listDailyTaskRecipes: () => Promise<DailyTaskRecipe[]>;
  getCognitiveStats: () => Promise<{
    evolutionLevel: number;
    evolutionTitle: string;
    totalKnowledgeShards: number;
    externalDiskLines: number;
    learnedSkillsCount: number;
    learnedFactsCount: number;
    observedAnchorsCount: number;
    totalRunsLearned: number;
    knowledgeDir: string;
  }>;
  listKnowledgeFiles: () => Promise<Array<{ name: string; dir: string; lines: number; isBundled: boolean }>>;
  saveKnowledgePlaybook: (payload: { filename: string; content: string }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  listScheduledTasks: () => Promise<Array<{
    id: string;
    name: string;
    prompt: string;
    targetMode: CursorAgentTargetMode;
    intervalMinutes: number;
    enabled: boolean;
    lastRunAt?: number;
    nextRunAt: number;
    runCount: number;
  }>>;
  addScheduledTask: (payload: { name: string; prompt: string; intervalMinutes: number; targetMode?: CursorAgentTargetMode }) => Promise<{ ok: boolean; error?: string }>;
  toggleScheduledTask: (payload: { id: string; enabled: boolean }) => Promise<{ ok: boolean }>;
  deleteScheduledTask: (id: string) => Promise<{ ok: boolean }>;
  runScheduledTaskNow: (id: string) => Promise<{ ok: boolean }>;
  runAgentBenchmark: () => Promise<AgentBenchmarkReport>;
  exportAgentSkillBundle: () => Promise<SkillBundleExportResult>;
  importAgentSkillBundle: () => Promise<SkillBundleImportResult>;
  listAutomationRules: () => Promise<AutomationRule[]>;
  addAutomationRule: (payload: {
    name: string;
    triggerType: AutomationTriggerType;
    triggerValue: string;
    actionPrompt: string;
    targetMode?: CursorAgentTargetMode;
    autonomyMode?: 'suggest_first' | 'auto_safe_only';
    cooldownMinutes?: number;
  }) => Promise<{ ok: boolean; rule?: AutomationRule; error?: string }>;
  toggleAutomationRule: (payload: { id: string; enabled: boolean }) => Promise<{ ok: boolean }>;
  deleteAutomationRule: (id: string) => Promise<{ ok: boolean }>;
  scanProactiveInitiatives: () => Promise<ProactiveSuggestion[]>;
  setIslandMode: (payload: {
    mode?: IslandMode;
    autoHide?: boolean;
    pinned?: boolean;
  }) => Promise<IslandStateSnapshot>;
  getIslandState: () => Promise<IslandStateSnapshot>;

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
  onIslandState: (listener: (state: IslandStateSnapshot) => void) => () => void;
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
  | 'batch_actions'
  | 'clipboard_read'
  | 'clipboard_write'
  | 'run_command'
  | 'window_control'
  | 'learn_skill'
  | 'dom_action'
  | 'wait'
  | 'ask_user'
  | 'done';

export type CursorAgentStrategy =
  | 'deterministic_shortcut'
  | 'uia_control'
  | 'visual_gui'
  | 'app_switch'
  | 'shell_automation'
  | 'batch_macro'
  | 'recovery'
  | 'hitl';

export interface CursorAgentMicroAction {
  action: 'click' | 'double_click' | 'right_click' | 'type_text' | 'press_key' | 'wait';
  element_id?: string;
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  wait_ms?: number;
}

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
  /** Optional UIA element id (e.g. "uia-4") for deterministic OS-level coordinate resolution. */
  element_id?: string;
  /** Active sub-goal in the Tier 1 Goal Stack. */
  subgoal?: string;
  /** Verified milestone just completed (compressed into Tier 1 completed_milestones). */
  milestone_completed?: string;
  /** Honest self-reflection on why the previous step worked or failed, and how strategy adapts. */
  reflection?: string;
  /** Chosen execution strategy following Deterministic-First doctrine. */
  strategy?: CursorAgentStrategy;
  /** Durable heuristic/fix worth promoting through Selective Write Gate into Tier 2/3 memory. */
  lesson_learned?: string;
  /** Optional cross-app scratchpad variable key/value (Tier 1 Variable Registry). */
  remember_key?: string;
  remember_value?: string;
  /** Multi-step deterministic micro-actions executed atomically in a single turn (max 4). */
  actions?: CursorAgentMicroAction[];
  /** PowerShell read/automation command for run_command. */
  command?: string;
  /** Native Windows window action for window_control. */
  window_action?: 'maximize' | 'minimize' | 'restore' | 'snap_left' | 'snap_right' | 'close';
  /** Decomposed step-by-step Goal DAG plan created/updated by the agent. */
  plan?: string[];
  /** Durable environment/workflow fact observed on screen to persist in Tier 4 Semantic Memory. */
  observed_fact?: string;
  /** Skill title & procedure when agent explicitly invokes learn_skill. */
  skill_name?: string;
  skill_steps?: string[];
  /** System-2 deliberative confidence (0..100), post-action verification check, and fallback strategy */
  confidence_score?: number;
  verification_check?: string;
  fallback_plan?: string;
  /** Native WebContents DOM automation fields */
  dom_op?: 'click' | 'type' | 'extract_text' | 'scroll_to' | 'press_enter';
  dom_id?: string;
  dom_selector?: string;
}

export type ReasoningEffortLevel = 'balanced' | 'high' | 'extra_high';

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
  fastMode?: boolean;
  turboMode?: boolean;
  autoApprovePowerShell?: boolean;
  autoApproveConfirmations?: boolean;
  shareProfileWithCloud?: boolean;
  reasoningEffort?: ReasoningEffortLevel;
  lockConfiguredModel?: boolean;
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
  fastMode?: boolean;
  turboMode?: boolean;
  autoApprovePowerShell?: boolean;
  autoApproveConfirmations?: boolean;
  shareProfileWithCloud?: boolean;
  reasoningEffort?: ReasoningEffortLevel;
  lockConfiguredModel?: boolean;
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
  /** Post-action verification: whether the observed screen/window state actually changed. */
  stateChanged?: boolean;
  /** Percentage of visual pixel delta observed after this step (0..100). */
  visualDiffPct?: number;
  /** True when Loop & Deadlock Guard intervened or pivoted away from a repeat click. */
  loopGuarded?: boolean;
  subgoal?: string;
  reflection?: string;
  strategy?: CursorAgentStrategy;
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
  /** Tier 1 Working Memory live telemetry */
  currentSubgoal?: string;
  completedMilestones?: string[];
  crossAppVars?: Record<string, string>;
  loopGuardWarnings?: number;
  activeMemoryHintsCount?: number;
  taskPlan?: string[];
  activeSkills?: string[];
  activeArchetype?: string;
  cognitiveMode?: 'system1_fast' | 'system2_deep';
  compiledShardsCount?: number;
  knowledgeLinesIndexed?: number;
  multiAgentDag?: Array<{
    id: string;
    title: string;
    status: string;
    preferredTool: string;
  }>;
  criticVerdict?: string;
  verifierScore?: number;
  reflexHits?: number;
  lastStepMs?: number;
  avgStepMs?: number;
  selfHealsCount?: number;
  lastSelfHealNote?: string;
  ttcTelemetry?: string;
  cursorPosition?: DesktopCursorState;
  activePopups?: Array<{
    title: string;
    kind: string;
    messageText: string;
    buttonCount: number;
  }>;
  lastCaptureMs?: number;
  activeMemorySummary?: string;
  lastClipboardPreview?: string;
  lastCommandOutput?: string;
}

export interface DesktopCursorState {
  x: number;
  y: number;
  /** Normalized 0..1000 screen coordinates */
  normX: number;
  normY: number;
  screenWidth: number;
  screenHeight: number;
  hoveredElement?: string;
}

export interface DesktopPopupNotice {
  hwnd: string;
  title: string;
  processName: string;
  kind: 'modal_dialog' | 'toast_notification' | 'popup_window';
  messageText: string;
  bounds: { x: number; y: number; width: number; height: number };
  buttons: DesktopUiElementInfo[];
}

export type IslandMode = 'icon' | 'bar' | 'drawer';

export interface IslandStateSnapshot {
  mode: IslandMode;
  autoHide: boolean;
  pinned: boolean;
  dimmed: boolean;
}

// ── 6-Tier Adaptive Agent Memory (MEMORY.md Runtime) ────────────────────────

export interface AgentMemoryEpisode {
  id: string;
  timestamp: number;
  lastVerifiedAt: number;
  appContext: string;
  intent: string;
  triggerEvent: string;
  rootCause: string;
  verifiedResolution: string;
  verificationProof: string;
  successCount: number;
  failCount: number;
  reinforcementCount: number;
}

export type AgentSkillStatus = 'candidate' | 'verified' | 'degraded';

export interface AgentMemorySkill {
  id: string;
  appContext: string;
  intent: string;
  strategy: string;
  procedureSummary: string;
  lesson: string;
  status: AgentSkillStatus;
  successCount: number;
  failCount: number;
  reinforcementCount: number;
  createdAt: number;
  lastVerifiedAt: number;
}

export interface AgentMemoryParameters {
  schemaVersion: string;
  agentArchetype: string;
  maxIdenticalRepeats: number;
  maxStrategyFailures: number;
  rollingContextSteps: number;
  visualChangeThresholdPct: number;
  dedupSimilarityThreshold: number;
  skillPromotionSuccesses: number;
  circuitBreakerFailRate: number;
  decayDays: number;
}

export interface AgentMemoryFact {
  id: string;
  topic: string;
  fact: string;
  appContext: string;
  source: 'user' | 'observation';
  confidence: number;
  reinforcementCount: number;
  createdAt: number;
  lastVerifiedAt: number;
}

export interface AgentObservedAnchor {
  id: string;
  appContext: string;
  elementName: string;
  automationId?: string;
  controlType: string;
  normX: number;
  normY: number;
  successCount: number;
  lastVerifiedAt: number;
}

export interface WindowsSkillDefinition {
  id: string;
  name: string;
  category:
    | 'os'
    | 'browser'
    | 'office'
    | 'communication'
    | 'dev'
    | 'utility'
    | 'creative'
    | 'design'
    | 'multimedia'
    | 'daily'
    | 'automation'
    | 'recovery';
  skillTier?: 'core' | 'expert';
  appPatterns: string[];
  intentKeywords: string[];
  shortcuts: string[];
  procedure: string[];
  pitfalls: string[];
  qualityChecks?: string[];
  deterministicCommands?: string[];
  source: 'builtin' | 'learned';
}

export type DailyTaskArchetype =
  | 'daily_file_organization'
  | 'daily_pc_diagnostics'
  | 'daily_workspace_setup'
  | 'daily_web_research'
  | 'daily_communication'
  | 'expert_programming'
  | 'expert_uiux_design'
  | 'expert_photoshop'
  | 'expert_canva'
  | 'expert_capcut'
  | 'expert_multimedia_pro'
  | 'daily_general_assistant';

export interface DailyTaskBlueprint {
  archetype: DailyTaskArchetype;
  title: string;
  domainLabel: string;
  executionMode: 'shell_first' | 'gui_first' | 'hybrid';
  recommendedApps: string[];
  goalPlan: string[];
  qualityRubric: string[];
  riskCheckpoints: string[];
  matchedSkillIds: string[];
  promptBlock: string;
}

export interface DailyTaskRecipe {
  id: string;
  category: 'daily' | 'coding' | 'design' | 'multimedia';
  label: string;
  description: string;
  prompt: string;
  recommendedTarget: CursorAgentTargetMode;
}

export interface AgentMemorySnapshot {
  parameters: AgentMemoryParameters;
  memoryMarkdown: string;
  skills: AgentMemorySkill[];
  episodes: AgentMemoryEpisode[];
  facts?: AgentMemoryFact[];
  anchors?: AgentObservedAnchor[];
  builtinSkillsCount?: number;
  totalRunsLearned: number;
  lastConsolidatedAt?: number;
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

export interface AgentBenchmarkScenario {
  id: string;
  category: 'intelligence' | 'responsiveness' | 'self_healing' | 'safety';
  title: string;
  passed: boolean;
  latencyMs: number;
  score: number;
  details: string;
}

export interface AgentBenchmarkReport {
  version: string;
  ranAt: string;
  totalScenarios: number;
  passedScenarios: number;
  intelligenceScore: number;
  responsivenessScore: number;
  selfHealingScore: number;
  safetyScore: number;
  overallScore: number;
  avgLatencyMs: number;
  scenarios: AgentBenchmarkScenario[];
}

export interface SkillBundleExportResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  skillsCount?: number;
  factsCount?: number;
  playbooksCount?: number;
  error?: string;
}

export interface SkillBundleImportResult {
  ok: boolean;
  canceled?: boolean;
  importedSkills?: number;
  upgradedSkills?: number;
  skippedSkills?: number;
  importedFacts?: number;
  importedPlaybooks?: number;
  warnings?: string[];
  error?: string;
}

export type AutomationTriggerType =
  | 'app_opened'
  | 'downloads_clutter'
  | 'high_memory_pressure'
  | 'repeated_workflow_detected'
  | 'error_pattern_detected';

export interface AutomationRule {
  id: string;
  name: string;
  triggerType: AutomationTriggerType;
  triggerValue: string;
  actionPrompt: string;
  targetMode: CursorAgentTargetMode;
  autonomyMode: 'suggest_first' | 'auto_safe_only';
  cooldownMinutes: number;
  enabled: boolean;
  lastTriggeredAt?: number;
  triggerCount: number;
  isBuiltin?: boolean;
}

export interface ProactiveSuggestion {
  id: string;
  ruleId?: string;
  title: string;
  reason: string;
  prompt: string;
  targetMode: CursorAgentTargetMode;
  priority: 'high' | 'medium' | 'low';
  badge: string;
  canAutoRun: boolean;
}
