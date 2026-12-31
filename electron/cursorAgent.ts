import { analyzeMessage, learnedContext, localModel, MuseLearner } from './museLearning';
import { memoryContext, readMemory } from './museMemory';
import {
  app,
  BrowserWindow,
  globalShortcut,
  nativeImage,
  safeStorage,
  shell,
  webContents,
  WebContents,
} from 'electron';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { DesktopController } from './desktopController';
import { DesktopFrameServer } from './desktopFrameServer';
import type {
  CursorAgentAction,
  CursorAgentActionType,
  CursorAgentConfigPublic,
  CursorAgentConfigUpdate,
  CursorAgentProvider,
  CursorAgentRunRequest,
  CursorAgentRunStatus,
  CursorAgentStateSnapshot,
  CursorAgentStepLog,
  DesktopUiElementInfo,
  DesktopWindowInfo,
} from './types';

interface PersistedAgentConfig {
  provider: CursorAgentProvider;
  geminiModel: string;
  openaiModel: string;
  customBaseUrl: string;
  customModel: string;
  geminiApiKeyEnc?: string;
  openaiApiKeyEnc?: string;
  customApiKeyEnc?: string;
  geminiApiKeyPlain?: string;
  openaiApiKeyPlain?: string;
  customApiKeyPlain?: string;
  maxSteps: number;
  stepDelayMs: number;
  requireApproval: boolean;
  keepHostVisible: boolean;
}

interface ResolvedSecrets {
  geminiApiKey: string;
  openaiApiKey: string;
  customApiKey: string;
}

interface CursorAgentHost {
  getMainWindow: () => BrowserWindow | null;
  emitToMain: <T>(channel: string, payload: T) => void;
  controller: DesktopController;
  frameServer: DesktopFrameServer;
  /** Called right before a full-screen capture (e.g. hide floating overlays). */
  beforeScreenCapture?: () => Promise<void> | void;
  afterScreenCapture?: () => void;
  /** Called around every executed action that may send synthetic mouse/keyboard input. */
  beforeAction?: () => void;
  afterAction?: () => void;
}

interface ActiveTarget {
  kind: 'window' | 'screen' | 'webcontents';
  processName?: string;
  hwnd?: string;
  webContentsId?: number;
  label: string;
}

interface ObservationSnapshot {
  jpegBase64: string;
  thumbnailDataUrl: string;
  targetLabel: string;
  targetKind: ActiveTarget['kind'];
  uiElements: DesktopUiElementInfo[];
  openWindows: DesktopWindowInfo[];
}

const DEFAULT_CONFIG: PersistedAgentConfig = {
  provider: 'gemini',
  geminiModel: 'gemini-helium',
  openaiModel: 'gpt-4o',
  customBaseUrl: 'http://127.0.0.1:11434/v1',
  customModel: 'qwen2.5vl:7b',
  maxSteps: 15,
  stepDelayMs: 750,
  requireApproval: false,
  keepHostVisible: false,
};

const VALID_ACTIONS = new Set<CursorAgentActionType>([
  'click',
  'double_click',
  'right_click',
  'move',
  'drag',
  'scroll',
  'type_text',
  'press_key',
  'launch_app',
  'switch_window',
  'open_url',
  'wait',
  'ask_user',
  'done',
]);

const ACTION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    thought: {
      type: 'string',
      description: 'Penjelasan singkat langkah berikutnya dalam Bahasa Indonesia.',
    },
    action: {
      type: 'string',
      enum: [
        'click',
        'double_click',
        'right_click',
        'move',
        'drag',
        'scroll',
        'type_text',
        'press_key',
        'launch_app',
        'switch_window',
        'open_url',
        'wait',
        'ask_user',
        'done',
      ],
    },
    x: { type: 'number', description: 'Koordinat X ternormalisasi 0..1000 (0=kiri, 1000=kanan).' },
    y: { type: 'number', description: 'Koordinat Y ternormalisasi 0..1000 (0=atas, 1000=bawah).' },
    to_x: { type: 'number', description: 'Koordinat X tujuan 0..1000 untuk aksi drag.' },
    to_y: { type: 'number', description: 'Koordinat Y tujuan 0..1000 untuk aksi drag.' },
    button: { type: 'string', enum: ['left', 'right', 'middle'] },
    direction: { type: 'string', enum: ['up', 'down'] },
    amount: { type: 'number', description: 'Jumlah klik scroll (1..8).' },
    text: { type: 'string', description: 'Teks untuk diketik pada aksi type_text.' },
    key: { type: 'string', description: 'Nama tombol keyboard mis. Enter, Tab, Escape, Backspace, a, s, c, v, F5.' },
    ctrl: { type: 'boolean' },
    alt: { type: 'boolean' },
    shift: { type: 'boolean' },
    meta: { type: 'boolean' },
    app_target: {
      type: 'string',
      description: 'Nama aplikasi Windows (mis. notepad, word, excel, calc, capcut, vmix) atau path .exe untuk launch_app/switch_window.',
    },
    app_args: { type: 'string', description: 'Argumen opsional saat menjalankan aplikasi.' },
    url: { type: 'string', description: 'URL lengkap https://... untuk aksi open_url.' },
    wait_ms: { type: 'number', description: 'Durasi tunggu dalam milidetik (300..5000).' },
    message: { type: 'string', description: 'Ringkasan hasil akhir (done) atau pertanyaan untuk pengguna (ask_user).' },
  },
  required: ['thought', 'action'],
};

const SYSTEM_INSTRUCTION = `Kamu adalah Agen Kursor Desktop AI bawaan di dalam aplikasi frameMuse pada Windows.
Tugasmu adalah menyelesaikan perintah pengguna dengan melihat tangkapan layar saat ini (dan daftar elemen UI Windows jika tersedia) lalu memilih SATU aksi paling tepat setiap langkahnya.

ATURAN KOORDINAT:
- Semua koordinat x, y, to_x, to_y memakai skala 0 sampai 1000 terhadap gambar screenshot yang dikirim:
  - x = 0 adalah tepi paling kiri gambar, x = 1000 adalah tepi paling kanan gambar.
  - y = 0 adalah tepi paling atas gambar, y = 1000 adalah tepi paling bawah gambar.
- Jika daftar "Elemen UI Terdeteksi" menyertakan koordinat (x, y) untuk tombol/kolom yang ingin diklik, utamakan memakai koordinat dari daftar tersebut karena sangat presisi.

ATURAN AKSI:
1. Untuk membuka aplikasi Windows lain (Notepad, Word, Excel, Kalkulator, Paint, CapCut, vMix, OBS, Chrome, atau path .exe), gunakan aksi "launch_app" dengan app_target (contoh: "notepad", "word", "calc", "capcut", atau path lengkap .exe).
2. Jika aplikasi yang diminta sudah ada di daftar "Jendela Terbuka", gunakan "switch_window" dengan app_target berupa potongan judul/nama prosesnya.
3. Sebelum mengetik ("type_text"), pastikan kolom teks/editor sudah fokus (klik dulu jika belum fokus).
4. Untuk menyimpan, salin, tempel, atau perintah cepat, gunakan "press_key" (mis. key: "s", ctrl: true untuk Ctrl+S; key: "Enter" untuk Enter).
5. Jangan mengulang aksi yang sama persis berulang kali jika layar tidak berubah — coba pendekatan lain (mis. klik elemen berbeda, pakai pintasan keyboard, atau tanya pengguna via "ask_user").
6. Jika perintah pengguna sudah tuntas dan terlihat hasilnya di layar, segera kembalikan aksi "done" dengan ringkasan jelas di field "message".
7. Untuk aksi berisiko tinggi (hapus file permanen, bayar/checkout, kirim pesan penting ke orang lain), gunakan "ask_user" untuk konfirmasi dulu.

OUTPUT WAJIB:
Kembalikan HANYA SATU objek JSON valid tanpa teks tambahan di luar JSON sesuai skema:
{"thought":"...","action":"...","x":500,"y":500,...}`;

function maskApiKey(key: string): string | undefined {
  const trimmed = key.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.length <= 8) {
    return '••••';
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function clamp1000(value: unknown, fallback = 500): number {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(0, Math.min(1000, Math.round(num)));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Extracts and validates a CursorAgentAction JSON object from raw model text output.
 */
export function parseAgentActionJson(rawText: string): CursorAgentAction {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Model mengembalikan respons kosong.');
  }

  let candidate = trimmed;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced && fenced[1]) {
    candidate = fenced[1].trim();
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Respons model bukan objek JSON aksi yang valid.');
  }

  const rawAction = String(parsed.action ?? '').trim().toLowerCase() as CursorAgentActionType;
  if (!VALID_ACTIONS.has(rawAction)) {
    throw new Error(`Aksi agen tidak dikenali: "${String(parsed.action ?? '')}"`);
  }

  const action: CursorAgentAction = {
    thought: typeof parsed.thought === 'string' && parsed.thought.trim() ? parsed.thought.trim() : 'Melanjutkan langkah berikutnya.',
    action: rawAction,
  };

  if (parsed.x !== undefined) action.x = clamp1000(parsed.x);
  if (parsed.y !== undefined) action.y = clamp1000(parsed.y);
  if (parsed.to_x !== undefined) action.to_x = clamp1000(parsed.to_x);
  if (parsed.to_y !== undefined) action.to_y = clamp1000(parsed.to_y);
  if (parsed.button === 'left' || parsed.button === 'right' || parsed.button === 'middle') {
    action.button = parsed.button;
  }
  if (parsed.direction === 'up' || parsed.direction === 'down') {
    action.direction = parsed.direction;
  }
  if (parsed.amount !== undefined) {
    const amt = Number.parseInt(String(parsed.amount), 10);
    if (Number.isFinite(amt)) {
      action.amount = Math.max(1, Math.min(8, amt));
    }
  }
  if (typeof parsed.text === 'string') action.text = parsed.text;
  if (typeof parsed.key === 'string') action.key = parsed.key;
  if (typeof parsed.ctrl === 'boolean') action.ctrl = parsed.ctrl;
  if (typeof parsed.alt === 'boolean') action.alt = parsed.alt;
  if (typeof parsed.shift === 'boolean') action.shift = parsed.shift;
  if (typeof parsed.meta === 'boolean') action.meta = parsed.meta;
  if (typeof parsed.app_target === 'string') action.app_target = parsed.app_target.trim();
  if (typeof parsed.app_args === 'string') action.app_args = parsed.app_args.trim();
  if (typeof parsed.url === 'string') action.url = parsed.url.trim();
  if (parsed.wait_ms !== undefined) {
    const w = Number.parseInt(String(parsed.wait_ms), 10);
    if (Number.isFinite(w)) {
      action.wait_ms = Math.max(200, Math.min(5000, w));
    }
  }
  if (typeof parsed.message === 'string') action.message = parsed.message.trim();

  return action;
}

export function formatActionSummary(action: CursorAgentAction): string {
  switch (action.action) {
    case 'click':
      return `Klik (${action.x ?? 500}, ${action.y ?? 500})`;
    case 'double_click':
      return `Klik ganda (${action.x ?? 500}, ${action.y ?? 500})`;
    case 'right_click':
      return `Klik kanan (${action.x ?? 500}, ${action.y ?? 500})`;
    case 'move':
      return `Arahkan kursor (${action.x ?? 500}, ${action.y ?? 500})`;
    case 'drag':
      return `Geser kursor (${action.x ?? 500}, ${action.y ?? 500}) → (${action.to_x ?? 500}, ${action.to_y ?? 500})`;
    case 'scroll':
      return `Gulir ${action.direction === 'up' ? 'ke atas' : 'ke bawah'} (${action.amount ?? 3}x)`;
    case 'type_text': {
      const preview = (action.text ?? '').slice(0, 48);
      return `Ketik "${preview}${(action.text ?? '').length > 48 ? '…' : ''}"`;
    }
    case 'press_key': {
      const mods = [
        action.ctrl ? 'Ctrl' : '',
        action.alt ? 'Alt' : '',
        action.shift ? 'Shift' : '',
        action.meta ? 'Win' : '',
      ].filter(Boolean);
      return `Tekan ${[...mods, action.key || 'Enter'].join('+')}`;
    }
    case 'launch_app':
      return `Buka aplikasi: ${action.app_target || '(kosong)'}`;
    case 'switch_window':
      return `Beralih ke jendela: ${action.app_target || '(kosong)'}`;
    case 'open_url':
      return `Buka URL: ${action.url || ''}`;
    case 'wait':
      return `Tunggu ${action.wait_ms ?? 1000} ms`;
    case 'ask_user':
      return `Menunggu jawaban pengguna`;
    case 'done':
      return `Selesai`;
  }
}

export class CursorAgentManager {
  private readonly host: CursorAgentHost;
  private config: PersistedAgentConfig = { ...DEFAULT_CONFIG };
  private secrets: ResolvedSecrets = {
    geminiApiKey: '',
    openaiApiKey: '',
    customApiKey: '',
  };
  private initialized = false;

  readonly learner = new MuseLearner(() => app.getPath('userData'));
  private activeRunId: string | null = null;
  private abortController: AbortController | null = null;
  private pendingDecisionResolver:
    | ((decision: { approved: boolean; userReply?: string }) => void)
    | null = null;
  private emergencyShortcutActive = false;

  private state: CursorAgentStateSnapshot = {
    runId: null,
    status: 'idle',
    prompt: '',
    provider: DEFAULT_CONFIG.provider,
    model: DEFAULT_CONFIG.geminiModel,
    targetMode: 'auto',
    currentTargetLabel: 'Otomatis',
    stepCount: 0,
    maxSteps: DEFAULT_CONFIG.maxSteps,
    steps: [],
  };

  constructor(host: CursorAgentHost) {
    this.host = host;
  }

  private getConfigPath(): string {
    return path.join(app.getPath('userData'), 'cursor-agent-config.json');
  }

  private encryptSecret(value: string): { enc?: string; plain?: string } {
    const trimmed = value.trim();
    if (!trimmed) {
      return {};
    }
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return { enc: safeStorage.encryptString(trimmed).toString('base64') };
      }
    } catch {
      // Fall back to local userData storage when OS keyring is unavailable.
    }
    return { plain: trimmed };
  }

  private decryptSecret(enc?: string, plain?: string): string {
    if (enc) {
      try {
        if (safeStorage.isEncryptionAvailable()) {
          return safeStorage.decryptString(Buffer.from(enc, 'base64'));
        }
      } catch {
        // Ignore corrupt/unreadable encrypted blob.
      }
    }
    return plain?.trim() ?? '';
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    const cfgPath = this.getConfigPath();
    if (!existsSync(cfgPath)) {
      return;
    }
    try {
      const raw = await fs.readFile(cfgPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedAgentConfig>;
      this.config = {
        ...DEFAULT_CONFIG,
        ...parsed,
        provider:
          parsed.provider === 'gemini' ||
          parsed.provider === 'openai' ||
          parsed.provider === 'openai-compatible'
            ? parsed.provider
            : DEFAULT_CONFIG.provider,
        maxSteps: Math.max(1, Math.min(40, Number(parsed.maxSteps) || DEFAULT_CONFIG.maxSteps)),
        stepDelayMs: Math.max(200, Math.min(4000, Number(parsed.stepDelayMs) || DEFAULT_CONFIG.stepDelayMs)),
        requireApproval: Boolean(parsed.requireApproval),
        keepHostVisible: Boolean(parsed.keepHostVisible),
      };
      this.secrets = {
        geminiApiKey: this.decryptSecret(parsed.geminiApiKeyEnc, parsed.geminiApiKeyPlain),
        openaiApiKey: this.decryptSecret(parsed.openaiApiKeyEnc, parsed.openaiApiKeyPlain),
        customApiKey: this.decryptSecret(parsed.customApiKeyEnc, parsed.customApiKeyPlain),
      };
      this.state.provider = this.config.provider;
      this.state.model = this.getActiveModel(this.config);
      this.state.maxSteps = this.config.maxSteps;
    } catch (error) {
      console.error('[frameMuse:agent] Failed to load config:', error);
    }
  }

  private async persistConfig(): Promise<void> {
    const cfgPath = this.getConfigPath();
    await fs.mkdir(path.dirname(cfgPath), { recursive: true });
    await fs.writeFile(cfgPath, JSON.stringify(this.config, null, 2), 'utf8');
  }

  private getActiveModel(cfg: PersistedAgentConfig): string {
    if (cfg.provider === 'gemini') return cfg.geminiModel.trim() || 'gemini-helium';
    if (cfg.provider === 'openai') return cfg.openaiModel.trim() || 'gpt-4o';
    return cfg.customModel.trim() || 'qwen2.5vl:7b';
  }

  getPublicConfig(): CursorAgentConfigPublic {
    return {
      provider: this.config.provider,
      geminiModel: this.config.geminiModel,
      openaiModel: this.config.openaiModel,
      customBaseUrl: this.config.customBaseUrl,
      customModel: this.config.customModel,
      hasGeminiKey: Boolean(this.secrets.geminiApiKey),
      geminiKeyHint: maskApiKey(this.secrets.geminiApiKey),
      hasOpenaiKey: Boolean(this.secrets.openaiApiKey),
      openaiKeyHint: maskApiKey(this.secrets.openaiApiKey),
      hasCustomKey: Boolean(this.secrets.customApiKey),
      customKeyHint: maskApiKey(this.secrets.customApiKey),
      maxSteps: this.config.maxSteps,
      stepDelayMs: this.config.stepDelayMs,
      requireApproval: this.config.requireApproval,
      keepHostVisible: this.config.keepHostVisible,
    };
  }

  async saveConfig(
    patch: CursorAgentConfigUpdate
  ): Promise<{ ok: boolean; config?: CursorAgentConfigPublic; error?: string }> {
    await this.init();
    if (this.activeRunId && (patch.provider || patch.customBaseUrl || patch.customModel)) {
      return { ok: false, error: 'Tunggu tugas selesai sebelum mengganti penyedia AI.' };
    }
    try {
      if (
        patch.provider === 'gemini' ||
        patch.provider === 'openai' ||
        patch.provider === 'openai-compatible'
      ) {
        this.config.provider = patch.provider;
      }
      if (typeof patch.geminiModel === 'string' && patch.geminiModel.trim()) {
        this.config.geminiModel = patch.geminiModel.trim();
      }
      if (typeof patch.openaiModel === 'string' && patch.openaiModel.trim()) {
        this.config.openaiModel = patch.openaiModel.trim();
      }
      if (typeof patch.customBaseUrl === 'string' && patch.customBaseUrl.trim()) {
        this.config.customBaseUrl = patch.customBaseUrl.trim().replace(/\/+$/, '');
      }
      if (typeof patch.customModel === 'string' && patch.customModel.trim()) {
        this.config.customModel = patch.customModel.trim();
      }
      if (patch.clearGeminiApiKey) {
        this.secrets.geminiApiKey = '';
        delete this.config.geminiApiKeyEnc;
        delete this.config.geminiApiKeyPlain;
      } else if (typeof patch.geminiApiKey === 'string' && patch.geminiApiKey.trim()) {
        this.secrets.geminiApiKey = patch.geminiApiKey.trim();
        const stored = this.encryptSecret(this.secrets.geminiApiKey);
        this.config.geminiApiKeyEnc = stored.enc;
        this.config.geminiApiKeyPlain = stored.plain;
      }

      if (patch.clearOpenaiApiKey) {
        this.secrets.openaiApiKey = '';
        delete this.config.openaiApiKeyEnc;
        delete this.config.openaiApiKeyPlain;
      } else if (typeof patch.openaiApiKey === 'string' && patch.openaiApiKey.trim()) {
        this.secrets.openaiApiKey = patch.openaiApiKey.trim();
        const stored = this.encryptSecret(this.secrets.openaiApiKey);
        this.config.openaiApiKeyEnc = stored.enc;
        this.config.openaiApiKeyPlain = stored.plain;
      }

      if (patch.clearCustomApiKey) {
        this.secrets.customApiKey = '';
        delete this.config.customApiKeyEnc;
        delete this.config.customApiKeyPlain;
      } else if (typeof patch.customApiKey === 'string' && patch.customApiKey.trim()) {
        this.secrets.customApiKey = patch.customApiKey.trim();
        const stored = this.encryptSecret(this.secrets.customApiKey);
        this.config.customApiKeyEnc = stored.enc;
        this.config.customApiKeyPlain = stored.plain;
      }

      if (typeof patch.maxSteps === 'number' && Number.isFinite(patch.maxSteps)) {
        this.config.maxSteps = Math.max(1, Math.min(500, Math.round(patch.maxSteps)));
      }
      if (typeof patch.stepDelayMs === 'number' && Number.isFinite(patch.stepDelayMs)) {
        this.config.stepDelayMs = Math.max(0, Math.min(4000, Math.round(patch.stepDelayMs)));
      }
      if (typeof patch.requireApproval === 'boolean') {
        this.config.requireApproval = patch.requireApproval;
      }
      if (typeof patch.keepHostVisible === 'boolean') {
        this.config.keepHostVisible = patch.keepHostVisible;
      }

      await this.persistConfig();
      if (this.state.status === 'idle') {
        this.state.provider = this.config.provider;
        this.state.model = this.getActiveModel(this.config);
        this.state.maxSteps = this.config.maxSteps;
        this.emitState();
      }
      return { ok: true, config: this.getPublicConfig() };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan agen.',
      };
    }
  }

  getStateSnapshot(): CursorAgentStateSnapshot {
    return {
      ...this.state,
      steps: [...this.state.steps],
    };
  }

  private emitState(): void {
    this.host.emitToMain<CursorAgentStateSnapshot>('fm:agent-state', this.getStateSnapshot());
  }

  private setStatus(status: CursorAgentRunStatus): void {
    this.state.status = status;
    this.emitState();
  }

  private registerEmergencyShortcut(): void {
    if (this.emergencyShortcutActive) {
      return;
    }
    try {
      const ok = globalShortcut.register('CommandOrControl+Shift+Escape', () => {
        this.stopRun('Dihentikan oleh pengguna (pintasan darurat Ctrl+Shift+Esc).');
      });
      this.emergencyShortcutActive = ok;
    } catch {
      this.emergencyShortcutActive = false;
    }
  }

  private unregisterEmergencyShortcut(): void {
    if (!this.emergencyShortcutActive) {
      return;
    }
    try {
      globalShortcut.unregister('CommandOrControl+Shift+Escape');
    } catch {
      // Ignore shortcut teardown errors.
    }
    this.emergencyShortcutActive = false;
  }

  clearHistory(): { ok: boolean } {
    if (this.activeRunId) {
      this.stopRun('Dihentikan saat membersihkan riwayat.');
    }
    this.state = {
      runId: null,
      status: 'idle',
      prompt: '',
      provider: this.config.provider,
      model: this.getActiveModel(this.config),
      targetMode: this.state.targetMode,
      currentTargetLabel: 'Otomatis',
      stepCount: 0,
      maxSteps: this.config.maxSteps,
      steps: [],
    };
    this.emitState();
    return { ok: true };
  }

  stopRun(reason = 'Dihentikan oleh pengguna.'): { ok: boolean } {
    if (!this.activeRunId) {
      return { ok: true };
    }
    this.activeRunId = null;
    this.abortController?.abort();
    this.abortController = null;
    if (this.pendingDecisionResolver) {
      const resolve = this.pendingDecisionResolver;
      this.pendingDecisionResolver = null;
      resolve({ approved: false });
    }
    this.unregisterEmergencyShortcut();
    this.state.pendingAction = undefined;
    this.state.pendingSummary = undefined;
    this.state.pendingQuestion = undefined;
    this.state.finalMessage = reason;
    this.state.status = 'stopped';
    this.emitState();
    return { ok: true };
  }

  respondApproval(payload: { approved: boolean; userReply?: string }): { ok: boolean } {
    if (!this.pendingDecisionResolver) {
      return { ok: false };
    }
    const resolve = this.pendingDecisionResolver;
    this.pendingDecisionResolver = null;
    this.state.pendingAction = undefined;
    this.state.pendingSummary = undefined;
    this.state.pendingQuestion = undefined;
    resolve({ approved: Boolean(payload.approved), userReply: payload.userReply });
    return { ok: true };
  }

  private waitForUserDecision(signal: AbortSignal): Promise<{ approved: boolean; userReply?: string }> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve({ approved: false });
        return;
      }
      const onAbort = () => {
        this.pendingDecisionResolver = null;
        resolve({ approved: false });
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.pendingDecisionResolver = (decision) => {
        signal.removeEventListener('abort', onAbort);
        resolve(decision);
      };
    });
  }

  async testConnection(
    override?: CursorAgentConfigUpdate
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    await this.init();
    const provider = override?.provider ?? this.config.provider;
    const model =
      provider === 'gemini'
        ? override?.geminiModel?.trim() || this.config.geminiModel
        : provider === 'openai'
        ? override?.openaiModel?.trim() || this.config.openaiModel
        : override?.customModel?.trim() || this.config.customModel;
    const apiKey =
      provider === 'gemini'
        ? override?.geminiApiKey?.trim() || this.secrets.geminiApiKey
        : provider === 'openai'
        ? override?.openaiApiKey?.trim() || this.secrets.openaiApiKey
        : override?.customApiKey?.trim() || this.secrets.customApiKey;
    const baseUrl = (override?.customBaseUrl?.trim() || this.config.customBaseUrl).replace(/\/+$/, '');

    if (provider !== 'openai-compatible' && !apiKey) {
      return {
        ok: false,
        error:
          provider === 'gemini'
            ? 'Masukkan Gemini API Key terlebih dahulu.'
            : 'Masukkan OpenAI API Key terlebih dahulu.',
      };
    }

    try {
      if (provider === 'gemini') {
        const ai = new GoogleGenAI({ apiKey });
        const interaction = await ai.interactions.create({
          model,
          input: 'Balas tepat satu kata: SIAP',
          store: false,
        });
        const text = (interaction.output_text ?? '').trim();
        return {
          ok: true,
          message: `Terhubung ke Gemini (${model})${text ? ` — balasan: "${text.slice(0, 40)}"` : ''}.`,
        };
      }

      const endpoint =
        provider === 'openai'
          ? 'https://api.openai.com/v1/chat/completions'
          : `${baseUrl}/chat/completions`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Balas tepat satu kata: SIAP' }],
          max_tokens: 16,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        return {
          ok: false,
          error: `HTTP ${res.status}: ${errBody.slice(0, 220) || res.statusText}`,
        };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = (data.choices?.[0]?.message?.content ?? '').trim();
      return {
        ok: true,
        message: `Terhubung ke ${provider === 'openai' ? 'OpenAI' : baseUrl} (${model})${
          text ? ` — balasan: "${text.slice(0, 40)}"` : ''
        }.`,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal menghubungi penyedia AI.',
      };
    }
  }

  private async requestNextActionFromModel(params: {
    prompt: string;
    step: number;
    maxSteps: number;
    observation: ObservationSnapshot;
    context: string;
    historyText: string;
    extraUserNote?: string;
    signal: AbortSignal;
  }): Promise<CursorAgentAction> {
    const provider = this.config.provider;
    const model = this.getActiveModel(this.config);

    const uiSummary =
      params.observation.uiElements.length > 0
        ? params.observation.uiElements
            .slice(0, 75)
            .map((el) => {
              const cx = Math.round((el.normX + el.normW / 2) * 1000);
              const cy = Math.round((el.normY + el.normH / 2) * 1000);
              return `- [${el.controlType}] "${el.name}" di (x:${cx}, y:${cy})${el.isEnabled ? '' : ' [nonaktif]'}`;
            })
            .join('\n')
        : '(Tidak ada elemen UIA terdeteksi — gunakan analisis visual screenshot dengan koordinat 0..1000.)';

    const winSummary =
      params.observation.openWindows.length > 0
        ? params.observation.openWindows
            .slice(0, 20)
            .map((w) => `- [${w.processName || 'app'}] "${w.title}"${w.isMinimized ? ' (minimized)' : ''}`)
            .join('\n')
        : '(Tidak ada jendela desktop lain terdeteksi.)';

    const userPrompt = [
      localModel(provider, this.config.customBaseUrl) ? params.context : '',
      `PERINTAH PENGGUNA: ${params.prompt}`,
      `LANGKAH: ${params.step} dari ${params.maxSteps}`,
      `TARGET AKTIF SAAT INI: ${params.observation.targetLabel} (mode: ${params.observation.targetKind})`,
      '',
      'JENDELA WINDOWS YANG SEDANG TERBUKA:',
      winSummary,
      '',
      'ELEMEN UI TERDETEKSI PADA TARGET (koordinat pusat 0..1000):',
      uiSummary,
      '',
      'RIWAYAT AKSI SEBELUMNYA:',
      params.historyText || '(Belum ada aksi sebelumnya.)',
      params.extraUserNote ? `\nCATATAN TAMBAHAN PENGGUNA: ${params.extraUserNote}` : '',
      '',
      'Lihat screenshot terlampir dan kembalikan HANYA JSON aksi berikutnya.',
    ].join('\n');

    if (provider === 'gemini') {
      const apiKey = this.secrets.geminiApiKey;
      if (!apiKey) {
        throw new Error('Gemini API Key belum diatur di tab Pengaturan API.');
      }
      const ai = new GoogleGenAI({ apiKey });
      const interaction = await ai.interactions.create({
        model,
        system_instruction: SYSTEM_INSTRUCTION,
        input: [
          { type: 'text', text: userPrompt },
          {
            type: 'image',
            data: params.observation.jpegBase64,
            mime_type: 'image/jpeg',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ACTION_JSON_SCHEMA,
        },
        generation_config: {
          temperature: 0.2,
        },
        store: false,
      });
      if (params.signal.aborted) {
        throw new Error('Dibatalkan.');
      }
      return parseAgentActionJson(interaction.output_text ?? '');
    }

    // OpenAI / ChatGPT or OpenAI-compatible (OpenRouter / Ollama / LM Studio)
    const apiKey = provider === 'openai' ? this.secrets.openaiApiKey : this.secrets.customApiKey;
    if (provider === 'openai' && !apiKey) {
      throw new Error('OpenAI API Key belum diatur di tab Pengaturan API.');
    }

    const endpoint =
      provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : `${this.config.customBaseUrl.replace(/\/+$/, '')}/chat/completions`;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const buildBody = (withJsonFormat: boolean) =>
      JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 512,
        ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: SYSTEM_INSTRUCTION },
          {
            role: 'user',
            content: [
              { type: 'text', text: userPrompt },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/jpeg;base64,${params.observation.jpegBase64}`,
                  detail: 'high',
                },
              },
            ],
          },
        ],
      });

    let res = await fetch(endpoint, {
      method: 'POST',
      headers,
      redirect: 'error',
      body: buildBody(true),
      signal: params.signal,
    });

    // Some local OpenAI-compatible servers reject response_format; retry once without it.
    if (res.status === 400 && provider === 'openai-compatible') {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        redirect: 'error',
        body: buildBody(false),
        signal: params.signal,
      });
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`API ${provider} error (${res.status}): ${errText.slice(0, 260) || res.statusText}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    const rawText = Array.isArray(content)
      ? content.map((c) => c.text ?? '').join('\n')
      : String(content ?? '');
    return parseAgentActionJson(rawText);
  }

  private compressPngBase64ToJpeg(pngBase64: string): { jpegBase64: string; thumbnailDataUrl: string } {
    const img = nativeImage.createFromBuffer(Buffer.from(pngBase64, 'base64'));
    if (img.isEmpty()) {
      return {
        jpegBase64: pngBase64,
        thumbnailDataUrl: `data:image/png;base64,${pngBase64}`,
      };
    }
    const size = img.getSize();
    const resized =
      size.width > 1280
        ? img.resize({ width: 1280, quality: 'good' })
        : img;
    const jpegBuf = resized.toJPEG(78);
    const thumb = img.resize({ width: 320, quality: 'good' }).toJPEG(62);
    return {
      jpegBase64: jpegBuf.toString('base64'),
      thumbnailDataUrl: `data:image/jpeg;base64,${thumb.toString('base64')}`,
    };
  }

  private async resolveInitialTarget(request: CursorAgentRunRequest): Promise<ActiveTarget> {
    if (request.targetMode === 'screen') {
      return { kind: 'screen', label: 'Layar Penuh Windows' };
    }

    if (request.targetMode === 'window' && request.targetHwnd) {
      const windows = await this.host.controller.listWindows({ includeThumbnails: false });
      const win = windows.find((w) => w.hwnd === request.targetHwnd);
      if (win) {
        return { kind: 'window', hwnd: win.hwnd, label: `${win.processName || 'App'} — ${win.title}` };
      }
    }

    if (request.targetMode === 'active-tab' && typeof request.activeTabWebContentsId === 'number') {
      const wc = webContents.fromId(request.activeTabWebContentsId);
      if (wc && !wc.isDestroyed()) {
        return {
          kind: 'webcontents',
          webContentsId: wc.id,
          label: `Tab Web: ${request.activeTabTitle || wc.getTitle() || request.activeTabUrl || 'Tab'}`,
        };
      }
    }

    // Auto mode: prefer active Desktop App session window -> active web tab -> full screen
    if (request.desktopSessionId) {
      const sess = this.host.frameServer.getSessionInfo(request.desktopSessionId);
      if (sess?.hwnd && sess.status === 'attached') {
        return {
          kind: 'window',
          hwnd: sess.hwnd,
          label: `${sess.processName || sess.name} — ${sess.windowTitle || sess.name}`,
        };
      }
    }

    if (
      typeof request.activeTabWebContentsId === 'number' &&
      request.activeTabUrl &&
      !request.activeTabUrl.startsWith('framemuse://')
    ) {
      const wc = webContents.fromId(request.activeTabWebContentsId);
      if (wc && !wc.isDestroyed()) {
        return {
          kind: 'webcontents',
          webContentsId: wc.id,
          label: `Tab Web: ${request.activeTabTitle || wc.getTitle() || request.activeTabUrl}`,
        };
      }
    }

    return { kind: 'screen', label: 'Layar Penuh Windows' };
  }

  private async observeTarget(target: ActiveTarget): Promise<ObservationSnapshot> {
    const openWindows = await this.host.controller
      .listWindows({ includeThumbnails: false })
      .catch(() => []);

    if (target.kind === 'window' && target.hwnd) {
      const liveWin = openWindows.find((w) => w.hwnd === target.hwnd);
      if (liveWin) {
        if (liveWin.isMinimized) {
          await this.host.controller.controlWindow(target.hwnd, 'restore-silent', liveWin.title);
          await sleep(120);
        }
        const [pngBase64, uiElements] = await Promise.all([
          this.host.controller.captureWindowPngBase64(target.hwnd, 1280),
          this.host.controller.inspectUiElements(target.hwnd, 90),
        ]);
        if (pngBase64) {
          const { jpegBase64, thumbnailDataUrl } = this.compressPngBase64ToJpeg(pngBase64);
          return {
            jpegBase64,
            thumbnailDataUrl,
            targetLabel: `${liveWin.processName || 'App'} — ${liveWin.title}`,
            targetKind: 'window',
            uiElements,
            openWindows,
          };
        }
      }
    }

    if (target.kind === 'webcontents' && typeof target.webContentsId === 'number') {
      const wc = webContents.fromId(target.webContentsId);
      if (wc && !wc.isDestroyed()) {
        const image = await wc.capturePage();
        if (!image.isEmpty()) {
          const size = image.getSize();
          const resized = size.width > 1280 ? image.resize({ width: 1280, quality: 'good' }) : image;
          const jpegBase64 = resized.toJPEG(78).toString('base64');
          const thumb = image.resize({ width: 320, quality: 'good' }).toJPEG(62).toString('base64');
          return {
            jpegBase64,
            thumbnailDataUrl: `data:image/jpeg;base64,${thumb}`,
            targetLabel: `Tab Web: ${wc.getTitle() || wc.getURL()}`,
            targetKind: 'webcontents',
            uiElements: [],
            openWindows,
          };
        }
      }
    }

    // Fallback or explicit full screen capture
    let screenPng: string | null = null;
    await this.host.beforeScreenCapture?.();
    try {
      screenPng = await this.host.controller.captureScreenPngBase64(1280);
    } finally {
      this.host.afterScreenCapture?.();
    }
    if (!screenPng) {
      throw new Error('Tidak dapat mengambil tangkapan layar target. Pastikan jendela tidak diminimize atau izin tangkapan layar aktif.');
    }
    const { jpegBase64, thumbnailDataUrl } = this.compressPngBase64ToJpeg(screenPng);
    return {
      jpegBase64,
      thumbnailDataUrl,
      targetLabel: 'Layar Penuh Windows',
      targetKind: 'screen',
      uiElements: [],
      openWindows,
    };
  }

  private async dispatchWebContentsAction(
    wc: WebContents,
    action: CursorAgentAction
  ): Promise<string> {
    const bounds = await wc
      .executeJavaScript('({ w: window.innerWidth, h: window.innerHeight })')
      .catch(() => ({ w: 1280, h: 720 })) as { w: number; h: number };
    const w = Math.max(1, bounds?.w || 1280);
    const h = Math.max(1, bounds?.h || 720);
    const px = Math.round(((action.x ?? 500) / 1000) * w);
    const py = Math.round(((action.y ?? 500) / 1000) * h);

    if (action.action === 'click' || action.action === 'double_click' || action.action === 'right_click') {
      const button = action.action === 'right_click' ? 'right' : action.button ?? 'left';
      const clickCount = action.action === 'double_click' ? 2 : 1;
      wc.focus();
      wc.sendInputEvent({ type: 'mouseMove', x: px, y: py });
      wc.sendInputEvent({ type: 'mouseDown', x: px, y: py, button, clickCount });
      wc.sendInputEvent({ type: 'mouseUp', x: px, y: py, button, clickCount });
      return `Klik web di (${px}, ${py})`;
    }

    if (action.action === 'move') {
      wc.sendInputEvent({ type: 'mouseMove', x: px, y: py });
      return `Kursor digerakkan ke (${px}, ${py})`;
    }

    if (action.action === 'drag') {
      const tx = Math.round(((action.to_x ?? action.x ?? 500) / 1000) * w);
      const ty = Math.round(((action.to_y ?? action.y ?? 500) / 1000) * h);
      wc.focus();
      wc.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 8; i += 1) {
        const cx = Math.round(px + ((tx - px) * i) / 8);
        const cy = Math.round(py + ((ty - py) * i) / 8);
        wc.sendInputEvent({ type: 'mouseMove', x: cx, y: cy, button: 'left' });
        await sleep(15);
      }
      wc.sendInputEvent({ type: 'mouseUp', x: tx, y: ty, button: 'left', clickCount: 1 });
      return `Drag web selesai (${px},${py}) → (${tx},${ty})`;
    }

    if (action.action === 'scroll') {
      const ticks = action.amount ?? 3;
      const deltaY = (action.direction === 'up' ? 1 : -1) * ticks * 120;
      wc.sendInputEvent({ type: 'mouseWheel', x: px, y: py, deltaX: 0, deltaY });
      return `Scroll web ${action.direction ?? 'down'}`;
    }

    if (action.action === 'type_text' && action.text) {
      wc.focus();
      await wc.insertText(action.text);
      return `Teks diketik ke tab web`;
    }

    if (action.action === 'press_key' && action.key) {
      const modifiers: Array<'control' | 'alt' | 'shift' | 'meta'> = [];
      if (action.ctrl) modifiers.push('control');
      if (action.alt) modifiers.push('alt');
      if (action.shift) modifiers.push('shift');
      if (action.meta) modifiers.push('meta');
      wc.focus();
      wc.sendInputEvent({ type: 'keyDown', keyCode: action.key, modifiers });
      if (action.key.length === 1 && !action.ctrl && !action.alt && !action.meta) {
        wc.sendInputEvent({ type: 'char', keyCode: action.key, modifiers });
      }
      wc.sendInputEvent({ type: 'keyUp', keyCode: action.key, modifiers });
      return `Tombol ${action.key} dikirim ke tab web`;
    }

    return 'Aksi web selesai.';
  }

  private async executeAction(
    action: CursorAgentAction,
    target: ActiveTarget,
    signal: AbortSignal
  ): Promise<{ note: string; nextTarget: ActiveTarget }> {
    if (action.action === 'wait') {
      const ms = action.wait_ms ?? 1000;
      await sleep(ms, signal);
      return { note: `Menunggu ${ms} ms`, nextTarget: target };
    }

    if (action.action === 'open_url' && action.url) {
      if (/^https?:\/\//i.test(action.url)) {
        await shell.openExternal(action.url);
      }
      await sleep(1400, signal);
      return { note: `Membuka ${action.url} di browser`, nextTarget: target };
    }

    if (action.action === 'launch_app' && action.app_target) {
      const beforeWins = await this.host.controller
        .listWindows({ includeThumbnails: false })
        .catch(() => []);
      const beforeHwnds = new Set(beforeWins.map((w) => w.hwnd));

      const launched = await this.host.controller.launchAppSmart(action.app_target, action.app_args);
      if (!launched.ok) {
        throw new Error(launched.error ?? `Gagal membuka aplikasi "${action.app_target}".`);
      }

      // Wait briefly for the launched Windows app window to appear and switch target to it!
      const queryLower = action.app_target.toLowerCase();
      let matchedWin: DesktopWindowInfo | undefined;
      for (let i = 0; i < 12 && !signal.aborted; i += 1) {
        await sleep(450, signal);
        const nowWins = await this.host.controller
          .listWindows({ includeThumbnails: false })
          .catch(() => []);
        matchedWin =
          nowWins.find((w) => launched.pid && launched.pid > 0 && w.pid === launched.pid) ??
          nowWins.find((w) => !beforeHwnds.has(w.hwnd)) ??
          nowWins.find(
            (w) =>
              w.title.toLowerCase().includes(queryLower) ||
              w.processName.toLowerCase().includes(queryLower)
          );
        if (matchedWin) {
          break;
        }
      }

      if (matchedWin) {
        await this.host.controller.controlWindow(matchedWin.hwnd, 'focus', matchedWin.title);
        const nextTarget: ActiveTarget = {
          kind: 'window',
          hwnd: matchedWin.hwnd,
          processName: matchedWin.processName,
          label: `${matchedWin.processName || action.app_target} — ${matchedWin.title}`,
        };
        return {
          note: `Berhasil membuka & menautkan "${matchedWin.title}"`,
          nextTarget,
        };
      }

      return {
        note: `Aplikasi "${launched.resolved ?? action.app_target}" dijalankan (beralih ke pengamatan layar penuh).`,
        nextTarget: { kind: 'screen', label: 'Layar Penuh Windows' },
      };
    }

    if (action.action === 'switch_window' && action.app_target) {
      const q = action.app_target.toLowerCase();
      const wins = await this.host.controller.listWindows({ includeThumbnails: false });
      const found = wins.find(
        (w) =>
          w.title.toLowerCase().includes(q) ||
          w.processName.toLowerCase().includes(q) ||
          (w.executablePath ?? '').toLowerCase().includes(q)
      );
      if (!found) {
        throw new Error(`Jendela "${action.app_target}" tidak ditemukan di antara aplikasi yang terbuka.`);
      }
      await this.host.controller.controlWindow(found.hwnd, 'focus', found.title);
      await sleep(250, signal);
      return {
        note: `Beralih fokus ke "${found.title}"`,
        nextTarget: {
          kind: 'window',
          hwnd: found.hwnd,
          processName: found.processName,
          label: `${found.processName || 'App'} — ${found.title}`,
        },
      };
    }

    // Input actions (click, double_click, right_click, move, drag, scroll, type_text, press_key)
    if (target.kind === 'webcontents' && typeof target.webContentsId === 'number') {
      const wc = webContents.fromId(target.webContentsId);
      if (wc && !wc.isDestroyed()) {
        const note = await this.dispatchWebContentsAction(wc, action);
        return { note, nextTarget: target };
      }
    }

    const normX = (action.x ?? 500) / 1000;
    const normY = (action.y ?? 500) / 1000;
    const toNormX = (action.to_x ?? action.x ?? 500) / 1000;
    const toNormY = (action.to_y ?? action.y ?? 500) / 1000;

    let inputEvent:
      | Parameters<DesktopController['dispatchScreenInput']>[0]
      | null = null;

    if (action.action === 'click') {
      inputEvent = { kind: 'mouse', action: 'click', button: action.button ?? 'left', normX, normY };
    } else if (action.action === 'double_click') {
      inputEvent = { kind: 'mouse', action: 'dblclick', button: 'left', normX, normY };
    } else if (action.action === 'right_click') {
      inputEvent = { kind: 'mouse', action: 'rightclick', button: 'right', normX, normY };
    } else if (action.action === 'move') {
      inputEvent = { kind: 'mouse', action: 'move', normX, normY };
    } else if (action.action === 'drag') {
      inputEvent = {
        kind: 'mouse',
        action: 'drag',
        button: action.button ?? 'left',
        normX,
        normY,
        toNormX,
        toNormY,
        steps: 12,
      };
    } else if (action.action === 'scroll') {
      const ticks = action.amount ?? 3;
      const deltaY = action.direction === 'up' ? -120 : 120;
      for (let t = 0; t < ticks; t += 1) {
        const ev = { kind: 'wheel' as const, normX, normY, deltaY };
        const res =
          target.kind === 'window' && target.hwnd
            ? await this.host.controller.dispatchInput(target.hwnd, ev, this.config.keepHostVisible)
            : await this.host.controller.dispatchScreenInput(ev);
        if (!res.ok) {
          throw new Error(res.error ?? 'Gagal melakukan scroll.');
        }
        await sleep(60, signal);
      }
      return { note: `Scroll ${action.direction ?? 'down'} (${ticks}x)`, nextTarget: target };
    } else if (action.action === 'type_text' && action.text) {
      inputEvent = { kind: 'text', text: action.text };
    } else if (action.action === 'press_key' && action.key) {
      inputEvent = {
        kind: 'key',
        key: action.key,
        ctrl: Boolean(action.ctrl),
        alt: Boolean(action.alt),
        shift: Boolean(action.shift),
        meta: Boolean(action.meta),
      };
    }

    if (inputEvent) {
      const res =
        target.kind === 'window' && target.hwnd
          ? await this.host.controller.dispatchInput(
              target.hwnd,
              inputEvent,
              this.config.keepHostVisible
            )
          : await this.host.controller.dispatchScreenInput(inputEvent);
      if (!res.ok) {
        throw new Error(res.error ?? 'Gagal mengeksekusi aksi kursor/keyboard.');
      }
    }

    return { note: formatActionSummary(action), nextTarget: target };
  }

  async startRun(
    request: CursorAgentRunRequest
  ): Promise<{ ok: boolean; runId?: string; error?: string }> {
    await this.init();
    const prompt = (request.prompt ?? '').trim();
    if (!prompt) {
      return { ok: false, error: 'Masukkan perintah untuk Agen Kursor terlebih dahulu.' };
    }
    if (this.activeRunId) {
      return { ok: false, error: 'Agen Kursor sedang berjalan. Hentikan sesi aktif terlebih dahulu.' };
    }

    if (!request.incognito) {
      const { lessons, standalone } = analyzeMessage(prompt);
      if (lessons.length) {
        try {
          const learned = await this.learner.learn(lessons);
          if (standalone) {
            return learned.active ? { ok: true } : { ok: false, error: 'Belajar otomatis dijeda. Buka tab Memori untuk mengaktifkan.' };
          }
        } catch {
          if (standalone) return { ok: false, error: 'Catatan lokal gagal disimpan.' };
        }
        if (this.activeRunId) return { ok: false, error: 'Agen sedang berjalan.' };
      }
    }
    if (request.targetMode === 'window' && !request.targetHwnd) {
      return { ok: false, error: 'Pilih jendela aplikasi Windows yang ingin dikontrol.' };
    }

    const provider = this.config.provider;
    if (provider === 'gemini' && !this.secrets.geminiApiKey) {
      return { ok: false, error: 'Gemini API Key belum diisi. Buka tab Pengaturan API di panel Agen.' };
    }
    if (provider === 'openai' && !this.secrets.openaiApiKey) {
      return { ok: false, error: 'OpenAI API Key belum diisi. Buka tab Pengaturan API di panel Agen.' };
    }

    const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    this.activeRunId = runId;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    this.state = {
      runId,
      status: 'running',
      prompt,
      provider,
      model: this.getActiveModel(this.config),
      targetMode: request.targetMode,
      currentTargetLabel: 'Mempersiapkan target...',
      stepCount: 0,
      maxSteps: this.config.maxSteps,
      steps: [],
      pendingAction: undefined,
      pendingSummary: undefined,
      pendingQuestion: undefined,
      finalMessage: undefined,
      error: undefined,
    };
    this.emitState();
    this.registerEmergencyShortcut();

    void this.runLoop(runId, request, signal);
    return { ok: true, runId };
  }

  private async runLoop(
    runId: string,
    request: CursorAgentRunRequest,
    signal: AbortSignal
  ): Promise<void> {
    let extraUserNote = '';
    try {
      let context = '';
      const used = new Set<string>();
      if (!request.incognito && localModel(this.config.provider, this.config.customBaseUrl)) {
        const profile = await readMemory(app.getPath('userData'));
        const learned = await this.learner.settings();
        context = [memoryContext(profile, request.prompt), learnedContext(learned)].join('\n');
      }
      if (signal.aborted || this.activeRunId !== runId) return;
      let target = await this.resolveInitialTarget(request);
      this.state.currentTargetLabel = target.label;
      this.emitState();

      for (let step = 1; step <= this.config.maxSteps; step += 1) {
        if (signal.aborted || this.activeRunId !== runId) {
          return;
        }

        const observation = await this.observeTarget(target);
        this.state.currentTargetLabel = observation.targetLabel;
        this.state.stepCount = step;
        this.emitState();

        const recentHistory = this.state.steps
          .slice(-8)
          .map(
            (s) =>
              `${s.step}. ${s.summary} [${s.status}]${s.resultNote ? ` -> ${s.resultNote}` : ''}`
          )
          .join('\n');

        const proposed = await this.requestNextActionFromModel({
          prompt: request.prompt,
          step,
          maxSteps: this.config.maxSteps,
          observation,
          context,
          historyText: recentHistory,
          extraUserNote: extraUserNote || undefined,
          signal,
        });
        extraUserNote = '';

        if (signal.aborted || this.activeRunId !== runId) {
          return;
        }

        const summary = formatActionSummary(proposed);
        const stepEntry: CursorAgentStepLog = {
          id: `${runId}-step-${step}`,
          step,
          timestamp: Date.now(),
          thought: proposed.thought,
          action: proposed,
          summary,
          status: proposed.action === 'done' ? 'done' : 'pending',
          targetLabel: observation.targetLabel,
          thumbnailDataUrl: observation.thumbnailDataUrl,
        };
        // Keep text history, but avoid retransmitting old screenshots on each state update.
        const expired = this.state.steps.at(-4);
        if (expired) delete expired.thumbnailDataUrl;
        this.state.steps = [...this.state.steps, stepEntry];
        this.emitState();

        if (proposed.action === 'done') {
          this.state.finalMessage = proposed.message || proposed.thought || 'Tugas selesai.';
          this.activeRunId = null;
          this.unregisterEmergencyShortcut();
          this.setStatus('completed');
          return;
        }

        if (proposed.action === 'ask_user') {
          this.state.pendingAction = proposed;
          this.state.pendingSummary = summary;
          this.state.pendingQuestion = proposed.message || proposed.thought;
          this.setStatus('waiting-user');

          const decision = await this.waitForUserDecision(signal);
          if (signal.aborted || this.activeRunId !== runId) {
            return;
          }
          if (!decision.approved) {
            stepEntry.status = 'rejected';
            stepEntry.resultNote = 'Dibatalkan oleh pengguna.';
            this.stopRun('Dibatalkan oleh pengguna.');
            return;
          }
          stepEntry.status = 'executed';
          stepEntry.resultNote = decision.userReply
            ? `Jawaban pengguna: ${decision.userReply}`
            : 'Disetujui pengguna.';
          if (!request.incognito && decision.userReply) {
            const { lessons } = analyzeMessage(decision.userReply);
            if (lessons.length) void this.learner.learn(lessons).catch(() => {});
          }
          extraUserNote = decision.userReply || 'Pengguna menyetujui untuk melanjutkan.';
          this.setStatus('running');
          continue;
        }

        if (this.config.requireApproval) {
          this.state.pendingAction = proposed;
          this.state.pendingSummary = summary;
          this.setStatus('waiting-approval');

          const decision = await this.waitForUserDecision(signal);
          if (signal.aborted || this.activeRunId !== runId) {
            return;
          }
          if (!decision.approved) {
            stepEntry.status = 'rejected';
            stepEntry.resultNote = 'Ditolak oleh pengguna.';
            this.stopRun('Aksi ditolak oleh pengguna.');
            return;
          }
          this.setStatus('running');
        }

        this.host.beforeAction?.();
        let execResult: Awaited<ReturnType<CursorAgentManager['executeAction']>>;
        try {
          execResult = await this.executeAction(proposed, target, signal);
        } finally {
          this.host.afterAction?.();
        }
        target = execResult.nextTarget;
        if (!request.incognito && !signal.aborted && target.processName &&
            (proposed.action === 'launch_app' || proposed.action === 'switch_window') &&
            !used.has(target.processName)) {
          used.add(target.processName);
          void this.learner.activity(target.processName)?.catch(() => {});
        }
        this.state.currentTargetLabel = target.label;
        stepEntry.status = 'executed';
        stepEntry.resultNote = execResult.note;
        this.emitState();

        await sleep(this.config.stepDelayMs, signal);
      }

      if (!signal.aborted && this.activeRunId === runId) {
        this.activeRunId = null;
        this.unregisterEmergencyShortcut();
        this.state.finalMessage = `Mencapai batas maksimum ${this.config.maxSteps} langkah.`;
        this.setStatus('completed');
      }
    } catch (error) {
      if (signal.aborted || this.activeRunId !== runId) {
        return;
      }
      const message = error instanceof Error ? error.message : 'Terjadi kesalahan pada Agen Kursor.';
      const last = this.state.steps[this.state.steps.length - 1];
      if (last && last.status === 'pending') {
        last.status = 'error';
        last.resultNote = message;
      }
      this.activeRunId = null;
      this.unregisterEmergencyShortcut();
      this.state.pendingAction = undefined;
      this.state.pendingSummary = undefined;
      this.state.pendingQuestion = undefined;
      this.state.error = message;
      this.setStatus('error');
    }
  }

  dispose(): void {
    this.stopRun('Aplikasi ditutup.');
    this.unregisterEmergencyShortcut();
  }
}
