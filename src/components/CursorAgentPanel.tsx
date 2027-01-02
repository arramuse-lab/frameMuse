import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  BellRing,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Monitor,
  MousePointerClick,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AgentMemorySnapshot,
  CursorAgentConfigPublic,
  CursorAgentProvider,
  CursorAgentTargetMode,
  DailyTaskRecipe,
  DesktopWindowInfo,
  IslandMode,
  IslandStateSnapshot,
  LearningChange,
  MuseLearning,
  MuseMemory,
} from '../../electron/types';
import { useBrowserStore } from '../store/useBrowserStore';
import {
  abortCursorAgentRun,
  DEFAULT_WEB_AGENT_CONFIG,
  DEFAULT_WEB_MEMORY_SNAPSHOT,
  fetchAgentMemorySnapshot,
  fetchCursorAgentConfig,
  fetchCursorAgentState,
  fetchIslandState,
  createKnowledgePlaybook,
  createScheduledTask,
  fetchCognitiveStats,
  fetchDailyTaskRecipes,
  fetchKnowledgeFiles,
  fetchScheduledTasks,
  removeScheduledTask,
  setScheduledTaskEnabled,
  triggerScheduledTaskNow,
  runLiveAgentBenchmark,
  exportSkillMacroBundle,
  importSkillMacroBundle,
  fetchAutomationRules,
  createAutomationRule,
  setAutomationRuleEnabled,
  removeAutomationRule,
  fetchProactiveInitiatives,
  fetchOpenDesktopWindows,
  isElectronRuntime,
  launchCursorAgentRun,
  removeAgentMemoryItem,
  resetCursorAgentHistory,
  restoreDefaultAgentMemoryMarkdown,
  runAgentMemoryConsolidation,
  runWindowControl,
  sendCursorAgentApproval,
  setIslandUiMode,
  subscribeIslandState,
  teachNewAgentSkill,
  testCursorAgentProvider,
  updateAgentMemoryMarkdown,
  updateCursorAgentConfig,
  wipeAgentLearnedMemory,
} from '../utils/runtime';

const GEMINI_MODEL_PRESETS = [
  { value: 'gemini-helium', label: 'gemini-helium (Cepat & hemat, default)' },
  { value: 'gemini-4-neon', label: 'gemini-4-neon (Cerdas & responsif)' },
  { value: 'gemini-4-carbon', label: 'gemini-4-carbon (Penalaran tertinggi)' },
  { value: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Paling ringan)' },
];

const OPENAI_MODEL_PRESETS = [
  { value: 'gpt-4o', label: 'gpt-4o (Vision stabil, default)' },
  { value: 'gpt-4.1', label: 'gpt-4.1 (Presisi tinggi)' },
  { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini (Cepat & hemat)' },
  { value: 'gpt-4o-mini', label: 'gpt-4o-mini (Ringan)' },
];

const QUICK_PROMPTS = [
  'Buka Notepad lalu ketik catatan rapat hari ini dengan 3 poin penting.',
  'Buka Kalkulator Windows lalu hitung 125 dikali 8 dan pastikan hasilnya tampil.',
  'Buka Microsoft Word dan buat dokumen kosong baru.',
];

interface CursorAgentPanelProps {
  /** Rendered inside the always-on-top webcam Dynamic Island floating window. */
  floating?: boolean;
}

export function CursorAgentPanel({ floating = false }: CursorAgentPanelProps = {}) {
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const agentState = useBrowserStore((s) => s.cursorAgentState);
  const setCursorAgentState = useBrowserStore((s) => s.setCursorAgentState);
  const setActivePanel = useBrowserStore((s) => s.setActivePanel);
  const pushToast = useBrowserStore((s) => s.pushToast);

  const isElectron = isElectronRuntime();
  const activeTab = useMemo(
    () => (floating ? undefined : tabs.find((t) => t.id === activeTabId) ?? tabs[0]),
    [floating, tabs, activeTabId]
  );

  const [islandState, setIslandState] = useState<IslandStateSnapshot>({
    mode: floating ? 'bar' : 'drawer',
    autoHide: true,
    pinned: false,
    dimmed: false,
  });

  const [subTab, setSubTab] = useState<'run' | 'memory' | 'evolution' | 'config'>('run');
  const [cogStats, setCogStats] = useState<Awaited<ReturnType<typeof fetchCognitiveStats>>>(null);
  const [knowledgeFiles, setKnowledgeFiles] = useState<Array<{ name: string; dir: string; lines: number; isBundled: boolean }>>([]);
  const [newPlaybookName, setNewPlaybookName] = useState('');
  const [newPlaybookContent, setNewPlaybookContent] = useState('');
  const [scheduledTasks, setScheduledTasks] = useState<Awaited<ReturnType<typeof fetchScheduledTasks>>>([]);
  const [newSchedName, setNewSchedName] = useState('');
  const [newSchedPrompt, setNewSchedPrompt] = useState('');
  const [newSchedMinutes, setNewSchedMinutes] = useState(60);
  const [benchmarkReport, setBenchmarkReport] =
    useState<Awaited<ReturnType<typeof runLiveAgentBenchmark>>>(null);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [automationRules, setAutomationRules] = useState<Awaited<ReturnType<typeof fetchAutomationRules>>>([]);
  const [initiatives, setInitiatives] = useState<Awaited<ReturnType<typeof fetchProactiveInitiatives>>>([]);
  const [newAutoName, setNewAutoName] = useState('');
  const [newAutoTrigger, setNewAutoTrigger] = useState<
    'app_opened' | 'downloads_clutter' | 'high_memory_pressure' | 'repeated_workflow_detected' | 'error_pattern_detected'
  >('app_opened');
  const [newAutoValue, setNewAutoValue] = useState('');
  const [newAutoPrompt, setNewAutoPrompt] = useState('');

  async function hydrateEvolution() {
    const [stats, files, scheds, rules, inits] = await Promise.all([
      fetchCognitiveStats(),
      fetchKnowledgeFiles(),
      fetchScheduledTasks(),
      fetchAutomationRules(),
      fetchProactiveInitiatives(),
    ]);
    setCogStats(stats);
    setKnowledgeFiles(files);
    setScheduledTasks(scheds);
    setAutomationRules(rules);
    setInitiatives(inits);
  }
  const [recipeCategory, setRecipeCategory] = useState<'daily' | 'coding' | 'design' | 'multimedia'>('daily');
  const [dailyRecipes, setDailyRecipes] = useState<DailyTaskRecipe[]>([]);
  const [memoryView, setMemoryView] = useState<'adaptive' | 'profile'>('adaptive');
  const [config, setConfig] = useState<CursorAgentConfigPublic>(DEFAULT_WEB_AGENT_CONFIG);
  const [memorySnapshot, setMemorySnapshot] = useState<AgentMemorySnapshot>(
    DEFAULT_WEB_MEMORY_SNAPSHOT
  );
  const [memoryMdDraft, setMemoryMdDraft] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [consolidatingMemory, setConsolidatingMemory] = useState(false);
  const [learning, setLearning] = useState<MuseLearning>();
  const [profile, setProfile] = useState<MuseMemory>();
  const [field, setField] = useState<'soul' | 'memory'>('memory');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savedProfile = useRef<MuseMemory | undefined>(undefined);

  const changeIslandState = (patch: { mode?: IslandMode; autoHide?: boolean; pinned?: boolean }) => {
    setIslandState((prev) => ({
      ...prev,
      ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
      ...(patch.autoHide !== undefined ? { autoHide: patch.autoHide } : {}),
      ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
    }));
    if (floating && isElectron) {
      void setIslandUiMode(patch)
        .then((next) => setIslandState(next))
        .catch(() => undefined);
    }
  };

  async function openMemory() {
    setSubTab('memory');
    void hydrateMemory();
    if (!isElectron || profile) return;
    try {
      savedProfile.current = await window.frameMuse!.readMuseMemory();
      setProfile(savedProfile.current);
      setNotice('');
    } catch {
      setNotice('Gagal membaca profil lokal.');
    }
  }

  const selectDrawerTab = (tab: 'run' | 'memory' | 'evolution' | 'config') => {
    if (floating && islandState.mode === 'drawer' && subTab === tab) {
      changeIslandState({ mode: 'bar' });
      return;
    }
    setSubTab(tab);
    if (tab === 'memory') {
      void openMemory();
    } else if (tab === 'evolution') {
      void hydrateEvolution();
    }
    if (floating) {
      changeIslandState({ mode: 'drawer' });
    }
  };

  async function persist(value: MuseMemory) {
    setSaving(true);
    try {
      await window.frameMuse!.saveMuseMemory(value);
      savedProfile.current = value;
      setProfile(value);
      setNotice('Tersimpan di perangkat ini.');
      return true;
    } catch {
      setNotice('Gagal menyimpan. Periksa ruang disk dan batas 500.000 karakter.');
      return false;
    } finally {
      setSaving(false);
    }
  }
  const [prompt, setPrompt] = useState('');
  const [targetMode, setTargetMode] = useState<CursorAgentTargetMode>('auto');
  const [targetHwnd, setTargetHwnd] = useState('');
  const [openWindows, setOpenWindows] = useState<DesktopWindowInfo[]>([]);
  const [loadingWindows, setLoadingWindows] = useState(false);

  // Settings form state
  const [provider, setProvider] = useState<CursorAgentProvider>('gemini');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-helium');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [openaiModel, setOpenaiModel] = useState('gpt-4o');
  const [customBaseUrl, setCustomBaseUrl] = useState('http://127.0.0.1:11434/v1');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customModel, setCustomModel] = useState('qwen2.5vl:7b');
  const [maxSteps, setMaxSteps] = useState(25);
  const [stepDelayMs, setStepDelayMs] = useState(250);
  const [teachApp, setTeachApp] = useState('Windows');
  const [teachIntent, setTeachIntent] = useState('');
  const [teachSteps, setTeachSteps] = useState('');
  const [teachingSkill, setTeachingSkill] = useState(false);
  const [requireApproval, setRequireApproval] = useState(false);
  const [fastMode, setFastMode] = useState(true);
  const [turboMode, setTurboMode] = useState(false);
  const [autoApprovePowerShell, setAutoApprovePowerShell] = useState(false);
  const [autoApproveConfirmations, setAutoApproveConfirmations] = useState(false);
  const [shareProfileWithCloud, setShareProfileWithCloud] = useState(false);
  const [keepHostVisible, setKeepHostVisible] = useState(false);
  const [reasoningEffort, setReasoningEffort] = useState<'balanced' | 'high' | 'extra_high'>('extra_high');
  const [lockConfiguredModel, setLockConfiguredModel] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [userReply, setUserReply] = useState('');

  const timelineEndRef = useRef<HTMLDivElement>(null);

  const isRunning =
    agentState.status === 'running' ||
    agentState.status === 'waiting-approval' ||
    agentState.status === 'waiting-user';

  async function refreshLearning(change?: LearningChange) {
    if (!window.frameMuse) return;
    try {
      setLearning(await window.frameMuse.museLearning(change));
    } catch {
      setNotice('Gagal mengakses hasil belajar lokal.');
    }
  }

  useEffect(() => {
    if (!isRunning) void refreshLearning();
  }, [isRunning]);

  useEffect(() => {
    if (!floating || !isElectron) return undefined;
    void fetchIslandState()
      .then((st) => setIslandState(st))
      .catch(() => undefined);
    return subscribeIslandState((st) => setIslandState(st));
  }, [floating, isElectron]);

  useEffect(() => {
    if (agentState.status === 'waiting-approval' || agentState.status === 'waiting-user') {
      setSubTab('run');
      if (floating) {
        setIslandState((prev) => ({ ...prev, mode: 'drawer', dimmed: false }));
      }
    }
  }, [agentState.status, floating]);

  const localLessons = learning?.active && !activeTab?.isIncognito ? learning.lessons : [];
  const compact = localLessons.some(l => l.key === 'length' && l.text.includes('ringkas'));
  const favorites = localLessons.filter(l => (l.uses ?? 0) >= 2)
    .sort((a, b) => b.uses! - a.uses!).slice(0, 2).map(l => 'Buka ' + l.text + '.');

  const syncFormFlagsFromConfig = (cfg: CursorAgentConfigPublic) => {
    setRequireApproval(cfg.requireApproval);
    setFastMode(cfg.fastMode !== false);
    setTurboMode(Boolean(cfg.turboMode));
    setAutoApprovePowerShell(Boolean(cfg.autoApprovePowerShell));
    setAutoApproveConfirmations(Boolean(cfg.autoApproveConfirmations));
    setShareProfileWithCloud(Boolean(cfg.shareProfileWithCloud));
    setKeepHostVisible(cfg.keepHostVisible);
    setReasoningEffort(cfg.reasoningEffort ?? 'extra_high');
    setLockConfiguredModel(cfg.lockConfiguredModel !== false);
  };

  const hydrateConfig = async () => {
    void fetchDailyTaskRecipes().then((list) => {
      if (Array.isArray(list) && list.length > 0) setDailyRecipes(list);
    });
    const cfg = await fetchCursorAgentConfig();
    setConfig(cfg);
    setProvider(cfg.provider);
    setGeminiModel(cfg.geminiModel);
    setOpenaiModel(cfg.openaiModel);
    setCustomBaseUrl(cfg.customBaseUrl);
    setCustomModel(cfg.customModel);
    setMaxSteps(cfg.maxSteps);
    setStepDelayMs(cfg.stepDelayMs);
    syncFormFlagsFromConfig(cfg);
  };

  const hydrateMemory = async () => {
    const snap = await fetchAgentMemorySnapshot().catch(() => DEFAULT_WEB_MEMORY_SNAPSHOT);
    setMemorySnapshot(snap);
    setMemoryMdDraft(snap.memoryMarkdown);
  };

  const refreshWindows = async () => {
    if (!isElectron) return;
    setLoadingWindows(true);
    const list = await fetchOpenDesktopWindows(false).catch(() => []);
    setOpenWindows(list);
    setLoadingWindows(false);
  };

  useEffect(() => {
    void hydrateConfig();
    void hydrateMemory();
    void fetchCursorAgentState()
      .then((st) => setCursorAgentState(st))
      .catch(() => undefined);
    void refreshWindows();
  }, []);

  useEffect(() => {
    if (agentState.status === 'completed' || agentState.status === 'error' || agentState.status === 'stopped') {
      void hydrateMemory();
    }
  }, [agentState.status]);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [agentState.steps.length, agentState.status]);

  const handleSaveMemoryMd = async () => {
    setSavingMemory(true);
    const res = await updateAgentMemoryMarkdown(memoryMdDraft);
    setSavingMemory(false);
    if (res.ok && res.snapshot) {
      setMemorySnapshot(res.snapshot);
      setMemoryMdDraft(res.snapshot.memoryMarkdown);
      pushToast('Doktrin MEMORY.md berhasil diperbarui & langsung dibaca agen.', 'success');
    } else {
      pushToast(res.error ?? 'Gagal menyimpan MEMORY.md.', 'error');
    }
  };

  const handleResetMemoryMd = async () => {
    const res = await restoreDefaultAgentMemoryMarkdown();
    if (res.ok && res.snapshot) {
      setMemorySnapshot(res.snapshot);
      setMemoryMdDraft(res.snapshot.memoryMarkdown);
      pushToast('MEMORY.md dikembalikan ke bawaan Enterprise 6-Tier.', 'info');
    }
  };

  const handleDeleteMemoryItem = async (kind: 'skill' | 'episode' | 'fact', id: string) => {
    const res = await removeAgentMemoryItem({ kind, id });
    if (res.ok && res.snapshot) {
      setMemorySnapshot(res.snapshot);
    }
  };

  const handleConsolidateMemory = async () => {
    setConsolidatingMemory(true);
    const res = await runAgentMemoryConsolidation();
    setConsolidatingMemory(false);
    if (res.ok && res.snapshot) {
      setMemorySnapshot(res.snapshot);
      pushToast(
        `Konsolidasi selesai: ${res.promoted} skill dipromosikan, ${res.decayed} skill usang ditandai.`,
        'success'
      );
    }
  };

  const handleTeachSkill = async () => {
    if (!teachIntent.trim() || !teachSteps.trim()) {
      pushToast('Isi nama skill dan langkah prosedurnya terlebih dahulu.', 'warning');
      return;
    }
    setTeachingSkill(true);
    try {
      const res = await teachNewAgentSkill({
        appContext: teachApp.trim() || 'Windows',
        intent: teachIntent.trim(),
        procedureSummary: teachSteps.trim(),
      });
      if (res.ok && res.snapshot) {
        setMemorySnapshot(res.snapshot);
        setTeachIntent('');
        setTeachSteps('');
        pushToast('Skill Windows baru berhasil dipelajari & disimpan!', 'success');
      } else {
        pushToast(res.error ?? 'Gagal menyimpan skill baru.', 'error');
      }
    } finally {
      setTeachingSkill(false);
    }
  };

  const handleClearLearnedMemory = async () => {
    const res = await wipeAgentLearnedMemory();
    if (res.ok && res.snapshot) {
      setMemorySnapshot(res.snapshot);
      pushToast('Seluruh skill & episode terpelajari telah dibersihkan.', 'info');
    }
  };

  const activeProviderReady =
    config.provider === 'gemini'
      ? config.hasGeminiKey
      : config.provider === 'openai'
      ? config.hasOpenaiKey
      : Boolean(config.customBaseUrl && config.customModel);

  const activeProviderLabel =
    config.provider === 'gemini'
      ? `Gemini · ${config.geminiModel}`
      : config.provider === 'openai'
      ? `ChatGPT / OpenAI · ${config.openaiModel}`
      : `Custom · ${config.customModel}`;

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setTestFeedback(null);
    const res = await updateCursorAgentConfig({
      provider,
      geminiApiKey: geminiApiKey.trim() || undefined,
      geminiModel: geminiModel.trim() || 'gemini-helium',
      openaiApiKey: openaiApiKey.trim() || undefined,
      openaiModel: openaiModel.trim() || 'gpt-4o',
      customBaseUrl: customBaseUrl.trim() || 'http://127.0.0.1:11434/v1',
      customApiKey: customApiKey.trim() || undefined,
      customModel: customModel.trim() || 'qwen2.5vl:7b',
      maxSteps,
      stepDelayMs,
      requireApproval,
      fastMode,
      turboMode,
      autoApprovePowerShell,
      autoApproveConfirmations,
      shareProfileWithCloud,
      keepHostVisible,
      reasoningEffort,
      lockConfiguredModel,
    });
    setSavingConfig(false);
    if (res.ok && res.config) {
      setConfig(res.config);
      syncFormFlagsFromConfig(res.config);
      setGeminiApiKey('');
      setOpenaiApiKey('');
      setCustomApiKey('');
      pushToast('Pengaturan API Agen Kursor berhasil disimpan.', 'success');
    } else {
      pushToast(res.error ?? 'Gagal menyimpan pengaturan agen.', 'error');
    }
  };

  const handleToggleShareProfileWithCloud = async (next: boolean) => {
    setShareProfileWithCloud(next);
    const res = await updateCursorAgentConfig({ shareProfileWithCloud: next });
    if (res.ok && res.config) {
      setConfig(res.config);
      syncFormFlagsFromConfig(res.config);
      pushToast(
        next
          ? 'Profil & Memori lokal (Soul/Memory) kini dibaca juga oleh Gemini/OpenAI.'
          : 'Profil lokal hanya digunakan untuk model lokal (127.0.0.1).',
        next ? 'success' : 'info'
      );
    }
  };

  const handleClearKey = async (which: CursorAgentProvider) => {
    const patch =
      which === 'gemini'
        ? { clearGeminiApiKey: true }
        : which === 'openai'
        ? { clearOpenaiApiKey: true }
        : { clearCustomApiKey: true };
    const res = await updateCursorAgentConfig(patch);
    if (res.ok && res.config) {
      setConfig(res.config);
      pushToast('API key telah dihapus dari penyimpanan lokal.', 'info');
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestFeedback(null);
    const res = await testCursorAgentProvider({
      provider,
      geminiApiKey: geminiApiKey.trim() || undefined,
      geminiModel: geminiModel.trim() || undefined,
      openaiApiKey: openaiApiKey.trim() || undefined,
      openaiModel: openaiModel.trim() || undefined,
      customBaseUrl: customBaseUrl.trim() || undefined,
      customApiKey: customApiKey.trim() || undefined,
      customModel: customModel.trim() || undefined,
    });
    setTestingConn(false);
    if (res.ok) {
      setTestFeedback({ ok: true, text: res.message ?? 'Koneksi berhasil.' });
    } else {
      setTestFeedback({ ok: false, text: res.error ?? 'Koneksi gagal.' });
    }
  };

  const handleToggleQuickApproval = async () => {
    const next = !config.requireApproval;
    const res = await updateCursorAgentConfig({
      requireApproval: next,
      ...(next ? { turboMode: false } : {}),
    });
    if (res.ok && res.config) {
      setConfig(res.config);
      syncFormFlagsFromConfig(res.config);
    }
  };

  const handleToggleTurbo = async () => {
    const next = !Boolean(config.turboMode);
    const res = await updateCursorAgentConfig(
      next
        ? {
            turboMode: true,
            autoApprovePowerShell: true,
            autoApproveConfirmations: true,
            fastMode: true,
            requireApproval: false,
          }
        : { turboMode: false }
    );
    if (res.ok && res.config) {
      setConfig(res.config);
      syncFormFlagsFromConfig(res.config);
      pushToast(
        next
          ? 'Mode Turbo aktif: PowerShell & aksi rutin otomatis disetujui.'
          : 'Mode Turbo dimatikan.',
        next ? 'success' : 'info'
      );
    }
  };

  const handleToggleAutoPs = async () => {
    const next = !Boolean(config.autoApprovePowerShell);
    const res = await updateCursorAgentConfig({
      autoApprovePowerShell: next,
      ...(!next && config.turboMode ? { turboMode: false } : {}),
    });
    if (res.ok && res.config) {
      setConfig(res.config);
      syncFormFlagsFromConfig(res.config);
      pushToast(
        next
          ? 'Auto-Approve PowerShell aktif (perintah destruktif fatal tetap diblokir).'
          : 'Auto-Approve PowerShell dimatikan.',
        next ? 'success' : 'info'
      );
    }
  };

  const handleStart = async (overridePrompt?: string) => {
    const finalPrompt = (overridePrompt ?? prompt).trim();
    if (!finalPrompt) {
      pushToast('Tulis perintah untuk Agen Kursor terlebih dahulu.', 'warning');
      return;
    }
    if (!isElectron) {
      pushToast('Agen Kursor desktop hanya berjalan di aplikasi Electron Windows frameMuse.', 'warning');
      return;
    }
    const note = finalPrompt.match(/^(\/ingat|\/soul|ingat bahwa|mulai sekarang)(?:\s+|$)([\s\S]*)/i);
    if (note) {
      if (saving) return;
      const key = /soul|mulai sekarang/i.test(note[1]) ? 'soul' : 'memory';
      setField(key);
      setMemoryView('profile');
      setSubTab('memory');
      if (floating) changeIslandState({ mode: 'drawer' });
      try {
        if (profile && profile !== savedProfile.current) {
          setNotice('Simpan perubahan profil sebelum menambahkan catatan.');
          return;
        }
        const current = profile ?? (await window.frameMuse!.readMuseMemory());
        savedProfile.current = current;
        setProfile(current);
        const text = note[2].trim().replace(/\s+/g, ' ');
        if (!text || text.length > 290 || /password|kata sandi|api[ _-]?key|token|\botp\b|sk-[\w-]{12,}/i.test(text)) {
          setNotice('Tulis catatan 1–290 karakter tanpa kredensial.');
          return;
        }
        const line = '[Muse] ' + text;
        const previous = current[key].split('\n').filter(l => l.trim() !== line).join('\n');
        if (await persist({ ...current, [key]: previous ? previous + '\n' + line : line })) {
          setPrompt('');
          setNotice('Tersimpan di akhir dokumen. ' + text);
        }
      } catch {
        setNotice('Gagal membaca profil lokal.');
      }
      return;
    }
    const res = await launchCursorAgentRun({
      prompt: finalPrompt,
      incognito: activeTab?.isIncognito,
      targetMode,
      targetHwnd: targetMode === 'window' ? targetHwnd : undefined,
      desktopSessionId: activeTab?.desktopSessionId,
      activeTabWebContentsId: activeTab?.webContentsId,
      activeTabUrl: activeTab?.url,
      activeTabTitle: activeTab?.title,
    });
    if (!res.ok) {
      if (!activeProviderReady && res.error?.includes('API Key')) {
        setSubTab('config');
        if (floating) changeIslandState({ mode: 'drawer' });
      }
      pushToast(res.error ?? 'Gagal memulai Agen Kursor.', 'error');
    } else if (!res.runId) {
      setPrompt('');
      await refreshLearning();
      pushToast('Preferensi tersimpan di perangkat ini. Lihat tab Memori.', 'success');
    }
  };

  const handleStop = async () => {
    await abortCursorAgentRun();
    pushToast('Agen Kursor dihentikan.', 'info');
  };

  const handleApproval = async (approved: boolean) => {
    await sendCursorAgentApproval({
      approved,
      userReply: userReply.trim() || undefined,
    });
    setUserReply('');
  };

  const handleApproveAndAuto = async (mode: 'powershell' | 'turbo') => {
    const patch =
      mode === 'turbo'
        ? {
            turboMode: true,
            autoApprovePowerShell: true,
            autoApproveConfirmations: true,
            fastMode: true,
            requireApproval: false,
          }
        : { autoApprovePowerShell: true };
    const res = await updateCursorAgentConfig(patch);
    if (res.ok && res.config) {
      setConfig(res.config);
      syncFormFlagsFromConfig(res.config);
    }
    await sendCursorAgentApproval({
      approved: true,
      userReply: userReply.trim() || undefined,
    });
    setUserReply('');
    pushToast(
      mode === 'turbo'
        ? 'Diizinkan & Mode Turbo aktif untuk langkah berikutnya.'
        : 'Diizinkan & Auto-Approve PowerShell aktif.',
      'success'
    );
  };

  const handleClearLog = async () => {
    await resetCursorAgentHistory();
  };

  const statusMeta = useMemo(() => {
    switch (agentState.status) {
      case 'running':
        return {
          label: `Jalan ${agentState.stepCount}/${agentState.maxSteps}`,
          dot: 'bg-sky-400 liquid-pulse-dot',
          cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
        };
      case 'waiting-approval':
        return {
          label: 'Menunggu Izin',
          dot: 'bg-amber-400 animate-pulse',
          cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        };
      case 'waiting-user':
        return {
          label: 'Butuh Jawaban',
          dot: 'bg-amber-400 animate-pulse',
          cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        };
      case 'completed':
        return {
          label: 'Selesai',
          dot: 'bg-emerald-400',
          cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        };
      case 'stopped':
        return {
          label: 'Berhenti',
          dot: 'bg-slate-400',
          cls: 'bg-slate-500/15 text-[var(--fg-secondary)]',
        };
      case 'error':
        return {
          label: 'Gagal',
          dot: 'bg-red-500',
          cls: 'bg-red-500/15 text-red-600 dark:text-red-400',
        };
      default:
        return {
          label: 'Siap',
          dot: activeProviderReady ? 'bg-emerald-400' : 'bg-amber-400',
          cls: 'bg-black/5 dark:bg-white/10 text-[var(--fg-secondary)]',
        };
    }
  }, [agentState.status, agentState.stepCount, agentState.maxSteps, activeProviderReady]);

  const totalMemoryCount =
    memorySnapshot.skills.length +
    memorySnapshot.episodes.length +
    (memorySnapshot.facts?.length ?? 0);

  const drawerOpen = !floating || islandState.mode === 'drawer';
  const drawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = drawerRef.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('.overflow-y-auto').forEach((node) => {
      node.scrollTop = 0;
    });
  }, [subTab, memoryView, drawerOpen]);

  // ── Mode 1: Auto-Hide Webcam Liquid Glass Icon Pill ─────────────────────
  if (floating && islandState.mode === 'icon') {
    return (
      <div className="flex w-full items-start justify-center pt-0.5">
        <button
          type="button"
          onClick={() => changeIslandState({ mode: 'bar' })}
          aria-label="Buka frameMuse Liquid Island"
          title="Klik atau arahkan kursor untuk membuka frameMuse (Alt+Shift+M)"
          className="liquid-glass-orb liquid-island-enter flex h-11 items-center gap-2 rounded-full px-3 text-white"
        >
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-500 shadow-[0_2px_10px_rgba(56,189,248,0.55)]">
            <Bot className="h-3.5 w-3.5 text-white" />
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#0c0e14] ${statusMeta.dot}`}
            />
          </span>
          {isRunning ? (
            <span className="pr-1 font-mono text-[10.5px] font-semibold tracking-tight text-sky-200 tabular-nums">
              {agentState.stepCount}/{agentState.maxSteps}
            </span>
          ) : null}
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Panel Agen Kursor AI"
      className={
        floating
          ? 'flex h-full w-full max-w-[952px] flex-col items-center overflow-hidden bg-transparent'
          : 'fm-enter z-30 flex h-full w-full max-w-[420px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-md)]'
      }
    >
      {/* ── Mode 2: Horizontal iPhone Liquid Glass Dynamic Island Capsule ─── */}
      <div
        className={
          floating
            ? 'liquid-glass-capsule liquid-island-enter flex w-full shrink-0 items-center gap-1.5 rounded-full px-2 py-1.5'
            : 'flex w-full shrink-0 flex-col gap-2 border-b border-[var(--border-hairline)] px-3 py-2.5'
        }
        style={floating ? ({ WebkitAppRegion: 'drag' } as CSSProperties) : undefined}
      >
        {/* Left: Muse Liquid Orb (click collapses to icon under webcam) */}
        <button
          type="button"
          onClick={() => {
            if (floating) changeIslandState({ mode: 'icon' });
          }}
          style={floating ? ({ WebkitAppRegion: 'no-drag' } as CSSProperties) : undefined}
          title={floating ? 'Sembunyikan ke ikon bawah webcam (Alt+Shift+M)' : 'Agen Kursor AI'}
          aria-label="Sembunyikan ke ikon bawah webcam"
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 text-white shadow-[0_4px_14px_rgba(37,99,235,0.45),inset_0_1px_1px_rgba(255,255,255,0.5)] transition-transform hover:scale-105 active:scale-95"
        >
          <Bot className="h-4 w-4" />
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white/90 dark:ring-[#121620] ${statusMeta.dot}`}
          />
        </button>

        {/* Center: Inline Horizontal Command Input / Live Running Ticker */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleStart();
          }}
          style={floating ? ({ WebkitAppRegion: 'no-drag' } as CSSProperties) : undefined}
          className="flex min-w-0 flex-1 items-center gap-1.5"
        >
          {isRunning ? (
            <button
              type="button"
              onClick={() => selectDrawerTab('run')}
              className="liquid-glass-pill flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full px-3 text-left"
            >
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-500" />
              <span className="truncate text-[12px] font-medium text-[var(--fg-primary)]">
                {agentState.currentSubgoal || agentState.prompt || 'Mengoperasikan Windows...'}
              </span>
              <span className="ml-auto shrink-0 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-600 dark:text-sky-300 tabular-nums">
                {agentState.stepCount}/{agentState.maxSteps}
                {agentState.lastCaptureMs ? ` · ${agentState.lastCaptureMs}ms` : ''}
              </span>
              {(agentState.activePopups?.length ?? 0) > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  <BellRing className="h-3 w-3" />
                  <span>{agentState.activePopups!.length}</span>
                </span>
              ) : null}
            </button>
          ) : (
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Perintahkan frameMuse... (CapCut, Word, /ingat ...)"
              aria-label="Perintah Agen Kursor AI"
              className="liquid-glass-pill h-9 min-w-[200px] flex-1 rounded-full px-3.5 text-[12.5px] text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:border-sky-500/70 focus:outline-none"
            />
          )}

          {/* Compact Target Mode Pill */}
          <select
            aria-label="Mode target layar"
            value={targetMode}
            disabled={isRunning}
            onChange={(e) => {
              const nextMode = e.target.value as CursorAgentTargetMode;
              setTargetMode(nextMode);
              if (nextMode === 'window' && floating) {
                void refreshWindows();
                setSubTab('run');
                changeIslandState({ mode: 'drawer' });
              }
            }}
            className="liquid-glass-pill h-9 w-[74px] shrink-0 cursor-pointer rounded-full px-2 text-[11px] font-medium text-[var(--fg-primary)] focus:outline-none disabled:opacity-50"
          >
            <option value="auto">Auto</option>
            <option value="screen">Layar</option>
            <option value="window">App...</option>
            {!floating ? <option value="active-tab">Tab</option> : null}
          </select>

          {/* Quick Turbo & Auto-PS Pills */}
          <button
            type="button"
            onClick={() => void handleToggleTurbo()}
            title="Mode Turbo: kecepatan kilat + auto-approve PowerShell & aksi rutin"
            className={`flex h-9 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-all ${
              config.turboMode
                ? 'border-amber-400/70 bg-amber-400/20 text-amber-700 shadow-[0_2px_10px_rgba(245,158,11,0.25)] dark:text-amber-200'
                : 'liquid-glass-pill text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{config.turboMode ? 'Turbo' : 'Turbo'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleAutoPs()}
            title="Auto-Approve perintah PowerShell non-destruktif"
            className={`flex h-9 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-all ${
              config.autoApprovePowerShell || config.turboMode
                ? 'border-emerald-400/70 bg-emerald-500/18 text-emerald-700 dark:text-emerald-300'
                : 'liquid-glass-pill text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">PS</span>
          </button>

          {isRunning ? (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-red-500 to-rose-600 px-3.5 text-[11.5px] font-semibold text-white shadow-[0_4px_14px_rgba(239,68,68,0.45)] transition-transform hover:brightness-105 active:scale-95"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              className="liquid-glass-btn-primary flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-semibold"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Jalan</span>
            </button>
          )}
        </form>

        {/* Right: Segmented Liquid Glass Drawer Tabs & Window Controls */}
        <div
          className="flex shrink-0 items-center gap-1"
          style={floating ? ({ WebkitAppRegion: 'no-drag' } as CSSProperties) : undefined}
        >
          <div className="liquid-glass-pill flex items-center gap-0.5 rounded-full p-0.5">
            <button
              type="button"
              onClick={() => selectDrawerTab('run')}
              title="Log, Resep 1-Klik & Telemetri"
              className={`flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-all ${
                drawerOpen && subTab === 'run'
                  ? 'liquid-glass-pill-active text-[var(--fg-primary)]'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Log</span>
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => selectDrawerTab('memory')}
              title="Memori 6-Tier, MEMORY.md & Profil Lokal"
              className={`flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-all disabled:opacity-45 ${
                drawerOpen && subTab === 'memory'
                  ? 'liquid-glass-pill-active text-[var(--fg-primary)]'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              <Brain className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Memori</span>
              {totalMemoryCount > 0 ? (
                <span className="rounded-full bg-sky-500/20 px-1.5 font-mono text-[9.5px] font-semibold text-sky-600 dark:text-sky-300">
                  {totalMemoryCount}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => selectDrawerTab('evolution')}
              title="Evolusi, Benchmark & Automasi"
              className={`flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-all ${
                drawerOpen && subTab === 'evolution'
                  ? 'liquid-glass-pill-active text-[var(--fg-primary)]'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Evolusi</span>
            </button>
            <button
              type="button"
              onClick={() => selectDrawerTab('config')}
              title="Pengaturan API Key & Kecerdasan"
              className={`relative flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-all ${
                drawerOpen && subTab === 'config'
                  ? 'liquid-glass-pill-active text-[var(--fg-primary)]'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">API</span>
              {!activeProviderReady ? (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              ) : null}
            </button>
          </div>

          {floating ? (
            <>
              <button
                type="button"
                onClick={() => changeIslandState({ pinned: !islandState.pinned })}
                title={
                  islandState.pinned
                    ? 'Disematkan (klik untuk aktifkan Auto-Hide ke ikon bawah webcam)'
                    : 'Auto-Hide aktif (klik untuk sematkan agar tidak menutup otomatis)'
                }
                aria-label="Toggle Pin / Auto-Hide"
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all ${
                  islandState.pinned
                    ? 'border-sky-400/60 bg-sky-500/18 text-sky-600 dark:text-sky-300'
                    : 'liquid-glass-pill text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                }`}
              >
                {islandState.pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() =>
                  changeIslandState({ mode: islandState.mode === 'drawer' ? 'bar' : 'drawer' })
                }
                title={islandState.mode === 'drawer' ? 'Ringkas ke bar horizontal' : 'Buka panel detail'}
                aria-label="Toggle panel detail"
                className="liquid-glass-pill flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
              >
                {islandState.mode === 'drawer' ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={() => {
              if (floating) {
                void runWindowControl('close');
              } else {
                setActivePanel('none');
              }
            }}
            aria-label="Tutup Agen Kursor AI"
            title={floating ? 'Tutup aplikasi' : 'Tutup panel'}
            className="liquid-glass-pill flex h-8 w-8 items-center justify-center rounded-full text-[var(--fg-secondary)] hover:border-red-400/50 hover:bg-red-500/15 hover:text-red-500"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ── Mode 3: Frosted Liquid Glass Dropdown Drawer ─────────────────── */}
      {drawerOpen ? (
        <div
          ref={drawerRef}
          className={
            floating
              ? 'liquid-glass-drawer liquid-island-enter mt-2 flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-[26px]'
              : 'flex min-h-0 flex-1 flex-col overflow-hidden'
          }
        >
          {subTab === 'memory' && memoryView === 'profile' ? (
            <div className="fm-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="liquid-glass-pill grid w-64 grid-cols-2 gap-1 rounded-full p-1">
                  <button
                    type="button"
                    onClick={() => setMemoryView('adaptive')}
                    className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                  >
                    6-Tier MEMORY.md
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemoryView('profile')}
                    className="liquid-glass-pill-active rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--fg-primary)]"
                  >
                    Profil Lokal Muse
                  </button>
                </div>
                <label className="liquid-glass-pill flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium text-[var(--fg-primary)]">
                  <input
                    type="checkbox"
                    checked={shareProfileWithCloud}
                    onChange={(e) => void handleToggleShareProfileWithCloud(e.target.checked)}
                    className="h-3.5 w-3.5 accent-sky-500"
                  />
                  <span>Izinkan Gemini/OpenAI membaca Profil &amp; Memori ini</span>
                </label>
              </div>
              {learning && (
                <section className="liquid-glass-card space-y-2 rounded-2xl p-3">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={learning.active}
                      onChange={(e) => void refreshLearning({ active: e.target.checked })}
                    />
                    Belajar otomatis di perangkat ini
                  </label>
                  <p className="leading-relaxed text-[var(--fg-secondary)]">
                    Muse mengenali preferensi dari pesan, jawaban klarifikasi, dan aplikasi yang digunakan agen.
                    Maksimal 40 catatan. Jeda untuk menghentikan pencatatan dan pemakaian hasil belajar.
                  </p>
                  <details>
                    <summary className="cursor-pointer font-medium">
                      Hasil belajar ({learning.lessons.length})
                    </summary>
                    {learning.lessons.length === 0 && (
                      <p className="mt-2">
                        Coba tulis “Saya suka desain minimalis” atau “Jawab lebih ringkas”.
                      </p>
                    )}
                    {[...learning.lessons].reverse().map((item) => (
                      <div
                        key={item.key}
                        className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2"
                      >
                        <span className="break-words">
                          <strong>{item.field === 'soul' ? 'Soul' : 'Memory'}</strong> · {item.text}
                          {item.uses ? ' · ' + item.uses + ' tugas' : ''}
                        </span>
                        <button
                          type="button"
                          className="shrink-0 underline"
                          onClick={() => void refreshLearning({ forget: item.key })}
                        >
                          Lupakan
                        </button>
                      </div>
                    ))}
                    {learning.lessons.length > 0 && (
                      <button
                        type="button"
                        className="mt-3 text-red-500"
                        onClick={() => {
                          if (
                            window.confirm(
                              'Hapus seluruh hasil belajar otomatis? Dokumen manual tetap tersimpan.'
                            )
                          ) {
                            void refreshLearning({ clear: true });
                          }
                        }}
                      >
                        Hapus semua hasil belajar
                      </button>
                    )}
                  </details>
                </section>
              )}
              {notice && (
                <p role="status" className="font-medium text-sky-600 dark:text-sky-300">
                  {notice}
                </p>
              )}
              {profile && (
                <>
                  <div className="flex items-center justify-between">
                    <select
                      aria-label="Dokumen Muse"
                      className="liquid-glass-pill rounded-full px-3 py-1.5"
                      value={field}
                      onChange={(e) => setField(e.target.value as typeof field)}
                    >
                      <option value="memory">Memory · fakta</option>
                      <option value="soul">Soul · gaya &amp; kebiasaan</option>
                    </select>
                    <label className="cursor-pointer font-medium text-sky-600 underline dark:text-sky-300">
                      Impor .md / .txt
                      <input
                        type="file"
                        hidden
                        accept=".md,.txt"
                        disabled={saving}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (file.size > 2_000_000) return setNotice('Berkas terlalu besar.');
                          try {
                            const text = (await file.text()).replace(
                              /^> \*\*About this file\.\*\*[^\n]*\n\s*/,
                              ''
                            );
                            setProfile({ ...profile, [field]: text });
                            setNotice('Impor mengganti isi dokumen ini. Tekan Simpan untuk menerapkan.');
                          } catch {
                            setNotice('Gagal membaca berkas.');
                          }
                        }}
                      />
                    </label>
                  </div>
                  <textarea
                    aria-label="Isi dokumen"
                    spellCheck={false}
                    disabled={saving}
                    value={profile[field]}
                    onChange={(e) => {
                      setProfile({ ...profile, [field]: e.target.value });
                      setNotice('Perubahan belum disimpan.');
                    }}
                    className="liquid-glass-card min-h-32 flex-1 resize-none rounded-2xl p-3 leading-relaxed focus:border-sky-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-[11px] text-[var(--fg-secondary)]">
                      <input
                        type="checkbox"
                        checked={profile.enabled}
                        disabled={saving}
                        onChange={(e) => {
                          setProfile({ ...profile, enabled: e.target.checked });
                          setNotice('Perubahan belum disimpan.');
                        }}
                      />
                      <span>Aktifkan pembacaan dokumen Soul &amp; Memory ini saat agen bekerja.</span>
                    </label>
                    <button
                      type="button"
                      disabled={saving}
                      className="liquid-glass-btn-primary rounded-full px-4 py-1.5 text-[11.5px] font-semibold"
                      onClick={() => void persist(profile)}
                    >
                      Simpan Profil
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : subTab === 'run' ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Live Telemetry Strip: Provider, Live Cursor, Capture ms, Memory, Popups */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium ${statusMeta.cls}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                    <span>{statusMeta.label}</span>
                  </span>
                  <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--fg-secondary)]">
                    <span>{activeProviderLabel}</span>
                  </span>
                  {agentState.cursorPosition ? (
                    <span
                      title={agentState.cursorPosition.hoveredElement || 'Posisi kursor Windows live'}
                      className="liquid-glass-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] text-sky-700 dark:text-sky-300 tabular-nums"
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>
                        ({agentState.cursorPosition.x}, {agentState.cursorPosition.y})
                      </span>
                    </span>
                  ) : null}
                  {typeof agentState.lastCaptureMs === 'number' ? (
                    <span className="liquid-glass-pill rounded-full px-2 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300 tabular-nums">
                      📸 {agentState.lastCaptureMs}ms
                    </span>
                  ) : null}
                  {agentState.activeMemorySummary ? (
                    <span className="liquid-glass-pill rounded-full px-2.5 py-0.5 font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                      🧠 {agentState.activeMemorySummary}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1 text-[10.5px] text-[var(--fg-secondary)]">
                    <input
                      type="checkbox"
                      checked={config.requireApproval}
                      disabled={isRunning}
                      onChange={() => void handleToggleQuickApproval()}
                      className="h-3 w-3 rounded accent-sky-500"
                    />
                    <span>Izin tiap aksi</span>
                  </label>
                  <span className="font-mono text-[10px] text-[var(--fg-muted)]">
                    Stop: Ctrl+Shift+Esc · Island: Alt+Shift+M
                  </span>
                </div>
              </div>

              {/* Active Windows Popup / Notice Alert Banner */}
              {(agentState.activePopups?.length ?? 0) > 0 ? (
                <div className="border-b border-amber-500/30 bg-amber-500/12 px-4 py-2">
                  <div className="flex items-start gap-2">
                    <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                        <span>Popup / Notifikasi Windows Terdeteksi ({agentState.activePopups!.length})</span>
                      </div>
                      <div className="mt-0.5 flex flex-col gap-0.5 text-[11px] text-[var(--fg-primary)]">
                        {agentState.activePopups!.map((pop, i) => (
                          <div key={i} className="truncate">
                            <span className="font-semibold">[{pop.kind === 'toast_notification' ? 'Toast' : 'Dialog'}] {pop.title}:</span>{' '}
                            <span className="text-[var(--fg-secondary)]">
                              {pop.messageText || 'Popup aktif di layar'} ({pop.buttonCount} tombol terbaca)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Pending Approval / User Question Banner */}
              {(agentState.status === 'waiting-approval' || agentState.status === 'waiting-user') ? (
                <div className="border-b border-amber-500/35 bg-amber-500/15 px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-semibold text-[var(--fg-primary)]">
                        {agentState.status === 'waiting-user'
                          ? 'Agen meminta klarifikasi / konfirmasi'
                          : agentState.pendingAction?.action === 'run_command'
                            ? 'Konfirmasi Perintah PowerShell'
                            : 'Konfirmasi Aksi Agen'}
                      </div>
                      <p className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-words text-[11.5px] leading-[1.45] text-[var(--fg-secondary)]">
                        {agentState.pendingQuestion || agentState.pendingSummary}
                      </p>
                      {agentState.pendingAction?.thought && agentState.status === 'waiting-approval' ? (
                        <p className="mt-1 text-[11px] italic text-[var(--fg-muted)]">
                          Alasan: {agentState.pendingAction.thought}
                        </p>
                      ) : null}

                      {agentState.status === 'waiting-user' ? (
                        <input
                          type="text"
                          value={userReply}
                          onChange={(e) => setUserReply(e.target.value)}
                          placeholder="Tulis jawaban atau arahan tambahan (opsional)..."
                          className="liquid-glass-pill mt-2 w-full rounded-full px-3.5 py-1.5 text-[12px] text-[var(--fg-primary)] focus:border-sky-500 focus:outline-none"
                        />
                      ) : null}

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleApproval(true)}
                          className="liquid-glass-btn-primary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Izinkan &amp; Lanjut</span>
                        </button>
                        {agentState.status === 'waiting-approval' ? (
                          <button
                            type="button"
                            onClick={() =>
                              void handleApproveAndAuto(
                                agentState.pendingAction?.action === 'run_command' ? 'powershell' : 'turbo'
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/20 px-3 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/30 dark:text-amber-200"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            <span>
                              {agentState.pendingAction?.action === 'run_command'
                                ? 'Izinkan & Auto-Approve PS'
                                : 'Izinkan & Mode Turbo'}
                            </span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleApproval(false)}
                          className="liquid-glass-pill inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-medium text-[var(--fg-secondary)] hover:text-red-500"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Tolak &amp; Stop</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Target Window Picker (shown inline when targetMode === 'window') */}
              {targetMode === 'window' ? (
                <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-2">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--fg-secondary)]">
                    Jendela Target:
                  </span>
                  <select
                    aria-label="Pilih jendela aplikasi target"
                    value={targetHwnd}
                    disabled={isRunning}
                    onChange={(e) => setTargetHwnd(e.target.value)}
                    className="liquid-glass-pill min-w-0 flex-1 rounded-full px-3 py-1 text-[11.5px] text-[var(--fg-primary)] focus:outline-none"
                  >
                    <option value="">Pilih jendela terbuka ({openWindows.length})...</option>
                    {openWindows.map((w) => (
                      <option key={w.hwnd} value={w.hwnd}>
                        {w.processName ? `[${w.processName}] ` : ''}
                        {w.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void refreshWindows()}
                    disabled={loadingWindows || isRunning}
                    title="Segarkan daftar jendela Windows"
                    className="liquid-glass-pill flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--fg-secondary)]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingWindows ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              ) : null}

              {/* Spacious 2-Column Horizontal Body */}
              <div className="fm-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
                {agentState.steps.length === 0 && agentState.status === 'idle' ? (
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
                    <div className="flex flex-col gap-3 md:col-span-5">
                      {!isElectron ? (
                        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/12 px-3.5 py-2.5 text-[11.5px] leading-[1.5] text-amber-800 dark:text-amber-200">
                          Pratinjau UI Web aktif. Kontrol kursor Windows, baca popup OS, dan pembukaan aplikasi{' '}
                          <code className="font-mono">.exe</code> berjalan pada versi desktop Electron Windows.
                        </div>
                      ) : null}

                      <div className="liquid-glass-card rounded-2xl p-3.5">
                        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--fg-primary)]">
                          <Monitor className="h-4 w-4 text-sky-500" />
                          <span>Liquid Glass Super-Agent</span>
                        </div>
                        <p className="mt-1.5 text-[11.5px] leading-[1.55] text-[var(--fg-secondary)]">
                          Mengambang rapi di bawah webcam, auto-hide ke ikon saat tidak dipakai, redup 15% saat
                          bekerja di latar belakang, membaca popup/notifikasi Windows, lokasi kursor live, dan
                          memori Anda tanpa looping.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <span className="liquid-glass-pill rounded-full px-2.5 py-0.5 text-[10px] font-medium text-[var(--fg-secondary)]">
                            ⚡ Capture JPEG Instan
                          </span>
                          <span className="liquid-glass-pill rounded-full px-2.5 py-0.5 text-[10px] font-medium text-[var(--fg-secondary)]">
                            🔔 Baca Popup &amp; Toast
                          </span>
                          <span className="liquid-glass-pill rounded-full px-2.5 py-0.5 text-[10px] font-medium text-[var(--fg-secondary)]">
                            🛡️ Anti-Loop A↔B
                          </span>
                        </div>
                      </div>

                      <div className="liquid-glass-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                            Otak AI &amp; Memori
                          </div>
                          <div className="truncate font-mono text-[11px] font-medium text-[var(--fg-primary)]">
                            {activeProviderLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectDrawerTab('config')}
                          className="liquid-glass-pill inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium text-[var(--fg-primary)]"
                        >
                          <Settings2 className="h-3 w-3" />
                          <span>{activeProviderReady ? 'Pengaturan' : 'Isi API Key'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2.5 md:col-span-7">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                          Tugas Harian &amp; Mode Ahli (1-Klik)
                        </span>
                        <div className="liquid-glass-pill flex items-center gap-0.5 rounded-full p-0.5">
                          {(
                            [
                              { id: 'daily', label: 'Harian' },
                              { id: 'coding', label: 'Coding' },
                              { id: 'design', label: 'Desain' },
                              { id: 'multimedia', label: 'Video' },
                            ] as const
                          ).map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setRecipeCategory(cat.id)}
                              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition-all ${
                                recipeCategory === cat.id
                                  ? 'liquid-glass-btn-primary'
                                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                              }`}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {dailyRecipes.filter((r) => r.category === recipeCategory).length > 0
                          ? dailyRecipes
                              .filter((r) => r.category === recipeCategory)
                              .map((recipe) => (
                                <button
                                  key={recipe.id}
                                  type="button"
                                  onClick={() => {
                                    setPrompt(recipe.prompt);
                                    setTargetMode(recipe.recommendedTarget);
                                  }}
                                  className="liquid-glass-card flex flex-col gap-0.5 rounded-2xl px-3.5 py-2.5 text-left transition-all hover:border-sky-400/60"
                                >
                                  <span className="text-[11.5px] font-semibold text-[var(--fg-primary)]">
                                    {recipe.label}
                                  </span>
                                  <span className="line-clamp-2 text-[10.5px] leading-[1.4] text-[var(--fg-muted)]">
                                    {recipe.description}
                                  </span>
                                </button>
                              ))
                          : [...favorites, ...QUICK_PROMPTS].slice(0, 4).map((sample) => (
                              <button
                                key={sample}
                                type="button"
                                onClick={() => setPrompt(sample)}
                                className="liquid-glass-card rounded-2xl px-3.5 py-2.5 text-left text-[11.5px] leading-[1.45] text-[var(--fg-secondary)] transition-all hover:border-sky-400/60 hover:text-[var(--fg-primary)]"
                              >
                                {sample}
                              </button>
                            ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
                    {/* Left Column: Active Mission + Multi-Agent Planner DAG + Telemetry */}
                    <div className="flex flex-col gap-2.5 md:col-span-5">
                      {agentState.prompt ? (
                        <div className="liquid-glass-card flex flex-col gap-2 rounded-2xl p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                                Perintah Aktif · {agentState.currentTargetLabel}
                              </div>
                              <p className="mt-0.5 text-[12px] font-medium leading-[1.45] text-[var(--fg-primary)]">
                                {agentState.prompt}
                              </p>
                            </div>
                            {!isRunning ? (
                              <button
                                type="button"
                                onClick={() => void handleClearLog()}
                                title="Bersihkan riwayat langkah"
                                className="liquid-glass-pill flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] hover:text-red-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>

                          {agentState.currentSubgoal ? (
                            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2 text-[10px]">
                              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-medium text-sky-700 dark:text-sky-300">
                                <Sparkles className="h-2.5 w-2.5" />
                                <span>{agentState.currentSubgoal}</span>
                              </span>
                              {(agentState.activeMemoryHintsCount ?? 0) > 0 ? (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-emerald-700 dark:text-emerald-300">
                                  Memori: {agentState.activeMemoryHintsCount}
                                </span>
                              ) : null}
                              {agentState.cognitiveMode ? (
                                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-indigo-700 dark:text-indigo-300">
                                  {agentState.cognitiveMode === 'system2_deep' ? 'System-2' : 'System-1'}
                                </span>
                              ) : null}
                              {agentState.ttcTelemetry ? (
                                <span className="rounded-full bg-purple-500/15 px-2 py-0.5 font-mono text-purple-700 dark:text-purple-300">
                                  🧠 {agentState.ttcTelemetry}
                                </span>
                              ) : null}
                              {(agentState.loopGuardWarnings ?? 0) > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/18 px-2 py-0.5 font-mono text-amber-700 dark:text-amber-300">
                                  <ShieldCheck className="h-2.5 w-2.5" />
                                  Guard: {agentState.loopGuardWarnings}x
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          {(agentState.multiAgentDag?.length ?? 0) > 0 ? (
                            <div className="flex flex-col gap-1 border-t border-[var(--border-hairline)] pt-2 text-[10.5px] text-[var(--fg-secondary)]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                                  Multi-Agent Planner DAG
                                </span>
                                {typeof agentState.verifierScore === 'number' ? (
                                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    Verifier {agentState.verifierScore}%
                                  </span>
                                ) : null}
                              </div>
                              {agentState.multiAgentDag!.map((node, idx) => (
                                <div
                                  key={node.id}
                                  className="flex items-center gap-1.5 truncate font-mono text-[10px]"
                                >
                                  <span>
                                    {node.status === 'verified'
                                      ? '✓'
                                      : node.status === 'active'
                                        ? '▶'
                                        : node.status === 'failed'
                                          ? '✗'
                                          : '○'}
                                  </span>
                                  <span className="truncate">
                                    {idx + 1}. {node.title}
                                  </span>
                                </div>
                              ))}
                              {agentState.criticVerdict ? (
                                <div className="mt-0.5 truncate text-[10px] italic text-[var(--fg-muted)]">
                                  Critic: {agentState.criticVerdict}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {agentState.finalMessage ? (
                        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 p-3 text-[12px] leading-[1.5] text-[var(--fg-primary)]">
                          <strong className="block text-[10.5px] font-semibold uppercase tracking-[0.04em] text-emerald-700 dark:text-emerald-300">
                            Ringkasan Agen
                          </strong>
                          <span className="mt-0.5 block">{agentState.finalMessage}</span>
                        </div>
                      ) : null}

                      {agentState.error ? (
                        <div className="rounded-2xl border border-red-500/35 bg-red-500/12 p-3 text-[12px] leading-[1.5] text-red-600 dark:text-red-300">
                          <strong className="block text-[10.5px] font-semibold uppercase tracking-[0.04em]">
                            Terjadi Kesalahan
                          </strong>
                          <span className="mt-0.5 block">{agentState.error}</span>
                        </div>
                      ) : null}
                    </div>

                    {/* Right Column: Live Execution Timeline */}
                    <div className="flex flex-col gap-2 md:col-span-7">
                      {agentState.steps.map((step) => (
                        <div key={step.id} className="liquid-glass-card rounded-2xl p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10.5px] font-semibold text-sky-600 dark:text-sky-300">
                              #{step.step} · {step.summary}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              {step.loopGuarded ? (
                                <span
                                  title="Loop Guard mencegah repeat klik dan mengalihkan strategi"
                                  className="rounded-full bg-amber-500/18 px-2 py-0.5 font-mono text-[9.5px] font-medium text-amber-700 dark:text-amber-300"
                                >
                                  Pivot
                                </span>
                              ) : null}
                              {step.stateChanged === true ? (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] text-emerald-700 dark:text-emerald-300">
                                  ✓ Δ{step.visualDiffPct ?? 0}%
                                </span>
                              ) : step.stateChanged === false ? (
                                <span className="rounded-full bg-amber-500/18 px-2 py-0.5 font-mono text-[9.5px] text-amber-700 dark:text-amber-300">
                                  ⚠ Tetap
                                </span>
                              ) : null}
                              <span>
                                {step.status === 'executed' || step.status === 'done' ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                ) : step.status === 'error' || step.status === 'rejected' ? (
                                  <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                                ) : (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
                                )}
                              </span>
                            </div>
                          </div>
                          {compact && step.status === 'executed' ? (
                            <details className="mt-1 text-[11.5px]">
                              <summary className="cursor-pointer">Detail langkah</summary>
                              <p className="mt-1 text-[var(--fg-secondary)]">{step.thought}</p>
                            </details>
                          ) : (
                            <>
                              <p className="mt-1 text-[11.5px] leading-[1.45] text-[var(--fg-secondary)]">
                                {step.thought}
                              </p>
                              {step.reflection ? (
                                <p className="mt-1 border-l-2 border-sky-400/50 pl-2 text-[10.5px] italic leading-[1.4] text-[var(--fg-muted)]">
                                  Refleksi: {step.reflection}
                                </p>
                              ) : null}
                            </>
                          )}
                          {step.resultNote ? (
                            <div className="mt-1 font-mono text-[10px] text-[var(--fg-muted)]">
                              → {step.resultNote}
                            </div>
                          ) : null}
                          {step.thumbnailDataUrl && !(compact && step.status === 'executed') ? (
                            <img
                              src={step.thumbnailDataUrl}
                              alt={`Tangkapan layar langkah ${step.step}`}
                              className="mt-2 max-h-[110px] w-full rounded-xl border border-[var(--border-hairline)] bg-black/80 object-contain"
                            />
                          ) : null}
                        </div>
                      ))}

                      {agentState.status === 'running' ? (
                        <div className="liquid-glass-card flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-[11.5px] text-[var(--fg-secondary)]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
                          <span>Mengamati layar, popup Windows &amp; menentukan aksi berikutnya...</span>
                        </div>
                      ) : null}
                      <div ref={timelineEndRef} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : subTab === 'evolution' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3.5 py-3 text-[11.5px]">
          {/* Evolution Dashboard */}
          <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>
                  Level {cogStats?.evolutionLevel ?? 1} · {cogStats?.evolutionTitle ?? 'Windows Specialist'}
                </span>
              </div>
              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                Hotkey: Alt+Shift+M
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="rounded-[7px] bg-[var(--bg-surface)] p-1.5">
                <div className="font-semibold text-[var(--fg-primary)]">
                  {cogStats?.totalKnowledgeShards ?? 24}
                </div>
                <div className="text-[var(--fg-muted)]">Shards</div>
              </div>
              <div className="rounded-[7px] bg-[var(--bg-surface)] p-1.5">
                <div className="font-semibold text-[var(--fg-primary)]">
                  {cogStats?.learnedSkillsCount ?? 0}
                </div>
                <div className="text-[var(--fg-muted)]">Skill Belajar</div>
              </div>
              <div className="rounded-[7px] bg-[var(--bg-surface)] p-1.5">
                <div className="font-semibold text-[var(--fg-primary)]">
                  {cogStats?.externalDiskLines ?? 0}
                </div>
                <div className="text-[var(--fg-muted)]">Baris Disk</div>
              </div>
            </div>
          </div>

          {/* Live Simulation Benchmark & Cross-PC Skill Transfer (v8) */}
          <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--fg-muted)]">
                Benchmark Simulasi &amp; Transfer Skill
              </span>
              {benchmarkReport ? (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {benchmarkReport.passedScenarios}/{benchmarkReport.totalScenarios} · {benchmarkReport.overallScore}/100
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={!isElectron || runningBenchmark}
                onClick={async () => {
                  setRunningBenchmark(true);
                  try {
                    const rep = await runLiveAgentBenchmark();
                    if (rep) {
                      setBenchmarkReport(rep);
                      pushToast(
                        `Benchmark selesai: ${rep.passedScenarios}/${rep.totalScenarios} PASS (Skor ${rep.overallScore}/100, ${rep.avgLatencyMs}ms)`
                      );
                    } else {
                      pushToast('Benchmark langsung hanya tersedia di aplikasi desktop Electron.');
                    }
                  } finally {
                    setRunningBenchmark(false);
                  }
                }}
                className="fm-transition rounded-[7px] bg-[var(--accent)] px-2.5 py-1.5 text-[10.5px] font-medium text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-50"
              >
                {runningBenchmark ? 'Menjalankan...' : '⚡ Jalankan Benchmark'}
              </button>
              <button
                type="button"
                disabled={!isElectron || transferBusy}
                onClick={async () => {
                  setTransferBusy(true);
                  try {
                    const res = await exportSkillMacroBundle();
                    if (res.ok) {
                      pushToast(
                        `Diekspor: ${res.skillsCount ?? 0} skill, ${res.factsCount ?? 0} fakta, ${res.playbooksCount ?? 0} playbook.`
                      );
                    } else if (!res.canceled) {
                      pushToast(res.error || 'Gagal mengekspor bundle skill.');
                    }
                  } finally {
                    setTransferBusy(false);
                  }
                }}
                className="fm-transition rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[10.5px] font-medium text-[var(--fg-primary)] hover:border-[var(--accent)] disabled:opacity-50"
              >
                ⬆ Ekspor Skill (.json)
              </button>
              <button
                type="button"
                disabled={!isElectron || transferBusy}
                onClick={async () => {
                  setTransferBusy(true);
                  try {
                    const res = await importSkillMacroBundle();
                    if (res.ok) {
                      pushToast(
                        `Diimpor: +${res.importedSkills ?? 0} skill baru, ${res.upgradedSkills ?? 0} upgrade, +${res.importedPlaybooks ?? 0} playbook.`
                      );
                      void hydrateEvolution();
                    } else if (!res.canceled) {
                      pushToast(res.error || 'Gagal mengimpor bundle skill.');
                    }
                  } finally {
                    setTransferBusy(false);
                  }
                }}
                className="fm-transition rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[10.5px] font-medium text-[var(--fg-primary)] hover:border-[var(--accent)] disabled:opacity-50"
              >
                ⬇ Impor Skill PC Lain
              </button>
            </div>
            {benchmarkReport ? (
              <div className="mt-1 flex flex-col gap-1.5">
                <div className="grid grid-cols-4 gap-1 text-center font-mono text-[9.5px]">
                  <div className="rounded bg-[var(--bg-surface)] p-1">
                    <div className="font-semibold text-[var(--fg-primary)]">{benchmarkReport.intelligenceScore}</div>
                    <div className="text-[var(--fg-muted)]">Cerdas</div>
                  </div>
                  <div className="rounded bg-[var(--bg-surface)] p-1">
                    <div className="font-semibold text-[var(--fg-primary)]">{benchmarkReport.responsivenessScore}</div>
                    <div className="text-[var(--fg-muted)]">Cepat</div>
                  </div>
                  <div className="rounded bg-[var(--bg-surface)] p-1">
                    <div className="font-semibold text-[var(--fg-primary)]">{benchmarkReport.selfHealingScore}</div>
                    <div className="text-[var(--fg-muted)]">Self-Heal</div>
                  </div>
                  <div className="rounded bg-[var(--bg-surface)] p-1">
                    <div className="font-semibold text-[var(--fg-primary)]">{benchmarkReport.safetyScore}</div>
                    <div className="text-[var(--fg-muted)]">Aman</div>
                  </div>
                </div>
                <div className="flex max-h-32 flex-col gap-1 overflow-y-auto">
                  {benchmarkReport.scenarios.map((sc) => (
                    <div
                      key={sc.id}
                      className="flex items-center justify-between gap-2 rounded bg-[var(--bg-surface)] px-2 py-1 text-[10px]"
                    >
                      <span className="truncate text-[var(--fg-primary)]">{sc.title}</span>
                      <span className="shrink-0 font-mono text-[9.5px] text-emerald-600 dark:text-emerald-400">
                        {sc.passed ? 'PASS' : 'FAIL'} · {sc.latencyMs}ms
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Knowledge Base Editor */}
          <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--fg-muted)]">
              Knowledge Base Playbooks ({knowledgeFiles.length} file .md terindeks)
            </span>
            <div className="flex max-h-28 flex-col gap-1 overflow-y-auto">
              {knowledgeFiles.map((kf) => (
                <div
                  key={`${kf.dir}-${kf.name}`}
                  className="flex items-center justify-between rounded-[6px] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[10px]"
                >
                  <span className="truncate text-[var(--fg-primary)]">{kf.name}</span>
                  <span className="shrink-0 text-[var(--fg-muted)]">
                    {kf.lines} baris · {kf.isBundled ? 'Bawaan' : 'Kustom'}
                  </span>
                </div>
              ))}
            </div>
            <input
              type="text"
              value={newPlaybookName}
              onChange={(e) => setNewPlaybookName(e.target.value)}
              placeholder="Nama playbook baru (mis. sop-studio-editing.md)"
              className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <textarea
              rows={3}
              value={newPlaybookContent}
              onChange={(e) => setNewPlaybookContent(e.target.value)}
              placeholder="## Judul SOP&#10;Tulis langkah ahli, shortcut, atau aturan khusus Anda..."
              className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await createKnowledgePlaybook(newPlaybookName, newPlaybookContent);
                if (res.ok) {
                  setNewPlaybookName('');
                  setNewPlaybookContent('');
                  pushToast('Playbook disimpan & langsung terindeks!');
                  void hydrateEvolution();
                } else {
                  pushToast(res.error || 'Gagal menyimpan playbook');
                }
              }}
              className="fm-transition rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-[11px] font-medium text-[var(--accent-fg)] hover:opacity-95"
            >
              Simpan Playbook ke Knowledge Base
            </button>
          </div>

          {/* Proactive Initiative Suggestions + Event-Driven Automations (v10) */}
          <div className="flex flex-col gap-2 rounded-[10px] border border-amber-500/25 bg-amber-500/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-amber-700 dark:text-amber-300">
                Inisiatif Proaktif AI ({initiatives.length})
              </span>
              <button
                type="button"
                onClick={async () => {
                  const fresh = await fetchProactiveInitiatives();
                  setInitiatives(fresh);
                  pushToast(`Pemindaian konteks selesai: ${fresh.length} inisiatif ditemukan.`);
                }}
                className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-200 hover:opacity-90"
              >
                Pindai Konteks
              </button>
            </div>
            {initiatives.length === 0 ? (
              <div className="text-[10.5px] text-[var(--fg-muted)]">
                Sistem bersih — klik &quot;Pindai Konteks&quot; untuk memeriksa RAM, Downloads, aplikasi aktif, dan langkah lanjutan.
              </div>
            ) : (
              initiatives.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-[var(--fg-primary)]">
                        {item.title}
                      </span>
                      <span className="shrink-0 rounded bg-amber-500/15 px-1 py-0.5 font-mono text-[9px] text-amber-700 dark:text-amber-300">
                        {item.badge}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--fg-muted)]">{item.reason}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setPrompt(item.prompt);
                      setTargetMode(item.targetMode);
                      setSubTab('run');
                      pushToast(`Inisiatif dimuat ke prompt: "${item.title}"`);
                    }}
                    className="shrink-0 rounded bg-[var(--accent)] px-2 py-1 text-[10px] font-medium text-[var(--accent-fg)]"
                  >
                    Jalankan
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Event-Driven Automation Rules (IF -> THEN) */}
          <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--fg-muted)]">
              Automasi Event-Driven IF → THEN ({automationRules.length} aturan)
            </span>
            <div className="flex max-h-36 flex-col gap-1.5 overflow-y-auto">
              {automationRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-[var(--fg-primary)]">
                      {rule.name}
                    </div>
                    <div className="truncate font-mono text-[9.5px] text-[var(--fg-muted)]">
                      IF {rule.triggerType} ({rule.triggerValue}) · Cooldown {rule.cooldownMinutes}m
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await setAutomationRuleEnabled(rule.id, !rule.enabled);
                        void hydrateEvolution();
                      }}
                      className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--fg-secondary)]"
                    >
                      {rule.enabled ? 'Aktif' : 'Jeda'}
                    </button>
                    {!rule.isBuiltin ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await removeAutomationRule(rule.id);
                          void hydrateEvolution();
                        }}
                        className="rounded p-0.5 text-[var(--fg-muted)] hover:text-red-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <input
              type="text"
              value={newAutoName}
              onChange={(e) => setNewAutoName(e.target.value)}
              placeholder="Nama aturan (mis. Siapkan Workspace Figma)"
              className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={newAutoTrigger}
                onChange={(e) =>
                  setNewAutoTrigger(
                    e.target.value as
                      | 'app_opened'
                      | 'downloads_clutter'
                      | 'high_memory_pressure'
                      | 'repeated_workflow_detected'
                      | 'error_pattern_detected'
                  )
                }
                className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[10.5px] text-[var(--fg-primary)]"
              >
                <option value="app_opened">IF Aplikasi Dibuka</option>
                <option value="downloads_clutter">IF Downloads Menumpuk</option>
                <option value="high_memory_pressure">IF RAM Tinggi (%)</option>
                <option value="error_pattern_detected">IF Error Terdeteksi</option>
                <option value="repeated_workflow_detected">IF Pola Berulang</option>
              </select>
              <input
                type="text"
                value={newAutoValue}
                onChange={(e) => setNewAutoValue(e.target.value)}
                placeholder="Nilai pemicu (mis. figma / 85)"
                className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[10.5px] text-[var(--fg-primary)]"
              />
            </div>
            <input
              type="text"
              value={newAutoPrompt}
              onChange={(e) => setNewAutoPrompt(e.target.value)}
              placeholder="THEN perintah agen (mis. Buka referensi aset & rapikan jendela)"
              className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (!newAutoName.trim() || !newAutoValue.trim() || !newAutoPrompt.trim()) return;
                const res = await createAutomationRule({
                  name: newAutoName,
                  triggerType: newAutoTrigger,
                  triggerValue: newAutoValue,
                  actionPrompt: newAutoPrompt,
                });
                if (res.ok) {
                  setNewAutoName('');
                  setNewAutoValue('');
                  setNewAutoPrompt('');
                  pushToast('Aturan automasi event-driven ditambahkan!');
                  void hydrateEvolution();
                }
              }}
              className="fm-transition rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-[11px] font-medium text-[var(--accent-fg)]"
            >
              + Tambah Aturan Automasi
            </button>
          </div>

          {/* Proactive Autonomous Scheduler */}
          <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--fg-muted)]">
              Penjadwal Otonom Proaktif ({scheduledTasks.length} jadwal)
            </span>
            {scheduledTasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-semibold text-[var(--fg-primary)]">
                    {task.name}
                  </div>
                  <div className="truncate font-mono text-[9.5px] text-[var(--fg-muted)]">
                    Tiap {task.intervalMinutes} mnt · Jalan {task.runCount}x
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await triggerScheduledTaskNow(task.id);
                      setSubTab('run');
                    }}
                    className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]"
                  >
                    Jalan
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await setScheduledTaskEnabled(task.id, !task.enabled);
                      void hydrateEvolution();
                    }}
                    className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--fg-secondary)]"
                  >
                    {task.enabled ? 'Aktif' : 'Jeda'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await removeScheduledTask(task.id);
                      void hydrateEvolution();
                    }}
                    className="rounded p-0.5 text-[var(--fg-muted)] hover:text-red-500"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
            <input
              type="text"
              value={newSchedName}
              onChange={(e) => setNewSchedName(e.target.value)}
              placeholder="Nama rutinitas (mis. Cek Kesehatan PC Harian)"
              className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <input
              type="text"
              value={newSchedPrompt}
              onChange={(e) => setNewSchedPrompt(e.target.value)}
              placeholder="Perintah otonom (mis. Cek RAM, CPU, dan ruang disk C:)"
              className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={5}
                max={10080}
                value={newSchedMinutes}
                onChange={(e) => setNewSchedMinutes(Number(e.target.value) || 60)}
                className="w-24 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-mono text-[var(--fg-primary)]"
              />
              <span className="text-[10.5px] text-[var(--fg-muted)]">menit</span>
              <button
                type="button"
                onClick={async () => {
                  if (!newSchedName.trim() || !newSchedPrompt.trim()) return;
                  const res = await createScheduledTask({
                    name: newSchedName,
                    prompt: newSchedPrompt,
                    intervalMinutes: newSchedMinutes,
                    targetMode: 'screen',
                  });
                  if (res.ok) {
                    setNewSchedName('');
                    setNewSchedPrompt('');
                    pushToast('Jadwal otonom ditambahkan!');
                    void hydrateEvolution();
                  }
                }}
                className="fm-transition ml-auto rounded-[7px] bg-[var(--accent)] px-3 py-1 text-[11px] font-medium text-[var(--accent-fg)]"
              >
                + Tambah Jadwal
              </button>
            </div>
          </div>
        </div>
      ) : subTab === 'memory' ? (
        /* 6-Tier Adaptive Memory Tab */
        <div className="fm-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isElectron ? (
              <div className="liquid-glass-pill grid w-64 grid-cols-2 gap-1 rounded-full p-1">
                <button
                  type="button"
                  onClick={() => setMemoryView('adaptive')}
                  className="liquid-glass-pill-active rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--fg-primary)]"
                >
                  6-Tier MEMORY.md
                </button>
                <button
                  type="button"
                  onClick={() => setMemoryView('profile')}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                >
                  Profil Lokal Muse
                </button>
              </div>
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                Memori Adaptif 6-Tier
              </span>
            )}
            <label className="liquid-glass-pill flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium text-[var(--fg-primary)]">
              <input
                type="checkbox"
                checked={shareProfileWithCloud}
                onChange={(e) => void handleToggleShareProfileWithCloud(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-500"
              />
              <span>Baca Profil Lokal (Soul/Memory) di Gemini/OpenAI</span>
            </label>
          </div>
          {/* Runtime Parameters extracted from MEMORY.md */}
          <section className="liquid-glass-card rounded-2xl p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Brain className="h-3.5 w-3.5 text-[var(--accent)]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-primary)]">
                  Algoritma Memori 6-Tier
                </h3>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-medium text-emerald-700 dark:text-emerald-300">
                v{memorySnapshot.parameters.schemaVersion} Aktif
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[10px] text-[var(--fg-secondary)]">
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                Loop Guard: ≤{memorySnapshot.parameters.maxIdenticalRepeats}x ulang
              </div>
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                HITL Eskalasi: {memorySnapshot.parameters.maxStrategyFailures}x gagal
              </div>
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                Delta Visual: ≥{memorySnapshot.parameters.visualChangeThresholdPct}%
              </div>
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                Skill Master Win: {memorySnapshot.builtinSkillsCount ?? 14} modul
              </div>
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                Fakta Tier 4: {memorySnapshot.facts?.length ?? 0} tersimpan
              </div>
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                Jangkar UIA: {memorySnapshot.anchors?.length ?? 0} kontrol
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                disabled={consolidatingMemory}
                onClick={() => void handleConsolidateMemory()}
                className="fm-transition inline-flex flex-1 items-center justify-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                {consolidatingMemory ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3 text-[var(--accent)]" />
                )}
                <span>Konsolidasi &amp; Promosi</span>
              </button>
              <button
                type="button"
                onClick={() => void handleClearLearnedMemory()}
                disabled={
                  memorySnapshot.skills.length === 0 && memorySnapshot.episodes.length === 0
                }
                className="fm-transition inline-flex items-center justify-center gap-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--fg-secondary)] hover:border-red-400 hover:text-red-500 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                <span>Bersihkan</span>
              </button>
            </div>
          </section>

          {/* Ajari Skill Windows Baru */}
          <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-primary)]">
              Ajari Skill Windows Baru
            </h3>
            <p className="mt-0.5 text-[10.5px] text-[var(--fg-muted)]">
              Atau ketik langsung di prompt: <code className="font-mono">Pelajari skill: ...</code> / <code className="font-mono">Ingat bahwa ...</code>
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={teachApp}
                  onChange={(e) => setTeachApp(e.target.value)}
                  placeholder="Aplikasi (mis. Excel)"
                  className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  value={teachIntent}
                  onChange={(e) => setTeachIntent(e.target.value)}
                  placeholder="Nama skill (mis. Export PDF)"
                  className="col-span-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={teachSteps}
                onChange={(e) => setTeachSteps(e.target.value)}
                placeholder="Prosedur (mis. Tekan Ctrl+P -> pilih Microsoft Print to PDF -> Enter)"
                className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                disabled={teachingSkill}
                onClick={() => void handleTeachSkill()}
                className="fm-transition inline-flex items-center justify-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                <span>Simpan Skill Baru</span>
              </button>
            </div>
          </section>

          {/* Tier 4: Learned Semantic Facts */}
          {(memorySnapshot.facts?.length ?? 0) > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                Tier 4 · Fakta &amp; Memori Lingkungan ({memorySnapshot.facts!.length})
              </h3>
              <div className="flex flex-col gap-1.5">
                {memorySnapshot.facts!.slice(0, 10).map((f) => (
                  <div
                    key={f.id}
                    className="flex items-start justify-between gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] text-[var(--accent)]">
                        {f.topic} · {f.appContext} ({f.source})
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--fg-primary)]">{f.fact}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMemoryItem('fact', f.id)}
                      aria-label="Hapus fakta"
                      className="text-[var(--fg-muted)] hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Tier 3: Learned Procedural Skills */}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                Tier 3 · Skill Terpelajari ({memorySnapshot.skills.length})
              </h3>
            </div>
            {memorySnapshot.skills.length === 0 ? (
              <p className="rounded-[8px] border border-dashed border-[var(--border-hairline)] px-3 py-2.5 text-[11px] text-[var(--fg-muted)]">
                Belum ada skill terpelajari. Setiap tugas yang berhasil atau trik baru akan otomatis
                disimpan di sini dan dipromosikan ke status <strong>verified</strong>.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {memorySnapshot.skills.slice(0, 12).map((sk) => {
                  const total = sk.successCount + sk.failCount;
                  const pct = total > 0 ? Math.round((sk.successCount / total) * 100) : 100;
                  const badgeCls =
                    sk.status === 'verified'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : sk.status === 'degraded'
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                      : 'bg-blue-500/15 text-blue-600 dark:text-blue-300';
                  return (
                    <div
                      key={sk.id}
                      className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase ${badgeCls}`}>
                            {sk.status}
                          </span>
                          <span className="truncate font-mono text-[10px] text-[var(--fg-muted)]">
                            {sk.appContext} · {pct}% ({sk.successCount}✓/{sk.failCount}✗)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMemoryItem('skill', sk.id)}
                          aria-label="Hapus skill"
                          className="text-[var(--fg-muted)] hover:text-red-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <p className="mt-1 text-[11.5px] font-medium text-[var(--fg-primary)]">
                        {sk.intent}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[var(--fg-secondary)]">
                        {sk.procedureSummary}
                      </p>
                      {sk.lesson ? (
                        <p className="mt-1 text-[10.5px] italic text-[var(--fg-muted)]">
                          Pelajaran: {sk.lesson}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tier 2: Episodic Recovery Memory */}
          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
              Tier 2 · Episode Pemulihan ({memorySnapshot.episodes.length})
            </h3>
            {memorySnapshot.episodes.length === 0 ? (
              <p className="rounded-[8px] border border-dashed border-[var(--border-hairline)] px-3 py-2.5 text-[11px] text-[var(--fg-muted)]">
                Saat agen berhasil keluar dari kebuntuan/error atau menerima koreksi dari Anda,
                solusinya otomatis dicatat agar tidak mengulangi kesalahan yang sama.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {memorySnapshot.episodes.slice(0, 10).map((ep) => (
                  <div
                    key={ep.id}
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[10px] text-[var(--accent)]">
                        {ep.appContext} · {ep.reinforcementCount}x terbukti
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMemoryItem('episode', ep.id)}
                        aria-label="Hapus episode"
                        className="text-[var(--fg-muted)] hover:text-red-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--fg-secondary)]">
                      <strong>Kendala:</strong> {ep.triggerEvent}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--fg-primary)]">
                      <strong>Solusi:</strong> {ep.verifiedResolution}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tier 4: Editable MEMORY.md Doctrine */}
          <section className="flex flex-col gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-primary)]">
                Tier 4 · Doktrin Inti MEMORY.md
              </h3>
              <button
                type="button"
                onClick={() => void handleResetMemoryMd()}
                title="Kembalikan ke MEMORY.md bawaan"
                className="fm-transition inline-flex items-center gap-1 text-[10.5px] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Default</span>
              </button>
            </div>
            <textarea
              aria-label="Editor MEMORY.md"
              value={memoryMdDraft}
              onChange={(e) => setMemoryMdDraft(e.target.value)}
              rows={9}
              className="w-full resize-y rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 font-mono text-[10.5px] leading-[1.45] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={savingMemory}
              onClick={() => void handleSaveMemoryMd()}
              className="fm-transition inline-flex items-center justify-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-50"
            >
              {savingMemory ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>Simpan MEMORY.md</span>
            </button>
          </section>
        </div>
      ) : (
        /* API Settings Tab */
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3.5">
          {/* Provider Selector */}
          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
              Penyedia AI (Otak Agen)
            </h3>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'gemini', label: 'Gemini API' },
                  { id: 'openai', label: 'ChatGPT / OpenAI' },
                  { id: 'openai-compatible', label: 'Ollama / Custom' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setProvider(item.id);
                    setTestFeedback(null);
                  }}
                  className={`fm-transition rounded-[8px] border px-2 py-2 text-center text-[11.5px] font-medium ${
                    provider === item.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--fg-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--fg-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          {/* Provider-specific fields */}
          {provider === 'gemini' ? (
            <section className="flex flex-col gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="gemini-api-key" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                    Google Gemini API Key
                  </label>
                  {config.hasGeminiKey ? (
                    <button
                      type="button"
                      onClick={() => void handleClearKey('gemini')}
                      className="text-[10.5px] text-red-500 hover:underline"
                    >
                      Hapus ({config.geminiKeyHint})
                    </button>
                  ) : null}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input
                    id="gemini-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder={
                      config.hasGeminiKey
                        ? `Tersimpan (${config.geminiKeyHint}) — isi untuk mengganti`
                        : 'AIza...'
                    }
                    className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label="Tampilkan atau sembunyikan API Key"
                    className="flex h-8 w-8 items-center justify-center rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="gemini-model" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                  Model Gemini
                </label>
                <select
                  id="gemini-model"
                  value={
                    GEMINI_MODEL_PRESETS.some((m) => m.value === geminiModel)
                      ? geminiModel
                      : '__custom__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      setGeminiModel(e.target.value);
                    }
                  }}
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {GEMINI_MODEL_PRESETS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                  <option value="__custom__">Model kustom (ketik di bawah)</option>
                </select>
                <input
                  type="text"
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  placeholder="gemini-3.5-flash-lite"
                  className="mt-1.5 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="rounded-[8px] border border-purple-500/25 bg-purple-500/5 p-2.5">
                <label htmlFor="reasoning-effort" className="text-[11.5px] font-semibold text-[var(--fg-primary)]">
                  Effort Penalaran (Test-Time Compute)
                </label>
                <select
                  id="reasoning-effort"
                  value={reasoningEffort}
                  onChange={(e) =>
                    setReasoningEffort(e.target.value as 'balanced' | 'high' | 'extra_high')
                  }
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="extra_high">Extra-High Effort (Best-of-3 + Verifier + Refinement — Optimal untuk Flash-Lite)</option>
                  <option value="high">High Effort (Best-of-2 + Verifier)</option>
                  <option value="balanced">Balanced (1 Panggilan Cepat)</option>
                </select>
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-[var(--fg-secondary)]">
                  <input
                    type="checkbox"
                    checked={lockConfiguredModel}
                    onChange={(e) => setLockConfiguredModel(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>Kunci model API terpilih (tetap di Flash-Lite tanpa eskalasi ke model lain)</span>
                </label>
              </div>
            </section>
          ) : provider === 'openai' ? (
            <section className="flex flex-col gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="openai-api-key" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                    OpenAI / ChatGPT API Key
                  </label>
                  {config.hasOpenaiKey ? (
                    <button
                      type="button"
                      onClick={() => void handleClearKey('openai')}
                      className="text-[10.5px] text-red-500 hover:underline"
                    >
                      Hapus ({config.openaiKeyHint})
                    </button>
                  ) : null}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input
                    id="openai-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={openaiApiKey}
                    onChange={(e) => setOpenaiApiKey(e.target.value)}
                    placeholder={
                      config.hasOpenaiKey
                        ? `Tersimpan (${config.openaiKeyHint}) — isi untuk mengganti`
                        : 'sk-...'
                    }
                    className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label="Tampilkan atau sembunyikan API Key"
                    className="flex h-8 w-8 items-center justify-center rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="openai-model" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                  Model ChatGPT / OpenAI (Vision)
                </label>
                <select
                  id="openai-model"
                  value={
                    OPENAI_MODEL_PRESETS.some((m) => m.value === openaiModel)
                      ? openaiModel
                      : '__custom__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      setOpenaiModel(e.target.value);
                    }
                  }}
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {OPENAI_MODEL_PRESETS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                  <option value="__custom__">Model kustom (ketik di bawah)</option>
                </select>
                <input
                  type="text"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="gpt-4o"
                  className="mt-1.5 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </section>
          ) : (
            <section className="flex flex-col gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div>
                <label htmlFor="custom-base-url" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                  Base URL (OpenAI-Compatible)
                </label>
                <input
                  id="custom-base-url"
                  type="url"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434/v1 atau https://openrouter.ai/api/v1"
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="custom-model" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                  Nama Model (mendukung Vision)
                </label>
                <input
                  id="custom-model"
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="qwen2.5vl:7b"
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="custom-api-key" className="text-[11.5px] font-medium text-[var(--fg-primary)]">
                    API Key (opsional untuk Ollama lokal)
                  </label>
                  {config.hasCustomKey ? (
                    <button
                      type="button"
                      onClick={() => void handleClearKey('openai-compatible')}
                      className="text-[10.5px] text-red-500 hover:underline"
                    >
                      Hapus ({config.customKeyHint})
                    </button>
                  ) : null}
                </div>
                <input
                  id="custom-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder={config.hasCustomKey ? `Tersimpan (${config.customKeyHint})` : 'Opsional'}
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </section>
          )}

          {/* Execution Controls */}
          <section className="flex flex-col gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
              Keamanan &amp; Eksekusi
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="agent-max-steps" className="text-[11px] text-[var(--fg-secondary)]">
                  Maks. Langkah
                </label>
                <input
                  id="agent-max-steps"
                  type="number"
                  min={1}
                  max={500}
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(Math.max(1, Number(e.target.value) || 15))}
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--fg-primary)]"
                />
              </div>
              <div>
                <label htmlFor="agent-step-delay" className="text-[11px] text-[var(--fg-secondary)]">
                  Jeda Langkah (ms)
                </label>
                <input
                  id="agent-step-delay"
                  type="number"
                  min={0}
                  max={4000}
                  step={10}
                  value={stepDelayMs}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setStepDelayMs(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                  }}
                  className="mt-1 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--fg-primary)]"
                />
              </div>
            </div>

            {/* Mode Turbo & Auto-Approve Card */}
            <div
              className={`flex flex-col gap-2 rounded-[8px] border p-2.5 ${
                turboMode
                  ? 'border-amber-500/50 bg-amber-500/10'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-2 text-[11.5px] font-semibold text-[var(--fg-primary)]">
                <input
                  type="checkbox"
                  checked={turboMode}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setTurboMode(checked);
                    if (checked) {
                      setAutoApprovePowerShell(true);
                      setAutoApproveConfirmations(true);
                      setFastMode(true);
                      setRequireApproval(false);
                    }
                  }}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-amber-500"
                />
                <span className="flex items-center gap-1">
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                  <span>Mode Turbo (Otonomi Cepat &amp; Auto-Approve)</span>
                </span>
              </label>
              <p className="pl-5 text-[10.5px] leading-[1.45] text-[var(--fg-secondary)]">
                Jeda antar-langkah super singkat, batch aksi dipercepat, serta otomatis menyetujui
                PowerShell non-destruktif dan konfirmasi rutin. Perintah destruktif fatal (format
                disk, shutdown, <code className="font-mono">rm -rf</code>,{' '}
                <code className="font-mono">git reset --hard</code>) dan CAPTCHA / login /
                pembayaran tetap diblokir/dijeda.
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={autoApprovePowerShell || turboMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAutoApprovePowerShell(checked);
                  if (!checked && turboMode) setTurboMode(false);
                }}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <span>
                Auto-approve perintah PowerShell (<code className="font-mono text-[10.5px]">run_command</code>)
                non-destruktif (rapikan file, <code className="font-mono text-[10.5px]">npm</code>,{' '}
                <code className="font-mono text-[10.5px]">ffmpeg</code>, arsip ZIP, dll.)
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={autoApproveConfirmations || turboMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAutoApproveConfirmations(checked);
                  if (!checked && turboMode) setTurboMode(false);
                }}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <span>
                Auto-approve konfirmasi rutin lainnya (pindah file, build, clipboard, tutup jendela
                — tetap jeda untuk CAPTCHA, login/2FA, pembayaran, atau hapus permanen)
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={fastMode}
                onChange={(e) => setFastMode(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <span>Mode cepat (jeda aksi ringkas &amp; tempel teks panjang via clipboard)</span>
            </label>

            <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={shareProfileWithCloud}
                onChange={(e) => setShareProfileWithCloud(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-sky-500"
              />
              <span>
                Izinkan Gemini / ChatGPT membaca Profil Lokal Muse (Soul &amp; Memory) selain doktrin{' '}
                <code className="font-mono text-[10.5px]">MEMORY.md</code>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRequireApproval(checked);
                  if (checked) setTurboMode(false);
                }}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <span>Minta konfirmasi manual sebelum setiap aksi klik/ketik dijalankan</span>
            </label>

            {floating ? (
              <p className="liquid-glass-card rounded-2xl px-3 py-2 text-[11px] leading-[1.45] text-[var(--fg-secondary)]">
                Mode Liquid Glass Dynamic Island aktif: melayang horizontal di bawah webcam, auto-hide
                menjadi ikon saat idle, otomatis redup ke{' '}
                <strong className="font-semibold text-[var(--fg-primary)]">opacity 15%</strong> saat
                agen bekerja di latar belakang, dan kursor Windows bergerak cepat &amp; terlihat.
              </p>
            ) : (
              <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
                <input
                  type="checkbox"
                  checked={keepHostVisible}
                  onChange={(e) => setKeepHostVisible(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <span>Kembalikan jendela frameMuse ke depan setelah setiap klik</span>
              </label>
            )}
          </section>

          {testFeedback ? (
            <div
              className={`rounded-2xl border p-2.5 text-[11.5px] leading-[1.45] ${
                testFeedback.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-400'
              }`}
            >
              {testFeedback.text}
            </div>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => void handleSaveConfig()}
              className="liquid-glass-btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12px] font-semibold disabled:opacity-50"
            >
              {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Simpan Pengaturan</span>
            </button>
            <button
              type="button"
              disabled={testingConn}
              onClick={() => void handleTestConnection()}
              className="liquid-glass-pill inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12px] font-medium text-[var(--fg-primary)] disabled:opacity-50"
            >
              {testingConn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Uji Koneksi</span>
            </button>
          </div>

          <p className="text-[10.5px] leading-[1.5] text-[var(--fg-muted)]">
            API key disimpan terenkripsi lokal di perangkat Anda menggunakan Electron{' '}
            <code className="font-mono">safeStorage</code> dan tidak pernah dikirim ke halaman web tab.
          </p>
        </div>
      )}
        </div>
      ) : null}
    </aside>
  );
}
