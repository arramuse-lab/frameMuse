import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Minus,
  Monitor,
  Play,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  MuseMemory,
  MuseLearning,
  LearningChange,
  CursorAgentConfigPublic,
  CursorAgentProvider,
  CursorAgentTargetMode,
  DesktopWindowInfo,
} from '../../electron/types';
import { useBrowserStore } from '../store/useBrowserStore';
import {
  abortCursorAgentRun,
  DEFAULT_WEB_AGENT_CONFIG,
  fetchCursorAgentConfig,
  fetchCursorAgentState,
  fetchOpenDesktopWindows,
  isElectronRuntime,
  launchCursorAgentRun,
  resetCursorAgentHistory,
  runWindowControl,
  sendCursorAgentApproval,
  testCursorAgentProvider,
  updateCursorAgentConfig,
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
  /** Rendered inside the always-on-top floating window instead of docked in the browser. */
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

  const [subTab, setSubTab] = useState<'run' | 'config' | 'memory'>('run');
  const [config, setConfig] = useState<CursorAgentConfigPublic>(DEFAULT_WEB_AGENT_CONFIG);
  const [learning, setLearning] = useState<MuseLearning>();
  const [profile, setProfile] = useState<MuseMemory>();
  const [field, setField] = useState<'soul' | 'memory'>('memory');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savedProfile = useRef<MuseMemory | undefined>(undefined);

  async function openMemory() {
    setSubTab('memory');
    if (profile) return;
    try {
      savedProfile.current = await window.frameMuse!.readMuseMemory();
      setProfile(savedProfile.current);
    } catch {
      setNotice('Gagal membaca profil lokal.');
    }
  }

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
  const [maxSteps, setMaxSteps] = useState(15);
  const [stepDelayMs, setStepDelayMs] = useState(750);
  const [requireApproval, setRequireApproval] = useState(false);
  const [keepHostVisible, setKeepHostVisible] = useState(false);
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

  const localLessons = learning?.active && !activeTab?.isIncognito ? learning.lessons : [];
  const compact = localLessons.some(l => l.key === 'length' && l.text.includes('ringkas'));
  const favorites = localLessons.filter(l => (l.uses ?? 0) >= 2)
    .sort((a, b) => b.uses! - a.uses!).slice(0, 2).map(l => 'Buka ' + l.text + '.');

  const hydrateConfig = async () => {
    const cfg = await fetchCursorAgentConfig();
    setConfig(cfg);
    setProvider(cfg.provider);
    setGeminiModel(cfg.geminiModel);
    setOpenaiModel(cfg.openaiModel);
    setCustomBaseUrl(cfg.customBaseUrl);
    setCustomModel(cfg.customModel);
    setMaxSteps(cfg.maxSteps);
    setStepDelayMs(cfg.stepDelayMs);
    setRequireApproval(cfg.requireApproval);
    setKeepHostVisible(cfg.keepHostVisible);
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
    void fetchCursorAgentState()
      .then((st) => setCursorAgentState(st))
      .catch(() => undefined);
    void refreshWindows();
  }, []);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [agentState.steps.length, agentState.status]);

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
      keepHostVisible,
    });
    setSavingConfig(false);
    if (res.ok && res.config) {
      setConfig(res.config);
      setGeminiApiKey('');
      setOpenaiApiKey('');
      setCustomApiKey('');
      pushToast('Pengaturan API Agen Kursor berhasil disimpan.', 'success');
    } else {
      pushToast(res.error ?? 'Gagal menyimpan pengaturan agen.', 'error');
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
    setRequireApproval(next);
    const res = await updateCursorAgentConfig({ requireApproval: next });
    if (res.ok && res.config) {
      setConfig(res.config);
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
      setSubTab('memory');
      try {
        if (profile && profile !== savedProfile.current) {
          setNotice("Simpan perubahan profil sebelum menambahkan catatan.");
          return;
        }
        const current = profile ?? await window.frameMuse!.readMuseMemory();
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
      if (!activeProviderReady && res.error?.includes('API Key')) setSubTab('config');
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

  const handleClearLog = async () => {
    await resetCursorAgentHistory();
  };

  const statusMeta = useMemo(() => {
    switch (agentState.status) {
      case 'running':
        return { label: `Berjalan (${agentState.stepCount}/${agentState.maxSteps})`, cls: 'bg-[var(--accent-soft)] text-[var(--accent)]' };
      case 'waiting-approval':
        return { label: 'Menunggu Izin', cls: 'bg-[var(--warning-bg)] text-[var(--warning)]' };
      case 'waiting-user':
        return { label: 'Menunggu Jawaban', cls: 'bg-[var(--warning-bg)] text-[var(--warning)]' };
      case 'completed':
        return { label: 'Selesai', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' };
      case 'stopped':
        return { label: 'Dihentikan', cls: 'bg-[var(--bg-subtle)] text-[var(--fg-secondary)]' };
      case 'error':
        return { label: 'Gagal', cls: 'bg-red-500/15 text-red-600 dark:text-red-400' };
      default:
        return { label: 'Siap', cls: 'bg-[var(--bg-subtle)] text-[var(--fg-secondary)]' };
    }
  }, [agentState.status, agentState.stepCount, agentState.maxSteps]);

  return (
    <aside
      aria-label="Panel Agen Kursor AI"
      className={
        floating
          ? 'flex h-full w-full flex-col overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)]'
          : 'fm-enter z-30 flex h-full w-full max-w-[420px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-md)]'
      }
    >
      {/* Header (drag handle when floating) */}
      <div
        className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3"
        style={floating ? ({ WebkitAppRegion: 'drag' } as CSSProperties) : undefined}
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--fg-primary)]">
                Agen Kursor AI
              </h2>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="truncate text-[11px] text-[var(--fg-muted)]">
              {floating
                ? 'Melayang · 15% saat jalan · kursor terlihat'
                : 'Kontrol kursor & aplikasi Windows via Gemini / ChatGPT'}
            </p>
          </div>
        </div>

        <div
          className="flex shrink-0 items-center gap-1"
          style={floating ? ({ WebkitAppRegion: 'no-drag' } as CSSProperties) : undefined}
        >
          {floating ? (
            <button
              type="button"
              onClick={() => void runWindowControl('minimize')}
              aria-label="Perkecil jendela Agen Kursor AI"
              title="Perkecil"
              className="fm-transition flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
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
            className="fm-transition flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-red-500/10 hover:text-red-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5">
        <button
          type="button"
          onClick={() => setSubTab('run')}
          className={`fm-transition flex flex-1 items-center justify-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium ${
            subTab === 'run'
              ? 'bg-[var(--bg-elevated)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
              : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
          }`}
        >
          <span>Perintah Agen</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('config')}
          className={`fm-transition flex flex-1 items-center justify-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium ${
            subTab === 'config'
              ? 'bg-[var(--bg-elevated)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
              : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
          }`}
        >
          <span>Pengaturan API</span>
          {!activeProviderReady ? (
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          ) : null}
        </button>
        {isElectron && (
          <button type="button" disabled={isRunning} onClick={() => void openMemory()}
            className={`rounded-[7px] px-2 py-1.5 text-xs font-medium ${subTab === 'memory' ? 'bg-[var(--bg-elevated)] shadow-sm' : 'text-[var(--fg-secondary)]'}`}>
            Memori
          </button>
        )}
      </div>

      {subTab === 'memory' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4 text-xs">
          {learning && (
            <section className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={learning.active}
                  onChange={e => void refreshLearning({ active: e.target.checked })} />
                Belajar otomatis di perangkat ini
              </label>
              <p className="leading-relaxed text-[var(--fg-secondary)]">
                Muse mengenali preferensi dari pesan, jawaban klarifikasi, dan aplikasi yang digunakan agen.
                Maksimal 40 catatan. Jeda untuk menghentikan pencatatan dan pemakaian hasil belajar.
              </p>
              <details>
                <summary className="cursor-pointer font-medium">Hasil belajar ({learning.lessons.length})</summary>
                {learning.lessons.length === 0 && <p className="mt-2">Coba tulis “Saya suka desain minimalis” atau “Jawab lebih ringkas”.</p>}
                {[...learning.lessons].reverse().map(item => (
                  <div key={item.key} className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2">
                    <span className="break-words"><strong>{item.field === 'soul' ? 'Soul' : 'Memory'}</strong> · {item.text}
                      {item.uses ? ' · ' + item.uses + ' tugas' : ''}</span>
                    <button className="shrink-0 underline" onClick={() => void refreshLearning({ forget: item.key })}>Lupakan</button>
                  </div>
                ))}
                {learning.lessons.length > 0 && <button className="mt-3 text-red-500" onClick={() => {
                  if (window.confirm('Hapus seluruh hasil belajar otomatis? Dokumen manual tetap tersimpan.')) void refreshLearning({ clear: true });
                }}>Hapus semua hasil belajar</button>}
              </details>
            </section>
          )}
          {notice && <p role="status">{notice}</p>}
          {profile && <>
            <div className="flex items-center justify-between">
              <select aria-label="Dokumen Muse" className="rounded bg-[var(--bg-canvas)] p-2"
                value={field} onChange={e => setField(e.target.value as typeof field)}>
                <option value="memory">Memory · fakta</option>
                <option value="soul">Soul · gaya & kebiasaan</option>
              </select>
              <label className="cursor-pointer underline">Impor .md / .txt
                <input type="file" hidden accept=".md,.txt" disabled={saving} onChange={async e => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 2_000_000) return setNotice('Berkas terlalu besar.');
                  try {
                    const text = (await file.text()).replace(/^> \*\*About this file\.\*\*[^\n]*\n\s*/, '');
                    setProfile({ ...profile, [field]: text });
                    setNotice('Impor mengganti isi dokumen ini. Tekan Simpan untuk menerapkan.');
                  } catch { setNotice('Gagal membaca berkas.'); }
                }} />
              </label>
            </div>
            <textarea aria-label="Isi dokumen" spellCheck={false} disabled={saving} value={profile[field]}
              onChange={e => { setProfile({ ...profile, [field]: e.target.value }); setNotice('Perubahan belum disimpan.'); }}
              className="min-h-32 flex-1 resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 leading-relaxed" />
            <p>Dokumen manual terpisah dari hasil belajar. Hapus baris lalu simpan untuk melupakan.</p>
            <label><input type="checkbox" checked={profile.enabled} disabled={saving}
              onChange={e => { setProfile({ ...profile, enabled: e.target.checked }); setNotice('Perubahan belum disimpan.'); }} /> Gunakan juga cuplikan dokumen manual untuk model lokal.</label>
            <p>Profil tanpa enkripsi. Hanya model di 127.0.0.1 atau [::1] menerima konteks lokal. Penyedia daring tetap menerima perintah tugas dan tangkapan layar.</p>
            <button disabled={saving} className="rounded-lg bg-[var(--accent)] p-2 text-[var(--accent-fg)]"
              onClick={() => void persist(profile)}>Simpan profil</button>
          </>}
        </div>
      ) : subTab === 'run' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Active Provider & Target Controls */}
          <div className="flex flex-col gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-3.5 py-3">
            {!isElectron ? (
              <div className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--warning-bg)] px-3 py-2 text-[11.5px] leading-[1.5] text-[var(--warning)]">
                Kontrol kursor Windows &amp; pembukaan aplikasi <code className="font-mono">.exe</code> berjalan pada versi desktop Electron Windows (<code className="font-mono">.exe</code>).
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    activeProviderReady ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="truncate font-mono text-[11px] text-[var(--fg-secondary)]">
                  {activeProviderLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('config')}
                className="fm-transition inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--fg-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--fg-primary)]"
              >
                <Settings2 className="h-3 w-3" />
                <span>{activeProviderReady ? 'Ganti API' : 'Isi API Key'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="agent-target-mode"
                  className="shrink-0 text-[11px] font-medium text-[var(--fg-secondary)]"
                >
                  Target:
                </label>
                <select
                  id="agent-target-mode"
                  value={targetMode}
                  disabled={isRunning}
                  onChange={(e) => setTargetMode(e.target.value as CursorAgentTargetMode)}
                  className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
                >
                  <option value="auto">
                    {floating
                      ? 'Otomatis (Layar Penuh / Jendela / Buka App)'
                      : 'Otomatis (App / Tab Aktif / Buka App)'}
                  </option>
                  <option value="screen">Layar Penuh Windows (Desktop &amp; Taskbar)</option>
                  <option value="window">Pilih Jendela Aplikasi Windows...</option>
                  {!floating ? <option value="active-tab">Tab Web Aktif di frameMuse</option> : null}
                </select>
              </div>

              {targetMode === 'window' ? (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Pilih jendela aplikasi target"
                    value={targetHwnd}
                    disabled={isRunning}
                    onChange={(e) => setTargetHwnd(e.target.value)}
                    className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="">
                      Pilih jendela terbuka ({openWindows.length})...
                    </option>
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
                    className="fm-transition flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingWindows ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-0.5">
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--fg-secondary)]">
                  <input
                    type="checkbox"
                    checked={config.requireApproval}
                    disabled={isRunning}
                    onChange={() => void handleToggleQuickApproval()}
                    className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                  />
                  <span>Konfirmasi tiap klik/aksi</span>
                </label>
                <span className="shrink-0 font-mono text-[10px] text-[var(--fg-muted)]">
                  Stop: Ctrl+Shift+Esc
                </span>
              </div>
            </div>
          </div>

          {/* Pending Approval / User Question Banner */}
          {(agentState.status === 'waiting-approval' || agentState.status === 'waiting-user') ? (
            <div className="border-b border-[var(--border-hairline)] bg-[var(--warning-bg)] p-3">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-semibold text-[var(--fg-primary)]">
                    {agentState.status === 'waiting-user'
                      ? 'Agen meminta klarifikasi / konfirmasi'
                      : 'Konfirmasi Aksi Agen'}
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-[1.45] text-[var(--fg-secondary)]">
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
                      className="mt-2 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  ) : null}

                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleApproval(true)}
                      className="fm-transition inline-flex items-center gap-1 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--accent-fg)] hover:opacity-95"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Izinkan &amp; Lanjut</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApproval(false)}
                      className="fm-transition inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--fg-secondary)] hover:text-red-500"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Tolak &amp; Stop</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Execution Timeline */}
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3.5 py-3">
            {agentState.steps.length === 0 && agentState.status === 'idle' ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--fg-primary)]">
                    <Monitor className="h-4 w-4 text-[var(--accent)]" />
                    <span>Siap Mengoperasikan Aplikasi Windows</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-[1.55] text-[var(--fg-secondary)]">
                    Agen melihat tangkapan layar dan elemen tombol Windows secara langsung, lalu
                    menggerakkan kursor, klik, drag, ketik teks, hingga membuka aplikasi{' '}
                    <code className="font-mono text-[11px]">.exe</code> lain sesuai prompt Anda.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--fg-muted)]">
                    Contoh Perintah Cepat
                  </span>
                  {[...favorites, ...QUICK_PROMPTS].slice(0, 3).map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setPrompt(sample)}
                      className="fm-transition rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-[11.5px] leading-[1.45] text-[var(--fg-secondary)] hover:border-[var(--accent)] hover:text-[var(--fg-primary)]"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {agentState.prompt ? (
                  <div className="flex items-start justify-between gap-2 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                        Perintah Aktif · {agentState.currentTargetLabel}
                      </div>
                      <p className="mt-0.5 text-[12px] leading-[1.45] text-[var(--fg-primary)]">
                        {agentState.prompt}
                      </p>
                    </div>
                    {!isRunning ? (
                      <button
                        type="button"
                        onClick={() => void handleClearLog()}
                        title="Bersihkan riwayat langkah"
                        className="fm-transition flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {agentState.steps.map((step) => (
                  <div
                    key={step.id}
                    className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--accent)]">
                        Langkah #{step.step} · {step.summary}
                      </span>
                      <span className="text-[10px] text-[var(--fg-muted)]">
                        {step.status === 'executed' || step.status === 'done' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        ) : step.status === 'error' || step.status === 'rejected' ? (
                          <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                        ) : (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                        )}
                      </span>
                    </div>
                    {compact && step.status === 'executed' ? (
                      <details className="mt-1 text-[11.5px]">
                        <summary className="cursor-pointer">Detail langkah</summary>
                        {step.thought}
                      </details>
                    ) : <p className="mt-1 text-[11.5px] leading-[1.45] text-[var(--fg-secondary)]">
                      {step.thought}
                    </p>}
                    {step.resultNote ? (
                      <div className="mt-1 font-mono text-[10.5px] text-[var(--fg-muted)]">
                        → {step.resultNote}
                      </div>
                    ) : null}
                    {step.thumbnailDataUrl && !(compact && step.status === 'executed') ? (
                      <img
                        src={step.thumbnailDataUrl}
                        alt={`Tangkapan layar langkah ${step.step}`}
                        className="mt-2 max-h-[120px] w-full rounded-[6px] border border-[var(--border-hairline)] object-contain bg-black/80"
                      />
                    ) : null}
                  </div>
                ))}

                {agentState.status === 'running' ? (
                  <div className="flex items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[11.5px] text-[var(--fg-secondary)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                    <span>Mengamati layar &amp; menentukan aksi kursor berikutnya...</span>
                  </div>
                ) : null}

                {agentState.finalMessage ? (
                  <div className="rounded-[9px] border border-emerald-500/30 bg-emerald-500/10 p-3 text-[12px] leading-[1.5] text-[var(--fg-primary)]">
                    <strong className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-emerald-600 dark:text-emerald-400">
                      Ringkasan Agen
                    </strong>
                    <span className="mt-0.5 block">{agentState.finalMessage}</span>
                  </div>
                ) : null}

                {agentState.error ? (
                  <div className="rounded-[9px] border border-red-500/35 bg-red-500/10 p-3 text-[12px] leading-[1.5] text-red-600 dark:text-red-400">
                    <strong className="block text-[11px] font-semibold uppercase tracking-[0.04em]">
                      Terjadi Kesalahan
                    </strong>
                    <span className="mt-0.5 block">{agentState.error}</span>
                  </div>
                ) : null}

                <div ref={timelineEndRef} />
              </>
            )}
          </div>

          {/* Prompt Composer Footer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleStart();
            }}
            className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
          >
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={isRunning}
              rows={3}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void handleStart();
                }
              }}
              placeholder="Tulis perintah... Misal: Buka Word lalu tulis surat permohonan izin, atau Buka CapCut lalu klik Proyek Baru."
              className="w-full resize-none rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] leading-[1.5] text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-[var(--fg-muted)]">
                Ctrl+Enter untuk mulai
              </span>
              {isRunning ? (
                <button
                  type="button"
                  onClick={() => void handleStop()}
                  className="fm-transition inline-flex items-center gap-1.5 rounded-[7px] bg-red-600 px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-red-700"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop Darurat</span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="fm-transition inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent-fg)] hover:opacity-95"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Jalankan Agen</span>
                </button>
              )}
            </div>
          </form>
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
                  placeholder="gemini-helium"
                  className="mt-1.5 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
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

            <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <span>Minta konfirmasi manual sebelum setiap aksi klik/ketik dijalankan</span>
            </label>

            {floating ? (
              <p className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-[11px] leading-[1.45] text-[var(--fg-secondary)]">
                Mode melayang aktif: jendela selalu di atas, otomatis redup ke{' '}
                <strong className="font-semibold text-[var(--fg-primary)]">opacity 15%</strong>{' '}
                saat agen berjalan di latar belakang, kembali jelas saat mouse diarahkan ke panel,
                dan kursor Windows bergerak halus &amp; terlihat.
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
              className={`rounded-[8px] border p-2.5 text-[11.5px] leading-[1.45] ${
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
              className="fm-transition flex flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 py-2 text-[12px] font-medium text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-50"
            >
              {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Simpan Pengaturan</span>
            </button>
            <button
              type="button"
              disabled={testingConn}
              onClick={() => void handleTestConnection()}
              className="fm-transition inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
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
    </aside>
  );
}
