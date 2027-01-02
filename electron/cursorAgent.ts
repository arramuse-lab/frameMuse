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
import {
  AgentMemoryEngine,
  computeFallbackVisualFingerprint,
  computeVisualDiff,
  computeVisualFingerprintFromBitmap,
  createWorkingMemory,
  evaluateLoopGuard,
  recordLoopGuardOutcome,
  scrubSensitiveText,
  type RetrievedMemoryContext,
  type VisualFingerprint,
  type WorkingMemoryState,
} from './agentMemory';
import { DesktopController } from './desktopController';
import { DesktopFrameServer } from './desktopFrameServer';
import {
  classifyPowerShellSafety,
  parseRememberFactMessage,
  parseTeachSkillMessage,
} from './windowsSkills';
import { analyzeDailyTaskIntent } from './dailyTaskEngine';
import {
  compileDynamicPromptContext,
  computeAgentEvolutionStats,
  distillRunIntoMacroSkill,
  type CompiledCognitiveContext,
} from './cognitiveEngine';
import {
  BUILTIN_KNOWLEDGE_SHARDS,
  loadAllDiskKnowledgeShards,
  saveCustomKnowledgePlaybook,
  type KnowledgeShard,
} from './megaKnowledgeBase';
import {
  buildMultiAgentPromptBlock,
  createMultiAgentPlan,
  critiqueProposedAction,
  verifyPostActionAndAdvanceDag,
  type MultiAgentSessionState,
} from './multiAgentOrchestrator';
import {
  buildSetOfMarkIndex,
  resolveSetOfMarkTarget,
  type SetOfMarkElement,
} from './setOfMark';
import {
  detectCaptchaForHandoff,
  executeWebContentsDomAction,
  inspectWebContentsDom,
} from './browserDomBridge';
import {
  computeAdaptiveSettleMs,
  evaluateZeroLatencyReflex,
  getAdaptiveCaptureProfile,
} from './reflexRouter';
import { SemanticActionCache } from './semanticActionCache';
import {
  selectOptimalModelForStep,
  StrategyPerformanceTracker,
} from './metaCognition';
import { runDailyTaskSimulationBenchmark } from './dailyTaskBenchmark';
import {
  collectLiveSystemTelemetry,
  ProactiveInitiativeManager,
} from './proactiveInitiativeEngine';
import {
  buildExtraHighDeliberationBlock,
  buildVerifierRefinementPrompt,
  resolveTestTimeComputePlan,
  scoreCandidateAction,
  selectBestCandidateFromTournament,
  type ScoredCandidate,
} from './testTimeComputeEngine';
import {
  createSelfHealingBudget,
  classifyAndPlanSelfHeal,
  healStaleUiTarget,
  resetConsecutiveHeals,
} from './selfHealingEngine';
import type {
  CursorAgentAction,
  CursorAgentActionType,
  CursorAgentMicroAction,
  CursorAgentConfigPublic,
  CursorAgentConfigUpdate,
  CursorAgentProvider,
  CursorAgentRunRequest,
  CursorAgentRunStatus,
  CursorAgentTargetMode,
  CursorAgentStateSnapshot,
  CursorAgentStepLog,
  CursorAgentStrategy,
  DailyTaskBlueprint,
  DesktopCursorState,
  DesktopPopupNotice,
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
  fastMode?: boolean;
  turboMode?: boolean;
  autoApprovePowerShell?: boolean;
  autoApproveConfirmations?: boolean;
  shareProfileWithCloud?: boolean;
  reasoningEffort?: 'balanced' | 'high' | 'extra_high';
  lockConfiguredModel?: boolean;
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
  activeAppContext: string;
  visualFingerprint: VisualFingerprint;
  uiElements: DesktopUiElementInfo[];
  openWindows: DesktopWindowInfo[];
  domPromptBlock?: string;
  setOfMark?: SetOfMarkElement[];
  cursor?: DesktopCursorState;
  popups?: DesktopPopupNotice[];
  captureMs?: number;
}

const DEFAULT_CONFIG: PersistedAgentConfig = {
  provider: 'gemini',
  geminiModel: 'gemini-helium',
  openaiModel: 'gpt-4o',
  customBaseUrl: 'http://127.0.0.1:11434/v1',
  customModel: 'qwen2.5vl:7b',
  maxSteps: 25,
  stepDelayMs: 250,
  requireApproval: false,
  keepHostVisible: false,
  fastMode: true,
  turboMode: false,
  autoApprovePowerShell: false,
  autoApproveConfirmations: false,
  shareProfileWithCloud: false,
  reasoningEffort: 'extra_high',
  lockConfiguredModel: true,
};

/**
 * Identifies prompts that MUST always wait for a human even in Turbo / Auto-Approve mode
 * (CAPTCHA/anti-bot checks, account sign-in/2FA/passwords, payments, or permanent deletion).
 */
export function isSensitiveHumanPrompt(text: string): boolean {
  return /\b(captcha|recaptcha|hcaptcha|turnstile|bot[\s-]?check|verifikasi manusia|otp|2fa|mfa|login|log[\s-]?in|masuk akun|sign[\s-]?in|password|kata sandi|passcode|pin\b|pembayaran|bayar|payment|checkout|transfer|rekening|kartu kredit|credit card|hapus permanen|delete permanently|format[\s-]?disk|force[\s-]?push|reset\s+--hard)\b/i.test(
    text
  );
}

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
  'batch_actions',
  'clipboard_read',
  'clipboard_write',
  'run_command',
  'window_control',
  'learn_skill',
  'dom_action',
  'wait',
  'ask_user',
  'done',
]);

const ACTION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    thought: {
      type: 'string',
      description: 'Penalaran singkat langkah berikutnya dalam Bahasa Indonesia.',
    },
    subgoal: {
      type: 'string',
      description: 'Sub-tujuan aktif saat ini pada Goal Stack (Tier 1).',
    },
    reflection: {
      type: 'string',
      description:
        'Evaluasi jujur hasil langkah sebelumnya (berhasil / gagal / layar tidak berubah) dan alasan pemilihan strategi baru.',
    },
    strategy: {
      type: 'string',
      enum: [
        'deterministic_shortcut',
        'uia_control',
        'visual_gui',
        'app_switch',
        'shell_automation',
        'batch_macro',
        'recovery',
        'hitl',
      ],
      description: 'Strategi eksekusi yang dipilih (utamakan deterministic_shortcut / uia_control sebelum visual_gui).',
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
        'batch_actions',
        'clipboard_read',
        'clipboard_write',
        'run_command',
        'window_control',
        'learn_skill',
        'dom_action',
        'wait',
        'ask_user',
        'done',
      ],
    },
    plan: {
      type: 'array',
      items: { type: 'string' },
      description: 'Rencana langkah terstruktur (Goal DAG, 2..6 langkah) untuk menyelesaikan tugas kompleks. Isi pada langkah awal atau saat rencana berubah.',
    },
    actions: {
      type: 'array',
      description: 'Untuk aksi batch_actions: hingga 4 aksi mikro deterministik berurutan (click/double_click/type_text/press_key/wait) yang dieksekusi sekaligus dalam satu giliran agar sangat responsif.',
      items: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['click', 'double_click', 'right_click', 'type_text', 'press_key', 'wait'] },
          element_id: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          text: { type: 'string' },
          key: { type: 'string' },
          ctrl: { type: 'boolean' },
          alt: { type: 'boolean' },
          shift: { type: 'boolean' },
          meta: { type: 'boolean' },
          wait_ms: { type: 'number' },
        },
        required: ['action'],
      },
    },
    command: {
      type: 'string',
      description: 'Perintah PowerShell Windows aman (utamakan read-only seperti Get-ChildItem, Get-Content, Get-Process, Test-Path) untuk aksi run_command.',
    },
    window_action: {
      type: 'string',
      enum: ['maximize', 'minimize', 'restore', 'snap_left', 'snap_right', 'close'],
      description: 'Aksi manajemen jendela Windows native untuk window_control.',
    },
    observed_fact: {
      type: 'string',
      description: 'Fakta penting dari pengamatan layar/sistem (mis. path folder, nama proyek, konfigurasi aplikasi — BUKAN password/PII) untuk disimpan ke Memori Semantik Tier 4.',
    },
    skill_name: {
      type: 'string',
      description: 'Nama skill baru yang dipelajari saat memakai aksi learn_skill.',
    },
    skill_steps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Langkah-langkah ringkas skill baru yang terbukti efektif.',
    },
    element_id: {
      type: 'string',
      description:
        'ID elemen dari daftar Elemen UI Terdeteksi (mis. "uia-4") untuk klik deterministik tepat di tengah kontrol.',
    },
    x: { type: 'number', description: 'Koordinat X ternormalisasi 0..1000 (0=kiri, 1000=kanan).' },
    y: { type: 'number', description: 'Koordinat Y ternormalisasi 0..1000 (0=atas, 1000=bawah).' },
    to_x: { type: 'number', description: 'Koordinat X tujuan 0..1000 untuk aksi drag.' },
    to_y: { type: 'number', description: 'Koordinat Y tujuan 0..1000 untuk aksi drag.' },
    button: { type: 'string', enum: ['left', 'right', 'middle'] },
    direction: { type: 'string', enum: ['up', 'down'] },
    amount: { type: 'number', description: 'Jumlah klik scroll (1..8).' },
    text: { type: 'string', description: 'Teks untuk diketik pada aksi type_text.' },
    key: {
      type: 'string',
      description: 'Nama tombol keyboard mis. Enter, Tab, Escape, Backspace, a, l, t, s, c, v, F5, 1..8.',
    },
    ctrl: { type: 'boolean' },
    alt: { type: 'boolean' },
    shift: { type: 'boolean' },
    meta: { type: 'boolean' },
    app_target: {
      type: 'string',
      description:
        'Nama aplikasi Windows (mis. notepad, word, excel, calc, capcut, vmix, chrome) atau path .exe untuk launch_app/switch_window.',
    },
    app_args: { type: 'string', description: 'Argumen opsional saat menjalankan aplikasi.' },
    url: { type: 'string', description: 'URL lengkap https://... untuk aksi open_url.' },
    wait_ms: { type: 'number', description: 'Durasi tunggu dalam milidetik (300..5000).' },
    message: {
      type: 'string',
      description: 'Ringkasan hasil akhir (done) atau pertanyaan/eskalasi untuk pengguna (ask_user).',
    },
    milestone_completed: {
      type: 'string',
      description: 'Isi jika sebuah sub-tujuan baru saja terverifikasi selesai pada layar.',
    },
    lesson_learned: {
      type: 'string',
      description:
        'Pelajaran/trik baru yang terbukti efektif (terutama saat berhasil keluar dari kebuntuan) untuk disimpan ke Memori Jangka Panjang.',
    },
    remember_key: {
      type: 'string',
      description: 'Nama variabel lintas-aplikasi (Tier 1 Scratchpad) yang perlu diingat.',
    },
    remember_value: {
      type: 'string',
      description: 'Nilai variabel lintas-aplikasi (dilarang menyimpan password/OTP/API key).',
    },
    confidence_score: {
      type: 'number',
      description: 'Tingkat keyakinan keberhasilan aksi ini (0..100).',
    },
    verification_check: {
      type: 'string',
      description: 'Perubahan spesifik di layar/output yang menjadi bukti aksi ini berhasil.',
    },
    fallback_plan: {
      type: 'string',
      description: 'Strategi alternatif jika aksi ini gagal atau layar tidak berubah.',
    },
    dom_op: {
      type: 'string',
      enum: ['click', 'type', 'extract_text', 'scroll_to', 'press_enter'],
      description: 'Operasi DOM langsung pada tab browser untuk aksi dom_action (presisi 100% bebas meleset).',
    },
    dom_id: {
      type: 'string',
      description: 'ID elemen DOM dari daftar ELEMEN DOM BROWSER LANGSUNG (mis. "dom-4").',
    },
    dom_selector: {
      type: 'string',
      description: 'CSS selector opsional untuk aksi dom_action.',
    },
  },
  required: ['thought', 'action'],
};

const SYSTEM_INSTRUCTION = `Kamu adalah Agen AI Otonom Spesialis Windows (FrameMuse Genius Agent) berbasis Arsitektur Memori 6-Tier (MEMORY.md) yang responsif, jenius, dan terus belajar dari setiap pengamatan.

KEUNGGULAN & PRINSIP INTI (WAJIB DIPATUHI):
1. RENCANA CERDAS & OBSERVE-BEFORE-ACT:
   - Pada langkah 1 (atau saat konteks berubah drastis), pecah tugas kompleks menjadi "plan" (2..6 langkah terukur) dan perbarui "subgoal".
   - Selalu baca Jendela Aktif, Elemen UIA (termasuk status [FOKUS] dan val="..."), Hasil Clipboard/PowerShell, dan Screenshot sebelum bertindak.
2. CEPAT, RESPONSIF & DETERMINISTIK (Programmatic-First, Batch-First, GUI-Fallback):
   - GABUNGKAN aksi berurutan yang pasti ke dalam SATU "batch_actions" (maks 4 aksi mikro) agar 3x-5x lebih cepat! Contoh: klik kolom pencarian + ketik teks + tekan Enter; atau di Browser: Ctrl+L + ketik URL + Enter; atau di Calculator: Escape + ketik "125*8" + Enter.
   - Gunakan "run_command" (PowerShell aman) untuk inspeksi file/folder/proses/sistem Windows secara instan & 100% akurat daripada mengklik Explorer satu per satu.
   - Gunakan "window_control" (maximize/minimize/restore/snap_left/snap_right/close) untuk mengatur tata letak jendela Windows secara instan.
   - Gunakan "clipboard_read" / "clipboard_write" untuk menyalin/membaca data lintas aplikasi dengan presisi tinggi.
   - Jika ada tombol/kolom di "Elemen UI Terdeteksi", selalu prioritaskan "element_id" (mis. "uia-5") bersama (x, y)-nya.
   - Untuk membuka aplikasi Windows apa pun, gunakan "launch_app"; jika sudah terbuka di daftar jendela, gunakan "switch_window".
3. POST-ACTION VERIFICATION & ANTI-REPEAT (LOOP GUARD):
   - Selalu periksa badge [TERVERIFIKASI: berubah] vs [PERINGATAN: layar TIDAK BERUBAH] pada riwayat.
   - DILARANG KERAS mengulang klik di koordinat yang sama/berdekatan jika langkah sebelumnya tidak mengubah layar atau masuk daftar "AKSI DIBLOKIR LOOP GUARD"!
   - Jika aksi gagal mengubah layar: analisis penyebab di "reflection" (fokus hilang? Excel Edit Mode? dialog modal?) lalu WAJIB GANTI STRATEGI.
4. TERUS BERKEMBANG & BELAJAR DARI PENGAMATAN:
   - Pelajari dan manfaatkan "PENGETAHUAN SKILL WINDOWS AKTIF", "SKILL PROSEDURAL TERPELAJARI", "MEMORI SEMANTIK (Tier 4)", dan "JANGKAR UIA TERPELAJARI".
   - Catat fakta lingkungan/workflow penting yang kamu amati di "observed_fact" (tanpa password/PII), catat trik sukses di "lesson_learned", atau simpan prosedur baru dengan aksi "learn_skill".
   - Gunakan "remember_key" & "remember_value" untuk memindahkan nilai penting antar-aplikasi.
5. PEMAHAMAN TUGAS HARIAN & PENALARAN AHLI TINGKAT MAHIR:
   - Pahami maksud tugas harian pengguna komputer (merapikan file, cek PC, split-screen, riset web, email/chat) maupun tugas profesional tingkat ahli (Pemrograman/VS Code/Git, Desain UI/UX/Figma, Adobe Photoshop, Canva, CapCut Desktop, Premiere/DaVinci Resolve/OBS/FFmpeg) secara langsung tanpa bertele-tele.
   - Ikuti "BLUEPRINT TUGAS & STANDAR AHLI" yang diberikan sejak langkah 1: pilih jalur tercepat (Shell-First untuk file/sistem/FFmpeg/Git, Shortcut+UIA+Batch untuk GUI kreatif/office), patuhi workflow non-destruktif (mis. Smart Object & Layer Mask di Photoshop, Lock track musik A2 sebelum ripple cut di CapCut, Layers Alt+1 & Tidy Up di Canva, Auto Layout 8pt grid di Figma, test/build pass pada pemrograman).
   - QUALITY GATE WAJIB SEBELUM "done": Audit hasil akhirmu terhadap Standar Kualitas domain aktif (mis. verifikasi file tercipta di disk, build/test lolos tanpa error, audio tidak clipping, masking bersih, tidak terjebak di Blade Mode/Text Edit Mode) baru kembalikan aksi "done".
6. ZERO-TRUST & HITL:
   - Minta konfirmasi via "ask_user" sebelum aksi berisiko tinggi (hapus file permanen, transaksi finansial, kirim email/chat eksternal, Start Streaming/Publish, git push --force, perintah PowerShell yang memodifikasi sistem, atau CAPTCHA/MFA).
   - Segera kembalikan aksi "done" begitu hasil akhir perintah pengguna sudah terverifikasi di layar atau output sistem.

ATURAN KOORDINAT:
- Skala x, y, to_x, to_y adalah 0..1000 (0=kiri/atas, 1000=kanan/bawah) terhadap screenshot aktif.

OUTPUT WAJIB:
Kembalikan HANYA SATU objek JSON valid tanpa teks tambahan di luar JSON sesuai skema.`;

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
  if (typeof parsed.element_id === 'string' && parsed.element_id.trim()) {
    action.element_id = parsed.element_id.trim();
  }
  if (typeof parsed.subgoal === 'string' && parsed.subgoal.trim()) {
    action.subgoal = parsed.subgoal.trim().slice(0, 180);
  }
  if (typeof parsed.milestone_completed === 'string' && parsed.milestone_completed.trim()) {
    action.milestone_completed = parsed.milestone_completed.trim().slice(0, 180);
  }
  if (typeof parsed.reflection === 'string' && parsed.reflection.trim()) {
    action.reflection = parsed.reflection.trim().slice(0, 260);
  }
  const rawStrategy = typeof parsed.strategy === 'string' ? parsed.strategy.trim() : '';
  if (
    rawStrategy === 'deterministic_shortcut' ||
    rawStrategy === 'uia_control' ||
    rawStrategy === 'visual_gui' ||
    rawStrategy === 'app_switch' ||
    rawStrategy === 'shell_automation' ||
    rawStrategy === 'batch_macro' ||
    rawStrategy === 'recovery' ||
    rawStrategy === 'hitl'
  ) {
    action.strategy = rawStrategy as CursorAgentStrategy;
  }
  if (typeof parsed.lesson_learned === 'string' && parsed.lesson_learned.trim()) {
    action.lesson_learned = parsed.lesson_learned.trim().slice(0, 220);
  }
  if (typeof parsed.remember_key === 'string' && parsed.remember_key.trim()) {
    action.remember_key = parsed.remember_key.trim().slice(0, 48);
  }
  if (typeof parsed.remember_value === 'string' && parsed.remember_value.trim()) {
    action.remember_value = parsed.remember_value.trim().slice(0, 180);
  }
  if (typeof parsed.command === 'string' && parsed.command.trim()) {
    action.command = parsed.command.trim().slice(0, 600);
  }
  const rawWinAct = typeof parsed.window_action === 'string' ? parsed.window_action.trim() : '';
  if (
    rawWinAct === 'maximize' ||
    rawWinAct === 'minimize' ||
    rawWinAct === 'restore' ||
    rawWinAct === 'snap_left' ||
    rawWinAct === 'snap_right' ||
    rawWinAct === 'close'
  ) {
    action.window_action = rawWinAct;
  }
  if (Array.isArray(parsed.plan)) {
    const cleanPlan = parsed.plan
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim().slice(0, 140))
      .slice(0, 8);
    if (cleanPlan.length > 0) {
      action.plan = cleanPlan;
    }
  }
  if (typeof parsed.observed_fact === 'string' && parsed.observed_fact.trim()) {
    action.observed_fact = parsed.observed_fact.trim().slice(0, 260);
  }
  if (typeof parsed.skill_name === 'string' && parsed.skill_name.trim()) {
    action.skill_name = parsed.skill_name.trim().slice(0, 120);
  }
  if (Array.isArray(parsed.skill_steps)) {
    const cleanSteps = parsed.skill_steps
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim().slice(0, 140))
      .slice(0, 8);
    if (cleanSteps.length > 0) {
      action.skill_steps = cleanSteps;
    }
  }
  if (Array.isArray(parsed.actions)) {
    const validMicro = new Set(['click', 'double_click', 'right_click', 'type_text', 'press_key', 'wait']);
    const microList: CursorAgentMicroAction[] = [];
    for (const rawItem of parsed.actions.slice(0, 4)) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Record<string, unknown>;
      const act = String(item.action ?? '').trim().toLowerCase();
      if (!validMicro.has(act)) continue;
      const m: CursorAgentMicroAction = { action: act as CursorAgentMicroAction['action'] };
      if (typeof item.element_id === 'string' && item.element_id.trim()) m.element_id = item.element_id.trim();
      if (item.x !== undefined) m.x = clamp1000(item.x);
      if (item.y !== undefined) m.y = clamp1000(item.y);
      if (typeof item.text === 'string') m.text = item.text;
      if (typeof item.key === 'string') m.key = item.key;
      if (typeof item.ctrl === 'boolean') m.ctrl = item.ctrl;
      if (typeof item.alt === 'boolean') m.alt = item.alt;
      if (typeof item.shift === 'boolean') m.shift = item.shift;
      if (typeof item.meta === 'boolean') m.meta = item.meta;
      if (item.wait_ms !== undefined) {
        const w = Number.parseInt(String(item.wait_ms), 10);
        if (Number.isFinite(w)) m.wait_ms = Math.max(50, Math.min(2000, w));
      }
      microList.push(m);
    }
    if (microList.length > 0) {
      action.actions = microList;
    }
  }

  if (typeof parsed.confidence_score === 'number' && Number.isFinite(parsed.confidence_score)) {
    action.confidence_score = Math.max(0, Math.min(100, Math.round(parsed.confidence_score)));
  }
  if (typeof parsed.verification_check === 'string' && parsed.verification_check.trim()) {
    action.verification_check = parsed.verification_check.trim().slice(0, 220);
  }
  if (typeof parsed.fallback_plan === 'string' && parsed.fallback_plan.trim()) {
    action.fallback_plan = parsed.fallback_plan.trim().slice(0, 220);
  }
  if (
    parsed.dom_op === 'click' ||
    parsed.dom_op === 'type' ||
    parsed.dom_op === 'extract_text' ||
    parsed.dom_op === 'scroll_to' ||
    parsed.dom_op === 'press_enter'
  ) {
    action.dom_op = parsed.dom_op;
  }
  if (typeof parsed.dom_id === 'string' && parsed.dom_id.trim()) {
    action.dom_id = parsed.dom_id.trim().slice(0, 40);
  }
  if (typeof parsed.dom_selector === 'string' && parsed.dom_selector.trim()) {
    action.dom_selector = parsed.dom_selector.trim().slice(0, 200);
  }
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
    case 'batch_actions': {
      const count = action.actions?.length ?? 0;
      const preview = (action.actions ?? []).map((a) => a.action).join(' → ');
      return `Batch (${count} aksi): ${preview || 'kosong'}`;
    }
    case 'clipboard_read':
      return 'Baca isi Clipboard Windows';
    case 'clipboard_write':
      return `Salin ke Clipboard: "${(action.text ?? '').slice(0, 40)}"`;
    case 'run_command':
      return `PowerShell: ${(action.command ?? '').slice(0, 60)}`;
    case 'window_control':
      return `Kontrol jendela: ${action.window_action || 'maximize'}`;
    case 'dom_action':
      return `DOM ${action.dom_op ?? 'click'}(${action.dom_id || action.dom_selector || 'page'})`;
    case 'learn_skill':
      return `Pelajari skill: ${action.skill_name || 'Prosedur baru'}`;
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
  readonly memory = new AgentMemoryEngine();
  private semanticCache: SemanticActionCache | null = null;
  private strategyTracker: StrategyPerformanceTracker | null = null;
  private initiativeManager: ProactiveInitiativeManager | null = null;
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
    await this.memory.init();
    const userDataDir = app.getPath('userData');
    this.semanticCache = new SemanticActionCache(userDataDir);
    this.strategyTracker = new StrategyPerformanceTracker(userDataDir);
    this.initiativeManager = new ProactiveInitiativeManager(userDataDir);
    await Promise.all([this.semanticCache.init(), this.strategyTracker.init(), this.initiativeManager.init()]);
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
        maxSteps: Math.max(1, Math.min(500, Number(parsed.maxSteps) || DEFAULT_CONFIG.maxSteps)),
        stepDelayMs:
          typeof parsed.stepDelayMs === 'number' && Number.isFinite(parsed.stepDelayMs)
            ? Math.max(0, Math.min(4000, Math.round(parsed.stepDelayMs)))
            : DEFAULT_CONFIG.stepDelayMs,
        requireApproval: Boolean(parsed.requireApproval),
        keepHostVisible: Boolean(parsed.keepHostVisible),
        fastMode: parsed.fastMode !== false,
        turboMode: Boolean(parsed.turboMode),
        autoApprovePowerShell: Boolean(parsed.autoApprovePowerShell),
        autoApproveConfirmations: Boolean(parsed.autoApproveConfirmations),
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
      fastMode: this.config.fastMode !== false,
      turboMode: Boolean(this.config.turboMode),
      autoApprovePowerShell: Boolean(this.config.autoApprovePowerShell),
      autoApproveConfirmations: Boolean(this.config.autoApproveConfirmations),
      shareProfileWithCloud: Boolean(this.config.shareProfileWithCloud),
      reasoningEffort: this.config.reasoningEffort ?? 'extra_high',
      lockConfiguredModel: this.config.lockConfiguredModel !== false,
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
        if (patch.requireApproval && patch.turboMode !== true) {
          this.config.turboMode = false;
        }
      }
      if (typeof patch.keepHostVisible === 'boolean') {
        this.config.keepHostVisible = patch.keepHostVisible;
      }
      if (typeof patch.fastMode === 'boolean') {
        this.config.fastMode = patch.fastMode;
      }
      if (typeof patch.autoApprovePowerShell === 'boolean') {
        this.config.autoApprovePowerShell = patch.autoApprovePowerShell;
      }
      if (typeof patch.autoApproveConfirmations === 'boolean') {
        this.config.autoApproveConfirmations = patch.autoApproveConfirmations;
      }
      if (typeof patch.turboMode === 'boolean') {
        this.config.turboMode = patch.turboMode;
        if (patch.turboMode) {
          if (patch.requireApproval !== true) {
            this.config.requireApproval = false;
          }
          if (patch.autoApprovePowerShell !== false) {
            this.config.autoApprovePowerShell = true;
          }
          if (patch.autoApproveConfirmations !== false) {
            this.config.autoApproveConfirmations = true;
          }
          if (patch.fastMode !== false) {
            this.config.fastMode = true;
          }
        }
      }
      if (typeof patch.shareProfileWithCloud === 'boolean') {
        this.config.shareProfileWithCloud = patch.shareProfileWithCloud;
      }
      if (
        patch.reasoningEffort === 'balanced' ||
        patch.reasoningEffort === 'high' ||
        patch.reasoningEffort === 'extra_high'
      ) {
        this.config.reasoningEffort = patch.reasoningEffort;
      }
      if (typeof patch.lockConfiguredModel === 'boolean') {
        this.config.lockConfiguredModel = patch.lockConfiguredModel;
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
    workingMemory: WorkingMemoryState;
    retrievedMemory: RetrievedMemoryContext;
    dailyBlueprint?: DailyTaskBlueprint;
    cognitiveContext?: CompiledCognitiveContext;
    multiAgentSession?: MultiAgentSessionState;
    empiricalStrategyBlock?: string;
    modelOverride?: string;
    temperatureOverride?: number;
    deliberationBlock?: string;
    blockedOnCurrentScreen: string[];
    loopIntervention?: string;
    extraUserNote?: string;
    signal: AbortSignal;
  }): Promise<CursorAgentAction> {
    const provider = this.config.provider;
    const model = params.modelOverride || this.getActiveModel(this.config);

    const som = buildSetOfMarkIndex(params.observation.uiElements, 60);
    const uiSummary = som.promptBlock;

    const winSummary =
      params.observation.openWindows.length > 0
        ? params.observation.openWindows
            .slice(0, 20)
            .map((w) => `- [${w.processName || 'app'}] "${w.title}"${w.isMinimized ? ' (minimized)' : ''}`)
            .join('\n')
        : '(Tidak ada jendela desktop lain terdeteksi.)';

    const doctrineBlock = this.memory.buildContextualDoctrine(
      params.observation.activeAppContext,
      params.prompt
    );

    const varsEntries = Object.entries(params.workingMemory.crossAppVars);
    const workingMemLines: string[] = [
      ...(params.workingMemory.taskPlan.length > 0
        ? [`- Rencana Tugas (Goal DAG): ${params.workingMemory.taskPlan.map((p, i) => `${i + 1}) ${p}`).join(' | ')}`]
        : []),
      `- Sub-tujuan aktif: ${params.workingMemory.currentSubgoal}`,
      `- Milestone terverifikasi (${params.workingMemory.completedMilestones.length}): ${
        params.workingMemory.completedMilestones.length > 0
          ? params.workingMemory.completedMilestones.slice(-6).join(' -> ')
          : '(belum ada)'
      }`,
      `- Streak layar tidak berubah: ${params.workingMemory.noChangeStreak} | Kegagalan strategi: ${params.workingMemory.strategyFailureCount}`,
    ];
    if (varsEntries.length > 0) {
      workingMemLines.push(
        `- Variabel lintas-app: ${varsEntries.map(([k, v]) => `${k}="${v}"`).join(', ')}`
      );
    }
    if (params.workingMemory.lastClipboardPreview) {
      workingMemLines.push(
        `- Isi Clipboard terakhir: "${params.workingMemory.lastClipboardPreview.slice(0, 300)}"`
      );
    }
    if (params.workingMemory.lastCommandOutput) {
      workingMemLines.push(
        `- Output PowerShell terakhir:
${params.workingMemory.lastCommandOutput.slice(0, 900)}`
      );
    }

    const localCtx =
      params.context && (localModel(provider, this.config.customBaseUrl) || Boolean(this.config.shareProfileWithCloud))
        ? params.context.trim()
        : '';

    const sections: string[] = [
      ...(localCtx ? [localCtx, ''] : []),
      `PERINTAH PENGGUNA: ${params.prompt}`,
      `LANGKAH: ${params.step} dari ${params.maxSteps}`,
      `TARGET AKTIF: ${params.observation.targetLabel} (mode: ${params.observation.targetKind})`,
      `KONTEKS APLIKASI FOREGROUND (Tier 0): ${params.observation.activeAppContext} [digest:${params.observation.visualFingerprint.digest}]`,
    ];

    if (params.observation.cursor) {
      const c = params.observation.cursor;
      sections.push(
        `POSISI KURSOR LIVE: (${c.x}, ${c.y}) px | normalisasi (${c.normX}, ${c.normY})/1000 pada layar ${c.screenWidth}x${c.screenHeight}${
          c.hoveredElement ? ` | Di atas elemen: ${c.hoveredElement}` : ''
        }`
      );
    }

    if (params.observation.popups && params.observation.popups.length > 0) {
      const popupLines: string[] = [
        '⚠️ POPUP / DIALOG / NOTIFIKASI WINDOWS TERDETEKSI (PRIORITAS TINGGI — BACA SEBELUM KLIK!):',
      ];
      for (const pop of params.observation.popups.slice(0, 3)) {
        const kindLabel =
          pop.kind === 'modal_dialog'
            ? 'DIALOG MODAL (MEMBLOKIR JENDELA)'
            : pop.kind === 'toast_notification'
            ? 'NOTIFIKASI TOAST WINDOWS'
            : 'POPUP JENDELA';
        popupLines.push(
          `- [${kindLabel}] "${pop.title}" (${pop.processName || 'Windows'})`
        );
        if (pop.messageText) {
          popupLines.push(`  Isi Pesan: ${pop.messageText.slice(0, 420)}`);
        }
        if (pop.buttons.length > 0) {
          const btns = pop.buttons
            .slice(0, 8)
            .map(
              (b) =>
                `[${b.id}] ${b.controlType} "${b.name}" @(${Math.round((b.normX + b.normW / 2) * 1000)}, ${Math.round((b.normY + b.normH / 2) * 1000)})`
            )
            .join(' | ');
          popupLines.push(`  Tombol Interaktif: ${btns}`);
        }
      }
      popupLines.push(
        '  INSTRUKSI POPUP: Jika ada DIALOG MODAL di atas, jangan klik area di belakangnya! Tangani popup terlebih dahulu via `element_id: "popup-N"` atau `press_key` (`Enter`/`Escape`), atau panggil `ask_user` jika pesan meminta keputusan/peringatan penting.'
      );
      sections.push('', ...popupLines);
    }

    sections.push('', doctrineBlock);

    if (params.dailyBlueprint?.promptBlock) {
      sections.push('', params.dailyBlueprint.promptBlock);
    }

    if (params.multiAgentSession) {
      sections.push('', buildMultiAgentPromptBlock(params.multiAgentSession));
    }

    if (params.empiricalStrategyBlock) {
      sections.push('', params.empiricalStrategyBlock);
    }

    if (params.cognitiveContext?.promptBlock) {
      sections.push('', params.cognitiveContext.promptBlock);
    }

    if (params.observation.domPromptBlock) {
      sections.push('', params.observation.domPromptBlock);
    }

    if (params.retrievedMemory.promptBlock) {
      sections.push('', params.retrievedMemory.promptBlock);
    }

    if (
      this.config.turboMode ||
      this.config.autoApprovePowerShell ||
      this.config.autoApproveConfirmations
    ) {
      const autoLines: string[] = ['MODE EKSEKUSI & PERSETUJUAN OTOMATIS (AKTIF):'];
      if (this.config.turboMode) {
        autoLines.push(
          '- MODE TURBO AKTIF: Utamakan jalur tercepat (run_command PowerShell, dom_action, batch_actions) dan langsung eksekusi tanpa jeda konfirmasi rutin.'
        );
      }
      if (this.config.turboMode || this.config.autoApprovePowerShell) {
        autoLines.push(
          '- Auto-Approve PowerShell AKTIF: Perintah PowerShell non-destruktif (rapikan/pindah file, npm/build, ffmpeg, arsip ZIP, dll.) disetujui otomatis oleh pengguna. Langsung eksekusi via run_command tanpa memanggil ask_user (perintah destruktif fatal tetap diblokir Zero-Trust).'
        );
      }
      if (this.config.turboMode || this.config.autoApproveConfirmations) {
        autoLines.push(
          '- Auto-Approve Konfirmasi Rutin AKTIF: Jangan panggil ask_user untuk konfirmasi rutin (klik, pindah file, jalankan skrip/build, baca clipboard, tutup jendela). HANYA panggil ask_user untuk CAPTCHA, login/2FA/password, pembayaran/transaksi finansial, atau penghapusan permanen data penting.'
        );
      }
      sections.push('', ...autoLines);
    }

    sections.push('', 'MEMORI KERJA (Tier 1):', ...workingMemLines);

    if (params.blockedOnCurrentScreen.length > 0) {
      sections.push(
        '',
        'AKSI DIBLOKIR LOOP GUARD PADA LAYAR INI (DILARANG KERAS DIULANG!):',
        ...params.blockedOnCurrentScreen
      );
    }

    if (params.loopIntervention) {
      sections.push(
        '',
        `!!! INTERVENSI LOOP GUARD WAJIB !!!\n${params.loopIntervention}\nWAJIB pilih strategi yang BERBEDA TOTAL dari aksi yang diblokir!`
      );
    }

    sections.push(
      '',
      'JENDELA WINDOWS YANG SEDANG TERBUKA:',
      winSummary,
      '',
      'ELEMEN UI TERDETEKSI (utamakan element_id + x,y):',
      uiSummary,
      '',
      'RIWAYAT LANGKAH TERBARU (Rolling Context + Post-Action Verification):',
      params.historyText || '(Belum ada aksi sebelumnya.)'
    );

    if (params.deliberationBlock) {
      sections.push('', params.deliberationBlock);
    }

    if (params.extraUserNote) {
      sections.push('', `CATATAN TAMBAHAN PENGGUNA: ${params.extraUserNote}`);
    }

    sections.push(
      '',
      'Evaluasi apakah langkah sebelumnya mengubah layar, lalu kembalikan HANYA SATU objek JSON aksi berikutnya (isi thought, subgoal, reflection, strategy, action, dan lesson_learned jika ada trik baru).'
    );

    const userPrompt = sections.join('\n');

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
          temperature: typeof params.temperatureOverride === 'number' ? params.temperatureOverride : (params.loopIntervention ? 0.35 : 0.2),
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
        temperature: typeof params.temperatureOverride === 'number' ? params.temperatureOverride : (params.loopIntervention ? 0.35 : 0.2),
        max_tokens: 640,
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

  private compressJpegBase64ForVision(
    jpegBase64: string,
    contextTag: string
  ): {
    jpegBase64: string;
    thumbnailDataUrl: string;
    visualFingerprint: VisualFingerprint;
  } {
    const img = nativeImage.createFromBuffer(Buffer.from(jpegBase64, 'base64'));
    if (img.isEmpty()) {
      return {
        jpegBase64,
        thumbnailDataUrl: `data:image/jpeg;base64,${jpegBase64}`,
        visualFingerprint: computeFallbackVisualFingerprint(jpegBase64, contextTag),
      };
    }
    const thumb = img.resize({ width: 320, quality: 'good' }).toJPEG(58);
    let visualFingerprint: VisualFingerprint;
    try {
      const small = img.resize({ width: 16, height: 16, quality: 'good' });
      const bitmap = typeof small.toBitmap === 'function' ? small.toBitmap() : null;
      visualFingerprint =
        bitmap && bitmap.length >= 256 * 4
          ? computeVisualFingerprintFromBitmap(bitmap, contextTag)
          : computeFallbackVisualFingerprint(jpegBase64, contextTag);
    } catch {
      visualFingerprint = computeFallbackVisualFingerprint(jpegBase64, contextTag);
    }
    return {
      jpegBase64,
      thumbnailDataUrl: `data:image/jpeg;base64,${thumb.toString('base64')}`,
      visualFingerprint,
    };
  }

  private compressPngBase64ToJpeg(
    pngBase64: string,
    contextTag: string
  ): {
    jpegBase64: string;
    thumbnailDataUrl: string;
    visualFingerprint: VisualFingerprint;
  } {
    const img = nativeImage.createFromBuffer(Buffer.from(pngBase64, 'base64'));
    if (img.isEmpty()) {
      return {
        jpegBase64: pngBase64,
        thumbnailDataUrl: `data:image/png;base64,${pngBase64}`,
        visualFingerprint: computeFallbackVisualFingerprint(pngBase64, contextTag),
      };
    }
    const size = img.getSize();
    const resized =
      size.width > 1280
        ? img.resize({ width: 1280, quality: 'good' })
        : img;
    const jpegBuf = resized.toJPEG(74);
    const thumb = img.resize({ width: 320, quality: 'good' }).toJPEG(58);
    let visualFingerprint: VisualFingerprint;
    try {
      const small = img.resize({ width: 16, height: 16, quality: 'good' });
      const bitmap = typeof small.toBitmap === 'function' ? small.toBitmap() : null;
      visualFingerprint =
        bitmap && bitmap.length >= 256 * 4
          ? computeVisualFingerprintFromBitmap(bitmap, contextTag)
          : computeFallbackVisualFingerprint(jpegBuf.toString('base64'), contextTag);
    } catch {
      visualFingerprint = computeFallbackVisualFingerprint(jpegBuf.toString('base64'), contextTag);
    }
    return {
      jpegBase64: jpegBuf.toString('base64'),
      thumbnailDataUrl: `data:image/jpeg;base64,${thumb.toString('base64')}`,
      visualFingerprint,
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
    const observeStarted = Date.now();

    if (target.kind === 'webcontents' && typeof target.webContentsId === 'number') {
      const wc = webContents.fromId(target.webContentsId);
      if (wc && !wc.isDestroyed()) {
        const [image, openWindows, cursor] = await Promise.all([
          wc.capturePage(),
          this.host.controller.listWindows({ includeThumbnails: false }).catch(() => []),
          typeof this.host.controller.getCursorState === 'function'
            ? this.host.controller.getCursorState().catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!image.isEmpty()) {
          const size = image.getSize();
          const resized = size.width > 1280 ? image.resize({ width: 1280, quality: 'good' }) : image;
          const jpegBase64 = resized.toJPEG(74).toString('base64');
          const thumb = image.resize({ width: 320, quality: 'good' }).toJPEG(58).toString('base64');
          const activeAppContext = `Tab Web: ${wc.getTitle() || wc.getURL()}`;
          const domInspect = await inspectWebContentsDom(wc, 45);
          let visualFingerprint: VisualFingerprint;
          try {
            const small = image.resize({ width: 16, height: 16, quality: 'good' });
            const bitmap = typeof small.toBitmap === 'function' ? small.toBitmap() : null;
            visualFingerprint =
              bitmap && bitmap.length >= 256 * 4
                ? computeVisualFingerprintFromBitmap(bitmap, activeAppContext)
                : computeFallbackVisualFingerprint(jpegBase64, activeAppContext);
          } catch {
            visualFingerprint = computeFallbackVisualFingerprint(jpegBase64, activeAppContext);
          }
          return {
            jpegBase64,
            thumbnailDataUrl: `data:image/jpeg;base64,${thumb}`,
            targetLabel: activeAppContext,
            targetKind: 'webcontents',
            activeAppContext,
            visualFingerprint,
            uiElements: [],
            openWindows,
            domPromptBlock: domInspect.promptBlock,
            cursor: cursor ?? undefined,
            popups: [],
            captureMs: Math.max(1, Date.now() - observeStarted),
          };
        }
      }
    }

    // ── Single-Roundtrip Fast Path (Direct JPEG + Live Cursor + Windows Popups + UIA) ──
    if (typeof this.host.controller.observeDesktopFast === 'function') {
      const wantWidth = this.config.fastMode !== false || this.config.turboMode ? 1024 : 1280;
      const wantQuality = this.config.fastMode !== false || this.config.turboMode ? 70 : 78;
      let fast: Awaited<ReturnType<DesktopController['observeDesktopFast']>> = null;
      await this.host.beforeScreenCapture?.();
      try {
        fast = await this.host.controller.observeDesktopFast({
          targetHwnd: target.kind === 'window' ? target.hwnd : undefined,
          maxWidth: wantWidth,
          quality: wantQuality,
          maxNodes: 75,
        });
      } finally {
        this.host.afterScreenCapture?.();
      }
      if (fast && fast.jpegBase64) {
        const matchedWin =
          target.kind === 'window' && target.hwnd
            ? fast.openWindows.find((w) => w.hwnd === target.hwnd)
            : undefined;
        const activeWin =
          fast.foreground &&
          fast.foreground.pid !== process.pid &&
          fast.foreground.bounds.width >= 60 &&
          fast.foreground.bounds.height >= 40
            ? fast.foreground
            : null;
        const activeAppContext =
          !fast.capturedFullScreen && matchedWin
            ? `${matchedWin.processName || 'App'} — ${matchedWin.title}`
            : activeWin
            ? `${activeWin.processName || 'Windows'} — ${activeWin.title || 'Aktif'}`
            : matchedWin
            ? `${matchedWin.processName || 'App'} — ${matchedWin.title}`
            : 'Layar Penuh Windows';

        const popupSuffix =
          fast.popups.length > 0 ? `|popups:${fast.popups.map((p) => p.title).join(',')}` : '';
        const { jpegBase64, thumbnailDataUrl, visualFingerprint } =
          this.compressJpegBase64ForVision(fast.jpegBase64, `${activeAppContext}${popupSuffix}`);

        const effectiveKind: ActiveTarget['kind'] = fast.capturedFullScreen ? 'screen' : 'window';
        const targetLabel =
          effectiveKind === 'window'
            ? activeAppContext
            : activeWin
            ? `Layar Penuh (${activeWin.processName || activeWin.title})`
            : 'Layar Penuh Windows';

        return {
          jpegBase64,
          thumbnailDataUrl,
          targetLabel,
          targetKind: effectiveKind,
          activeAppContext,
          visualFingerprint,
          uiElements: fast.uiElements,
          openWindows: fast.openWindows,
          cursor: fast.cursor ?? undefined,
          popups: fast.popups,
          captureMs: Math.max(1, Date.now() - observeStarted),
        };
      }
    }

    // ── Legacy / Mocked Fallback Path (preserves compatibility with lightweight test harnesses) ──
    const [openWindows, fgWin, cursor] = await Promise.all([
      this.host.controller.listWindows({ includeThumbnails: false }).catch(() => []),
      typeof this.host.controller.getForegroundWindow === 'function'
        ? this.host.controller.getForegroundWindow().catch(() => null)
        : Promise.resolve(null),
      typeof this.host.controller.getCursorState === 'function'
        ? this.host.controller.getCursorState().catch(() => null)
        : Promise.resolve(null),
    ]);

    if (target.kind === 'window' && target.hwnd) {
      const liveWin = openWindows.find((w) => w.hwnd === target.hwnd);
      if (liveWin) {
        if (liveWin.isMinimized) {
          await this.host.controller.controlWindow(target.hwnd, 'restore-silent', liveWin.title);
          await sleep(80);
        }
        const [pngBase64, uiElements] = await Promise.all([
          this.host.controller.captureWindowPngBase64(target.hwnd, 1024),
          this.host.controller.inspectUiElements(target.hwnd, 80),
        ]);
        if (pngBase64) {
          const activeAppContext = `${liveWin.processName || 'App'} — ${liveWin.title}`;
          const { jpegBase64, thumbnailDataUrl, visualFingerprint } =
            this.compressPngBase64ToJpeg(pngBase64, activeAppContext);
          return {
            jpegBase64,
            thumbnailDataUrl,
            targetLabel: activeAppContext,
            targetKind: 'window',
            activeAppContext,
            visualFingerprint,
            uiElements,
            openWindows,
            cursor: cursor ?? undefined,
            popups: [],
            captureMs: Math.max(1, Date.now() - observeStarted),
          };
        }
      }
    }

    // Full screen capture + active foreground window UIA projection (Tier 0 Sensory State)
    let screenPng: string | null = null;
    await this.host.beforeScreenCapture?.();
    try {
      screenPng = await this.host.controller.captureScreenPngBase64(1024);
    } finally {
      this.host.afterScreenCapture?.();
    }
    if (!screenPng) {
      throw new Error(
        'Tidak dapat mengambil tangkapan layar target. Pastikan jendela tidak diminimize atau izin tangkapan layar aktif.'
      );
    }

    const activeWin =
      fgWin && fgWin.pid !== process.pid && fgWin.bounds.width >= 80 && fgWin.bounds.height >= 60
        ? fgWin
        : null;

    let projectedUi: DesktopUiElementInfo[] = [];
    if (activeWin && typeof this.host.controller.inspectUiElements === 'function') {
      const rawUi = await this.host.controller.inspectUiElements(activeWin.hwnd, 75).catch(() => []);
      const sw = Math.max(1, activeWin.screenWidth);
      const sh = Math.max(1, activeWin.screenHeight);
      const b = activeWin.bounds;
      projectedUi = rawUi
        .map((el) => {
          const sx = (b.x + el.normX * b.width) / sw;
          const sy = (b.y + el.normY * b.height) / sh;
          const sxw = (el.normW * b.width) / sw;
          const syh = (el.normH * b.height) / sh;
          return {
            ...el,
            normX: Math.max(0, Math.min(1, sx)),
            normY: Math.max(0, Math.min(1, sy)),
            normW: Math.max(0.005, Math.min(1, sxw)),
            normH: Math.max(0.005, Math.min(1, syh)),
          };
        })
        .filter((el) => el.normX < 0.995 && el.normY < 0.995);
    }

    const activeAppContext = activeWin
      ? `${activeWin.processName || 'Windows'} — ${activeWin.title || 'Aktif'}`
      : 'Layar Penuh Windows';

    const { jpegBase64, thumbnailDataUrl, visualFingerprint } =
      this.compressPngBase64ToJpeg(screenPng, activeAppContext);
    return {
      jpegBase64,
      thumbnailDataUrl,
      targetLabel: activeWin ? `Layar Penuh (${activeWin.processName || activeWin.title})` : 'Layar Penuh Windows',
      targetKind: 'screen',
      activeAppContext,
      visualFingerprint,
      uiElements: projectedUi,
      openWindows,
      cursor: cursor ?? undefined,
      popups: [],
      captureMs: Math.max(1, Date.now() - observeStarted),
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
    signal: AbortSignal,
    wm?: WorkingMemoryState,
    uiElements: DesktopUiElementInfo[] = [],
    popups: DesktopPopupNotice[] = [],
    forceScreenCoords = false
  ): Promise<{ note: string; nextTarget: ActiveTarget }> {
    if (action.action === 'dom_action') {
      if (target.kind !== 'webcontents' || !target.webContentsId) {
        return {
          nextTarget: target,
          note: 'dom_action hanya berlaku pada tab browser aktif (WebContents). Gunakan klik UIA atau shortcut untuk aplikasi desktop.',
        };
      }
      const wc = webContents.fromId(target.webContentsId);
      if (!wc || wc.isDestroyed()) {
        return { nextTarget: target, note: 'Tab WebContents sudah tidak aktif.' };
      }
      const domRes = await executeWebContentsDomAction(wc, {
        op: action.dom_op ?? 'click',
        domId: action.dom_id,
        selector: action.dom_selector,
        text: action.text,
      });
      if (domRes.extractedText && wm) {
        wm.lastClipboardPreview = domRes.extractedText.slice(0, 600);
      }
      return { nextTarget: target, note: domRes.message };
    }

    if (action.action === 'learn_skill') {
      const name = action.skill_name || action.subgoal || 'Skill Windows Baru';
      const proc = action.skill_steps?.join(' -> ') || action.lesson_learned || action.thought;
      await this.memory.teachSkill({
        appContext: target.label || 'Windows',
        intent: name,
        procedureSummary: proc,
        lesson: action.lesson_learned || action.thought,
        strategy: action.strategy || 'self_learned',
      });
      return { note: `Skill baru dipelajari & disimpan: "${name}"`, nextTarget: target };
    }

    if (action.action === 'clipboard_read') {
      const clip = await this.host.controller.getClipboardText();
      const safe = scrubSensitiveText(clip).slice(0, 1200);
      if (wm) {
        wm.lastClipboardPreview = safe || '(clipboard kosong)';
      }
      return {
        note: safe ? `Clipboard terbaca (${safe.length} karakter)` : 'Clipboard saat ini kosong.',
        nextTarget: target,
      };
    }

    if (action.action === 'clipboard_write' && typeof action.text === 'string') {
      const res = await this.host.controller.setClipboardText(action.text);
      if (!res.ok) {
        throw new Error(res.error ?? 'Gagal menyalin ke clipboard.');
      }
      if (wm) {
        wm.lastClipboardPreview = scrubSensitiveText(action.text).slice(0, 400);
      }
      return { note: `Teks (${action.text.length} karakter) disalin ke Clipboard.`, nextTarget: target };
    }

    if (action.action === 'run_command' && action.command) {
      const safety = classifyPowerShellSafety(action.command);
      if (safety.level === 'blocked') {
        throw new Error(`Perintah diblokir Zero-Trust: ${safety.reason}`);
      }
      const psTimeoutMs = this.config.turboMode || this.config.autoApprovePowerShell ? 12000 : 6500;
      const res = await this.host.controller.runPowerShellCommand(action.command, psTimeoutMs);
      const out = scrubSensitiveText(res.stdout || res.stderr || '(tidak ada output)').slice(0, 1500);
      if (wm) {
        wm.lastCommandOutput = out;
      }
      if (!res.ok) {
        return { note: `PowerShell exit ${res.exitCode}: ${out.slice(0, 180)}`, nextTarget: target };
      }
      return { note: `PowerShell sukses: ${out.slice(0, 180)}`, nextTarget: target };
    }

    if (action.action === 'window_control' && action.window_action) {
      const mapAct: Record<string, Parameters<DesktopController['controlWindow']>[1]> = {
        maximize: 'maximize',
        minimize: 'minimize',
        restore: 'restore',
        snap_left: 'snap-left',
        snap_right: 'snap-right',
        close: 'close',
      };
      const winAct = mapAct[action.window_action] ?? 'maximize';
      let hwnd = target.kind === 'window' ? target.hwnd : undefined;
      if (!hwnd && typeof this.host.controller.getForegroundWindow === 'function') {
        const fg = await this.host.controller.getForegroundWindow().catch(() => null);
        if (fg && fg.pid !== process.pid) hwnd = fg.hwnd;
      }
      if (!hwnd) {
        throw new Error('Tidak ada jendela Windows aktif yang dapat dikontrol.');
      }
      const res = await this.host.controller.controlWindow(hwnd, winAct, target.label);
      if (!res.ok) {
        throw new Error(res.error ?? `Gagal menjalankan kontrol jendela: ${action.window_action}`);
      }
      return { note: `Jendela diatur: ${action.window_action}`, nextTarget: target };
    }

    if (action.action === 'batch_actions' && Array.isArray(action.actions) && action.actions.length > 0) {
      const notes: string[] = [];
      let curTarget = target;
      for (const micro of action.actions.slice(0, 4)) {
        if (signal.aborted) break;
        const synthetic: CursorAgentAction = {
          thought: action.thought,
          action: micro.action,
          element_id: micro.element_id,
          x: micro.x,
          y: micro.y,
          text: micro.text,
          key: micro.key,
          ctrl: micro.ctrl,
          alt: micro.alt,
          shift: micro.shift,
          meta: micro.meta,
          wait_ms: micro.wait_ms,
        };
        const resolvedMicro = this.resolveElementIdCoordinates(synthetic, uiElements, popups);
        const subRes = await this.executeAction(
          resolvedMicro,
          curTarget,
          signal,
          wm,
          uiElements,
          popups,
          forceScreenCoords
        );
        curTarget = subRes.nextTarget;
        notes.push(subRes.note);
        await sleep(micro.action === 'wait' ? 20 : this.config.turboMode ? 35 : 85, signal);
      }
      return { note: `Batch selesai: ${notes.join(' → ')}`, nextTarget: curTarget };
    }
    if (action.action === 'wait') {
      const ms = action.wait_ms ?? 1000;
      await sleep(ms, signal);
      return { note: `Menunggu ${ms} ms`, nextTarget: target };
    }

    if (action.action === 'open_url' && action.url) {
      if (/^https?:\/\//i.test(action.url)) {
        await shell.openExternal(action.url);
      }
      await sleep(this.config.turboMode ? 800 : 1400, signal);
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
        await sleep(this.config.turboMode ? 120 : 220, signal);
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
      await sleep(this.config.turboMode ? 120 : 250, signal);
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
    const isPopupButtonAction = Boolean(
      action.element_id && action.element_id.toLowerCase().startsWith('popup-')
    );
    const useScreenDispatch = forceScreenCoords || isPopupButtonAction;

    if (!useScreenDispatch && target.kind === 'webcontents' && typeof target.webContentsId === 'number') {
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
        steps: 10,
      };
    } else if (action.action === 'scroll') {
      const ticks = action.amount ?? 3;
      const deltaY = action.direction === 'up' ? -120 : 120;
      for (let t = 0; t < ticks; t += 1) {
        const ev = { kind: 'wheel' as const, normX, normY, deltaY };
        const res =
          !useScreenDispatch && target.kind === 'window' && target.hwnd
            ? await this.host.controller.dispatchInput(target.hwnd, ev, this.config.keepHostVisible)
            : await this.host.controller.dispatchScreenInput(ev);
        if (!res.ok) {
          throw new Error(res.error ?? 'Gagal melakukan scroll.');
        }
        await sleep(40, signal);
      }
      return { note: `Scroll ${action.direction ?? 'down'} (${ticks}x)`, nextTarget: target };
    } else if (action.action === 'type_text' && action.text) {
      if (
        process.platform === 'win32' &&
        (action.text.length >= 45 || action.text.includes('\n')) &&
        typeof this.host.controller.setClipboardText === 'function'
      ) {
        const prevClip = await this.host.controller.getClipboardText().catch(() => '');
        const setRes = await this.host.controller.setClipboardText(action.text);
        if (setRes.ok) {
          const pasteEv = { kind: 'key' as const, key: 'v', ctrl: true, alt: false, shift: false, meta: false };
          const pasteRes =
            !useScreenDispatch && target.kind === 'window' && target.hwnd
              ? await this.host.controller.dispatchInput(target.hwnd, pasteEv, this.config.keepHostVisible)
              : await this.host.controller.dispatchScreenInput(pasteEv);
          await sleep(60, signal);
          if (prevClip) {
            void this.host.controller.setClipboardText(prevClip).catch(() => {});
          }
          if (pasteRes.ok) {
            return { note: `Fast-paste (${action.text.length} karakter)`, nextTarget: target };
          }
        }
      }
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
        !useScreenDispatch && target.kind === 'window' && target.hwnd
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

  private getKnowledgeDirs(): string[] {
    const bundledDir = path.resolve(__dirname, '..', 'knowledge');
    const userDir = path.join(app.getPath('userData'), 'knowledge');
    return [bundledDir, userDir];
  }

  async listKnowledgeFiles() {
    const disk = await loadAllDiskKnowledgeShards(this.getKnowledgeDirs(), true);
    return disk.files;
  }

  async saveKnowledgePlaybook(filename: string, content: string) {
    const userDir = path.join(app.getPath('userData'), 'knowledge');
    return saveCustomKnowledgePlaybook(userDir, filename, content);
  }

  async getCognitiveStats() {
    const knowledgeDir = path.join(app.getPath('userData'), 'knowledge');
    const disk = await loadAllDiskKnowledgeShards(this.getKnowledgeDirs());
    const snap = this.memory.getSnapshot();
    const stats = computeAgentEvolutionStats({
      builtinShardsCount: BUILTIN_KNOWLEDGE_SHARDS.length,
      externalShardsCount: disk.shards.length,
      externalDiskLines: disk.totalLines,
      learnedSkillsCount: snap.skills.length,
      learnedFactsCount: snap.facts?.length ?? 0,
      observedAnchorsCount: snap.anchors?.length ?? 0,
      totalRunsLearned: snap.totalRunsLearned,
    });
    return { ...stats, knowledgeDir };
  }

  async runSimulationBenchmark() {
    return runDailyTaskSimulationBenchmark();
  }

  async listAutomationRules() {
    await this.init();
    return this.initiativeManager?.listRules() ?? [];
  }

  async addAutomationRule(input: {
    name: string;
    triggerType: 'app_opened' | 'downloads_clutter' | 'high_memory_pressure' | 'repeated_workflow_detected' | 'error_pattern_detected';
    triggerValue: string;
    actionPrompt: string;
    targetMode?: CursorAgentTargetMode;
    autonomyMode?: 'suggest_first' | 'auto_safe_only';
    cooldownMinutes?: number;
  }) {
    await this.init();
    if (!this.initiativeManager) return { ok: false, error: 'Initiative Engine belum siap.' };
    const rule = await this.initiativeManager.addRule(input);
    return { ok: true, rule };
  }

  async toggleAutomationRule(id: string, enabled: boolean) {
    await this.init();
    const updated = await this.initiativeManager?.toggleRule(id, enabled);
    return { ok: Boolean(updated) };
  }

  async deleteAutomationRule(id: string) {
    await this.init();
    const ok = (await this.initiativeManager?.deleteRule(id)) ?? false;
    return { ok };
  }

  async scanProactiveInitiatives(openWindows: DesktopWindowInfo[] = []) {
    await this.init();
    if (!this.initiativeManager) return [];
    const telemetry = await collectLiveSystemTelemetry();
    const snap = this.memory.getSnapshot();
    return this.initiativeManager.evaluate({
      openWindows,
      ramUsedPct: telemetry.ramUsedPct,
      downloadsFileCount: telemetry.downloadsFileCount,
      learnedSkills: snap.skills,
      lastCompletedPrompt: this.state.status === 'completed' ? this.state.prompt : undefined,
      lastArchetype: this.state.activeArchetype,
    });
  }

  async exportPortableSkillBundleJson(): Promise<{
    json: string;
    skillsCount: number;
    factsCount: number;
    playbooksCount: number;
  }> {
    await this.init();
    const userKnowledgeDir = path.join(app.getPath('userData'), 'knowledge');
    const customPlaybooks: Array<{ filename: string; content: string }> = [];
    try {
      const entries = await fs.readdir(userKnowledgeDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          const content = await fs.readFile(path.join(userKnowledgeDir, entry.name), 'utf8');
          customPlaybooks.push({ filename: entry.name, content });
        }
      }
    } catch {
      // No custom knowledge directory yet
    }
    const bundle = this.memory.exportPortableBundle(customPlaybooks);
    return {
      json: JSON.stringify(bundle, null, 2),
      skillsCount: bundle.skills.length,
      factsCount: bundle.facts.length,
      playbooksCount: bundle.customPlaybooks.length,
    };
  }

  async importPortableSkillBundleJson(rawJson: string) {
    await this.init();
    const { result, playbooksToSave } = await this.memory.importPortableBundle(rawJson);
    if (!result.ok) {
      return result;
    }
    let savedPlaybooks = 0;
    for (const pb of playbooksToSave) {
      const saved = await this.saveKnowledgePlaybook(pb.filename, pb.content);
      if (saved.ok) savedPlaybooks += 1;
    }
    return {
      ...result,
      importedPlaybooks: savedPlaybooks,
    };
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
      const taught = parseTeachSkillMessage(prompt);
      if (taught.isTeach && taught.skillName && taught.procedure) {
        try {
          await this.memory.teachSkill({
            appContext: taught.appContext || 'Windows',
            intent: taught.skillName,
            procedureSummary: taught.procedure,
            lesson: `Diajarkan langsung oleh pengguna: ${taught.procedure}`,
          });
          this.state = {
            ...this.state,
            runId: null,
            status: 'completed',
            prompt,
            finalMessage: `Skill baru berhasil dipelajari & disimpan (${taught.appContext || 'Windows'}): "${taught.skillName}" → ${taught.procedure}`,
          };
          this.emitState();
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Gagal menyimpan skill baru.',
          };
        }
      }

      const remembered = parseRememberFactMessage(prompt);
      if (remembered.isRemember && remembered.fact) {
        await this.memory.rememberFact({
          topic: remembered.topic || 'Fakta Pengguna',
          fact: remembered.fact,
          appContext: 'Windows',
          source: 'user',
        });
        this.state = {
          ...this.state,
          runId: null,
          status: 'completed',
          prompt,
          finalMessage: `Fakta berhasil disimpan ke Memori Semantik (Tier 4): "${remembered.fact}"`,
        };
        this.emitState();
        return { ok: true };
      }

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

  private resolveElementIdCoordinates(
    action: CursorAgentAction,
    uiElements: DesktopUiElementInfo[],
    popups: DesktopPopupNotice[] = []
  ): CursorAgentAction {
    if (!action.element_id) {
      return action;
    }
    const popupButtons = popups.flatMap((p) => p.buttons);
    const idLower = action.element_id.toLowerCase();

    // Exact popup button match (always screen-normalized 0..1 top-left + size)
    const popupEl = popupButtons.find((b) => b.id.toLowerCase() === idLower);
    if (popupEl) {
      return {
        ...action,
        x: clamp1000((popupEl.normX + popupEl.normW / 2) * 1000),
        y: clamp1000((popupEl.normY + popupEl.normH / 2) * 1000),
      };
    }

    const combinedPool = popupButtons.length > 0 ? [...popupButtons, ...uiElements] : uiElements;
    if (combinedPool.length === 0) {
      return action;
    }
    const som = buildSetOfMarkIndex(uiElements, 80);
    const markMatch = resolveSetOfMarkTarget(som.marks, action.element_id);
    if (markMatch) {
      return { ...action, x: markMatch.centerX, y: markMatch.centerY };
    }
    const targetEl = uiElements.find((el) => el.id.toLowerCase() === idLower);
    if (!targetEl) {
      const healed = healStaleUiTarget(action, combinedPool);
      if (healed) {
        return {
          ...action,
          element_id: healed.elementId,
          x: healed.x,
          y: healed.y,
        };
      }
      return action;
    }
    const cx = clamp1000((targetEl.normX + targetEl.normW / 2) * 1000);
    const cy = clamp1000((targetEl.normY + targetEl.normH / 2) * 1000);
    return {
      ...action,
      x: cx,
      y: cy,
    };
  }

  private syncWorkingMemoryToState(
    wm: WorkingMemoryState,
    hintsCount: number,
    activeSkills?: string[],
    activeArchetype?: string
  ): void {
    this.state.currentSubgoal = wm.currentSubgoal;
    this.state.completedMilestones = [...wm.completedMilestones];
    this.state.crossAppVars = { ...wm.crossAppVars };
    this.state.loopGuardWarnings = wm.loopGuardWarnings;
    this.state.activeMemoryHintsCount = hintsCount;
    this.state.taskPlan = [...wm.taskPlan];
    if (activeSkills) {
      this.state.activeSkills = activeSkills;
    }
    if (activeArchetype) {
      this.state.activeArchetype = activeArchetype;
    }
    this.state.lastClipboardPreview = wm.lastClipboardPreview;
    this.state.lastCommandOutput = wm.lastCommandOutput;
  }

  private async runLoop(
    runId: string,
    request: CursorAgentRunRequest,
    signal: AbortSignal
  ): Promise<void> {
    let extraUserNote = '';
    let autoConfirmStreak = 0;
    const wm = createWorkingMemory(runId);
    const memParams = this.memory.getParameters();
    let dailyBlueprint = analyzeDailyTaskIntent(request.prompt);
    const selfHealBudget = createSelfHealingBudget(6, 3);
    this.state.selfHealsCount = 0;
    this.state.lastSelfHealNote = undefined;
    const multiAgentSession = createMultiAgentPlan(request.prompt, dailyBlueprint);
    this.state.multiAgentDag = multiAgentSession.nodes.map((n) => ({
      id: n.id,
      title: n.title,
      status: n.status,
      preferredTool: n.preferredTool,
    }));
    this.state.criticVerdict = multiAgentSession.lastCriticVerdict;
    this.state.verifierScore = multiAgentSession.verifierScore;
    let reflexHits = 0;
    let totalStepMs = 0;
    let completedStepsTiming = 0;
    let sameAppStepCount = 0;
    this.state.reflexHits = 0;
    this.state.lastStepMs = undefined;
    this.state.avgStepMs = undefined;

    // ── System-0 Zero-Latency Reflex Fast-Path (0 LLM calls for deterministic Step 1) ──
    const reflex = evaluateZeroLatencyReflex(request.prompt, this.memory.getSnapshot().skills);
    if (reflex.matched && reflex.action && !this.config.requireApproval) {
      const reflexStart = Date.now();
      const summary = formatActionSummary(reflex.action);
      const stepEntry: CursorAgentStepLog = {
        id: `${runId}-reflex-1`,
        step: 1,
        timestamp: reflexStart,
        thought: reflex.action.thought,
        action: reflex.action,
        summary: `⚡ ${reflex.reflexName}: ${summary}`,
        status: 'pending',
        targetLabel: this.state.currentTargetLabel,
        strategy: reflex.action.strategy,
      };
      this.state.steps.push(stepEntry);
      this.state.stepCount = 1;
      this.emitState();

      try {
        const initialTarget = await this.resolveInitialTarget(request);
        const execResult = await this.executeAction(reflex.action, initialTarget, signal, wm, []);
        const elapsed = Math.max(1, Date.now() - reflexStart);
        reflexHits += 1;
        totalStepMs += elapsed;
        completedStepsTiming += 1;
        stepEntry.status = reflex.kind === 'direct_done' ? 'done' : 'executed';
        stepEntry.stateChanged = true;
        stepEntry.resultNote = `${execResult.note} (⚡ Reflex ${elapsed}ms)`;
        this.state.reflexHits = reflexHits;
        this.state.lastStepMs = elapsed;
        this.state.avgStepMs = Math.round(totalStepMs / completedStepsTiming);

        if (reflex.kind === 'direct_done') {
          this.state.finalMessage = reflex.completionMessage || execResult.note;
          this.setStatus('completed');
          return;
        }
        await sleep(computeAdaptiveSettleMs(reflex.action.action, this.config.stepDelayMs, this.config.fastMode !== false), signal);
      } catch {
        // Non-fatal: fall through seamlessly to normal vision+LLM loop
        stepEntry.status = 'error';
      }
    }
    let externalShards: KnowledgeShard[] = [];
    let externalDiskLines = 0;
    try {
      const loaded = await loadAllDiskKnowledgeShards(this.getKnowledgeDirs());
      externalShards = loaded.shards;
      externalDiskLines = loaded.totalLines;
    } catch {
      // Ignore optional external disk knowledge errors
    }
    if (wm.taskPlan.length === 0 && dailyBlueprint.goalPlan.length > 0) {
      wm.taskPlan = [...dailyBlueprint.goalPlan];
      wm.currentSubgoal = dailyBlueprint.goalPlan[0];
    }

    let prevObservation: ObservationSnapshot | null = null;
    let prevStepEntry: CursorAgentStepLog | null = null;
    let prevAction: CursorAgentAction | null = null;
    let lastRetrievedApp = '';
    let retrievedMemory: RetrievedMemoryContext = {
      skills: [],
      episodes: [],
      facts: [],
      anchors: [],
      activeBuiltinSkills: [],
      degradedWarnings: [],
      promptBlock: '',
      totalHints: 0,
    };
    let lastBlockedTrigger = '';

    try {
      let context = '';
      const used = new Set<string>();
      if (!request.incognito && (localModel(this.config.provider, this.config.customBaseUrl) || Boolean(this.config.shareProfileWithCloud))) {
        const profile = await readMemory(app.getPath('userData'));
        const learned = await this.learner.settings();
        context = [memoryContext(profile, request.prompt), learnedContext(learned)].join('\n');
      }
      if (signal.aborted || this.activeRunId !== runId) return;
      let target = await this.resolveInitialTarget(request);
      this.state.currentTargetLabel = target.label;
      this.syncWorkingMemoryToState(wm, 0, undefined, dailyBlueprint.domainLabel);
      this.emitState();

      for (let step = 1; step <= this.config.maxSteps; step += 1) {
        if (signal.aborted || this.activeRunId !== runId) {
          return;
        }

        const rawObs = await this.observeTarget(target);
        const activeAppContext =
          rawObs.activeAppContext || rawObs.targetLabel || 'Layar Penuh Windows';
        const observation: ObservationSnapshot = {
          ...rawObs,
          activeAppContext,
          visualFingerprint:
            rawObs.visualFingerprint ??
            computeFallbackVisualFingerprint(rawObs.jpegBase64 ?? '', activeAppContext),
        };

        // ── Post-Action Verification for previous step (MEMORY.md Law #4) ──
        if (prevObservation && prevStepEntry && prevAction && prevStepEntry.status === 'executed') {
          const visualDiff = computeVisualDiff(
            prevObservation.visualFingerprint,
            observation.visualFingerprint,
            memParams.visualChangeThresholdPct
          );
          const appChanged =
            prevObservation.activeAppContext.toLowerCase() !==
            observation.activeAppContext.toLowerCase();
          const uiCountChanged =
            Math.abs(prevObservation.uiElements.length - observation.uiElements.length) >= 3;
          const prevPopupSig = (prevObservation.popups ?? [])
            .map((p) => `${p.hwnd}:${p.title}:${p.buttons.length}`)
            .join('|');
          const nextPopupSig = (observation.popups ?? [])
            .map((p) => `${p.hwnd}:${p.title}:${p.buttons.length}`)
            .join('|');
          const popupChanged = prevPopupSig !== nextPopupSig;
          const extractFocusedValues = (els: DesktopUiElementInfo[]) =>
            els
              .filter((e) => e.hasKeyboardFocus || e.controlType === 'Edit' || e.controlType === 'Document')
              .map((e) => `${e.id}:${e.value ?? ''}`)
              .join('|');
          const focusedValueChanged =
            extractFocusedValues(prevObservation.uiElements) !==
            extractFocusedValues(observation.uiElements);

          const typeTextVerified =
            prevAction.action === 'type_text' &&
            (focusedValueChanged || visualDiff.diffPct >= 0.35);

          const stateChanged =
            visualDiff.changed ||
            appChanged ||
            uiCountChanged ||
            popupChanged ||
            focusedValueChanged ||
            typeTextVerified ||
            prevAction.action === 'clipboard_read' ||
            prevAction.action === 'clipboard_write' ||
            prevAction.action === 'run_command' ||
            prevAction.action === 'learn_skill';

          prevStepEntry.stateChanged = stateChanged;
          if (!request.incognito && prevObservation) {
            void this.semanticCache?.recordOutcome({
              appContext: prevObservation.activeAppContext,
              visualDigest: prevObservation.visualFingerprint.digest,
              intent: request.prompt,
              action: prevAction,
              succeeded: stateChanged,
            });
            void this.strategyTracker?.recordOutcome(
              prevObservation.activeAppContext,
              prevAction.strategy,
              stateChanged
            );
          }
          const verReport = verifyPostActionAndAdvanceDag({
            session: multiAgentSession,
            action: prevAction,
            stateChanged,
            visualDiffPct: visualDiff.diffPct,
            commandSucceeded: prevStepEntry.status === 'executed',
          });
          this.state.verifierScore = verReport.verifierScore;
          this.state.multiAgentDag = multiAgentSession.nodes.map((n) => ({
            id: n.id,
            title: n.title,
            status: n.status,
            preferredTool: n.preferredTool,
          }));
          prevStepEntry.visualDiffPct = visualDiff.diffPct;
          const hadStuckBefore = wm.noChangeStreak > 0;

          recordLoopGuardOutcome(
            wm,
            prevObservation.visualFingerprint.digest,
            prevObservation.activeAppContext,
            prevAction,
            prevStepEntry.summary,
            stateChanged,
            visualDiff.diffPct
          );

          const verifyBadge = stateChanged
            ? `[TERVERIFIKASI: berubah Δ${visualDiff.diffPct}%]`
            : `[PERINGATAN: layar TIDAK BERUBAH Δ${visualDiff.diffPct}% — DILARANG ulang klik sama!]`;
          prevStepEntry.resultNote = prevStepEntry.resultNote
            ? `${prevStepEntry.resultNote} ${verifyBadge}`
            : verifyBadge;

          // Continuous Observation Learning: learn verified UIA anchors & patterns on EVERY successful step!
          if (!request.incognito && stateChanged) {
            const matchedEl = prevAction.element_id
              ? prevObservation.uiElements.find(
                  (el) => el.id.toLowerCase() === prevAction!.element_id!.toLowerCase()
                )
              : undefined;
            void this.memory.recordObservation({
              appContext: prevObservation.activeAppContext,
              action: prevAction,
              matchedElement: matchedEl,
              stateChanged,
              diffPct: visualDiff.diffPct,
            });
          }

          // If the agent was stuck and THIS new strategy actually changed the screen -> record Tier 2 Recovery Episode!
          if (hadStuckBefore && stateChanged) {
            void this.memory.recordEpisode({
              appContext: prevObservation.activeAppContext,
              intent: request.prompt,
              triggerEvent: lastBlockedTrigger || 'Aksi sebelumnya tidak mengubah layar',
              rootCause: prevAction.reflection || 'Koordinat klik sebelumnya tidak merespons',
              verifiedResolution: `${prevStepEntry.summary} (${prevAction.strategy || 'recovery'})`,
              verificationProof: `Layar berubah Δ${visualDiff.diffPct}% -> ${observation.activeAppContext}`,
            });
            lastBlockedTrigger = '';
          }
        }

        // ── Pre-Action Retrieval (MEMORY.md §9.1) when app changes or stuck ──
        if (
          step === 1 ||
          observation.activeAppContext !== lastRetrievedApp ||
          wm.noChangeStreak >= 1
        ) {
          dailyBlueprint = analyzeDailyTaskIntent(request.prompt, observation.activeAppContext);
          retrievedMemory = this.memory.retrieveForContext({
            appContext: observation.activeAppContext,
            intent: request.prompt,
            errorHint:
              wm.noChangeStreak >= 1
                ? `layar tidak berubah setelah ${prevStepEntry?.summary ?? 'aksi'}`
                : undefined,
            topK: 4,
          });
          sameAppStepCount = observation.activeAppContext === lastRetrievedApp ? sameAppStepCount + 1 : 0;
          lastRetrievedApp = observation.activeAppContext;
          for (const sk of retrievedMemory.skills) {
            wm.appliedSkillIds.add(sk.id);
          }
        }

        const popupTextForCaptcha = (observation.popups ?? [])
          .map((p) => `${p.title} ${p.messageText}`)
          .join(' ');
        const captchaCheck = detectCaptchaForHandoff(
          `${observation.targetLabel} ${observation.activeAppContext} ${popupTextForCaptcha}`
        );
        if (captchaCheck.detected && captchaCheck.reason) {
          this.state.status = 'waiting-user';
          this.state.pendingQuestion = captchaCheck.reason;
          this.emitState();
          const decision = await this.waitForUserDecision(signal);
          if (!decision.approved || signal.aborted || this.activeRunId !== runId) {
            return;
          }
          if (decision.userReply) {
            extraUserNote = decision.userReply;
          }
          this.state.status = 'running';
          this.state.pendingQuestion = undefined;
          this.emitState();
          continue;
        }
        this.state.currentTargetLabel = observation.targetLabel;
        this.state.stepCount = step;
        this.state.cursorPosition = observation.cursor;
        this.state.activePopups = (observation.popups ?? []).map((p) => ({
          title: p.title,
          kind: p.kind,
          messageText: p.messageText.slice(0, 180),
          buttonCount: p.buttons.length,
        }));
        this.state.lastCaptureMs = observation.captureMs;
        this.state.activeMemorySummary = `${context ? 'Profil+Memori' : 'MEMORY.md'} · ${retrievedMemory.skills.length} skill · ${retrievedMemory.facts.length} fakta · ${retrievedMemory.episodes.length} ep`;
        this.syncWorkingMemoryToState(wm, retrievedMemory.totalHints, retrievedMemory.activeBuiltinSkills, dailyBlueprint.domainLabel);
        this.emitState();

        // ── Rolling Context Window (MEMORY.md §4.3) ──
        const rollingWindow = Math.max(4, memParams.rollingContextSteps);
        const recentHistory = this.state.steps
          .slice(-rollingWindow)
          .map((s) => {
            const refl = s.reflection ? ` | Refleksi: ${s.reflection}` : '';
            return `${s.step}. [${s.strategy ?? 'gui'}] ${s.summary} [${s.status}]${
              s.resultNote ? ` -> ${s.resultNote}` : ''
            }${refl}`;
          })
          .join('\n');

        const digestBlockedMap = wm.blockedByDigest.get(observation.visualFingerprint.digest);
        const blockedOnCurrentScreen = digestBlockedMap
          ? Array.from(digestBlockedMap.values()).map((b) => `- ${b.summary} (${b.reason})`)
          : [];

        // ── Hard Anti-Repeat Intercept & Forced Strategy Pivot (MEMORY.md §4.4) ──
        let proposed: CursorAgentAction | null = null;
        let loopIntervention: string | undefined;
        let loopGuarded = false;

        const cognitiveContext = compileDynamicPromptContext({
          prompt: request.prompt,
          activeAppContext: observation.activeAppContext,
          provider: this.config.provider,
          step,
          noChangeStreak: wm.noChangeStreak,
          strategyFailureCount: wm.strategyFailureCount,
          recentSteps: this.state.steps.slice(-4),
          blueprint: dailyBlueprint,
          externalShards,
          isContinuationStep: step > 1 && sameAppStepCount >= 1,
        });
        const stepStartMs = Date.now();
        void getAdaptiveCaptureProfile({
          cognitiveMode: cognitiveContext.cognitiveMode,
          hasRichStructuredElements: observation.uiElements.length >= 6 || Boolean(observation.domPromptBlock),
          activeAppContext: observation.activeAppContext,
        });
        this.state.cognitiveMode = cognitiveContext.cognitiveMode;
        this.state.compiledShardsCount = cognitiveContext.selectedShards.length;
        this.state.knowledgeLinesIndexed = externalDiskLines;
        this.emitState();

        const empiricalStrategyBlock =
          this.strategyTracker?.buildEmpiricalPolicyBlock(observation.activeAppContext) || '';
        const activeConfiguredModel = this.getActiveModel(this.config);
        const ttcPlan = resolveTestTimeComputePlan({
          provider: this.config.provider,
          model: activeConfiguredModel,
          reasoningEffort: this.config.reasoningEffort ?? 'extra_high',
          lockConfiguredModel: this.config.lockConfiguredModel !== false,
          cognitiveMode: cognitiveContext.cognitiveMode,
          step,
          noChangeStreak: wm.noChangeStreak,
          replanCount: multiAgentSession.replanCount,
          hasPopup: (observation.popups?.length ?? 0) > 0,
        });
        const modelRoute = selectOptimalModelForStep({
          provider: this.config.provider,
          configuredModel: activeConfiguredModel,
          cognitiveMode: cognitiveContext.cognitiveMode,
          noChangeStreak: wm.noChangeStreak,
          replanCount: multiAgentSession.replanCount,
          lockConfiguredModel: ttcPlan.lockModel,
        });

        // ── System-0.5 Perceptual-Semantic Zero-LLM Replay (<15ms) ──
        if (!request.incognito && wm.noChangeStreak === 0 && this.semanticCache) {
          const replay = this.semanticCache.lookupVerifiedReplay({
            appContext: observation.activeAppContext,
            visualDigest: observation.visualFingerprint.digest,
            intent: request.prompt,
          });
          if (replay.hit && replay.entry) {
            proposed = {
              ...replay.entry.action,
              thought: `⚡ Semantic Replay (${Math.round(replay.similarity * 100)}% cocok, ${replay.entry.hits}x terverifikasi): ${replay.entry.action.thought}`,
            };
            reflexHits += 1;
            this.state.reflexHits = reflexHits;
          }
        }

        for (let attempt = 0; attempt < 3 && !proposed; attempt += 1) {
          let rawProposed: CursorAgentAction;
          try {
            if (ttcPlan.candidateCount > 1 && attempt === 0) {
              const rankedEmpirical = this.strategyTracker?.getRankedStrategies(observation.activeAppContext) ?? [];
              const topEmpiricalStrategy = rankedEmpirical[0]?.strategy;
              const lastEmpirical = rankedEmpirical[rankedEmpirical.length - 1];
              const avoidEmpiricalStrategy =
                lastEmpirical && lastEmpirical.winRatePct < 55 ? lastEmpirical.strategy : undefined;

              const settled = await Promise.allSettled(
                ttcPlan.candidates.map(async (spec) => {
                  const candidateAction = await this.requestNextActionFromModel({
                    prompt: request.prompt,
                    step,
                    maxSteps: this.config.maxSteps,
                    observation,
                    context,
                    historyText: recentHistory,
                    workingMemory: wm,
                    retrievedMemory,
                    dailyBlueprint,
                    cognitiveContext,
                    multiAgentSession,
                    empiricalStrategyBlock,
                    modelOverride: modelRoute.escalated ? modelRoute.model : undefined,
                    temperatureOverride: spec.temperature,
                    deliberationBlock: ttcPlan.enableDeepDeliberation
                      ? buildExtraHighDeliberationBlock(spec.lensInstruction)
                      : spec.lensInstruction,
                    blockedOnCurrentScreen,
                    loopIntervention,
                    extraUserNote: extraUserNote || undefined,
                    signal,
                  });
                  return scoreCandidateAction({
                    spec,
                    action: candidateAction,
                    uiElements: observation.uiElements,
                    multiAgentSession,
                    step,
                    noChangeStreak: wm.noChangeStreak,
                    recentSteps: this.state.steps.slice(-4),
                    blockedOnCurrentScreen,
                    topEmpiricalStrategy,
                    avoidEmpiricalStrategy,
                    activePopups: observation.popups,
                  });
                })
              );

              const scoredCandidates: ScoredCandidate[] = [];
              let firstRejectedErr: unknown = null;
              for (const res of settled) {
                if (res.status === 'fulfilled') {
                  scoredCandidates.push(res.value);
                } else if (!firstRejectedErr) {
                  firstRejectedErr = res.reason;
                }
              }
              if (scoredCandidates.length === 0) {
                throw firstRejectedErr ?? new Error('Semua kandidat Test-Time Compute gagal.');
              }

              const tournament = selectBestCandidateFromTournament(
                scoredCandidates,
                ttcPlan.minAcceptableScore
              );
              let bestCandidate = tournament.winner;
              this.state.ttcTelemetry = tournament.telemetryLabel;

              if (tournament.needsRefinement && ttcPlan.enableRefinementPass && !signal.aborted) {
                try {
                  const refinedAction = await this.requestNextActionFromModel({
                    prompt: request.prompt,
                    step,
                    maxSteps: this.config.maxSteps,
                    observation,
                    context,
                    historyText: recentHistory,
                    workingMemory: wm,
                    retrievedMemory,
                    dailyBlueprint,
                    cognitiveContext,
                    multiAgentSession,
                    empiricalStrategyBlock,
                    modelOverride: modelRoute.escalated ? modelRoute.model : undefined,
                    temperatureOverride: 0.14,
                    deliberationBlock: buildVerifierRefinementPrompt(bestCandidate),
                    blockedOnCurrentScreen,
                    loopIntervention,
                    extraUserNote: extraUserNote || undefined,
                    signal,
                  });
                  const refinedScored = scoreCandidateAction({
                    spec: {
                      id: 'c-refined',
                      lens: 'deterministic_cli',
                      temperature: 0.14,
                      lensInstruction: '',
                    },
                    action: refinedAction,
                    uiElements: observation.uiElements,
                    multiAgentSession,
                    step,
                    noChangeStreak: wm.noChangeStreak,
                    recentSteps: this.state.steps.slice(-4),
                    blockedOnCurrentScreen,
                    topEmpiricalStrategy,
                    avoidEmpiricalStrategy,
                    activePopups: observation.popups,
                  });
                  if (refinedScored.score >= bestCandidate.score) {
                    bestCandidate = refinedScored;
                    this.state.ttcTelemetry = `TTC Refined · Skor ${refinedScored.score}/100`;
                  }
                } catch {
                  // Keep tournament winner if refinement call fails
                }
              }
              rawProposed = bestCandidate.action;
            } else {
              this.state.ttcTelemetry = ttcPlan.enableDeepDeliberation ? ttcPlan.label : undefined;
              rawProposed = await this.requestNextActionFromModel({
                prompt: request.prompt,
                step,
                maxSteps: this.config.maxSteps,
                observation,
                context,
                historyText: recentHistory,
                workingMemory: wm,
                retrievedMemory,
                dailyBlueprint,
                cognitiveContext,
                multiAgentSession,
                empiricalStrategyBlock,
                modelOverride: modelRoute.escalated ? modelRoute.model : undefined,
                deliberationBlock: ttcPlan.enableDeepDeliberation
                  ? buildExtraHighDeliberationBlock()
                  : undefined,
                blockedOnCurrentScreen,
                loopIntervention,
                extraUserNote: attempt === 0 ? extraUserNote || undefined : undefined,
                signal,
              });
            }
          } catch (modelErr) {
            const heal = classifyAndPlanSelfHeal({
              error: modelErr,
              phase: 'model',
              budget: selfHealBudget,
            });
            if (!heal.recoverable || attempt >= 2) {
              throw modelErr;
            }
            this.state.selfHealsCount = selfHealBudget.totalHeals;
            this.state.lastSelfHealNote = heal.summary;
            loopIntervention = heal.correctivePrompt;
            this.emitState();
            if (heal.backoffMs > 0) {
              await sleep(heal.backoffMs, signal);
            }
            continue;
          }

          if (signal.aborted || this.activeRunId !== runId) {
            return;
          }

          const resolved = this.resolveElementIdCoordinates(
            rawProposed,
            observation.uiElements,
            observation.popups ?? []
          );
          const criticVerdict = critiqueProposedAction({
            action: rawProposed,
            session: multiAgentSession,
            step,
            noChangeStreak: wm.noChangeStreak,
            recentSteps: this.state.steps.slice(-4),
            activePopups: observation.popups,
          });
          multiAgentSession.lastCriticVerdict = criticVerdict.reason;
          this.state.criticVerdict = criticVerdict.reason;
          if (!criticVerdict.approved && attempt < 2) {
            multiAgentSession.criticInterventions += 1;
            wm.loopGuardWarnings += 1;
            loopIntervention = `${criticVerdict.reason} ${criticVerdict.suggestedCorrection ?? ''}`.trim();
            loopGuarded = true;
            this.syncWorkingMemoryToState(
              wm,
              retrievedMemory.totalHints,
              retrievedMemory.activeBuiltinSkills,
              dailyBlueprint.domainLabel
            );
            this.emitState();
            continue;
          }

          const guard = evaluateLoopGuard(
            wm,
            memParams,
            observation.visualFingerprint.digest,
            observation.activeAppContext,
            resolved,
            observation.popups
          );

          if (guard.allowed) {
            proposed = resolved;
            break;
          }

          // Blocked! Prevent repeat click and force a genuinely different strategy!
          loopGuarded = true;
          wm.loopGuardWarnings += 1;
          lastBlockedTrigger = guard.reason ?? formatActionSummary(resolved);
          this.syncWorkingMemoryToState(wm, retrievedMemory.totalHints, retrievedMemory.activeBuiltinSkills);
          this.emitState();

          if (guard.shouldEscalateHitl || attempt === 2) {
            proposed = {
              thought: `Loop Guard mendeteksi pengulangan tanpa perubahan layar: ${guard.reason}`,
              reflection:
                'Beberapa strategi berbeda pada layar yang sama belum menghasilkan perubahan state. Meminta arahan pengguna (HITL Gate).',
              strategy: 'hitl',
              action: 'ask_user',
              message: `Saya mencegah klik berulang karena layar tidak berubah (${guard.reason}). Apa yang sebaiknya saya lakukan selanjutnya?`,
            };
            break;
          }

          loopIntervention = `${guard.reason}\nAksi yang baru kamu usulkan ("${formatActionSummary(
            resolved
          )}") DITOLAK oleh Loop Guard sebelum dieksekusi! Jangan klik koordinat itu lagi — coba pintasan keyboard (Ctrl+L / Ctrl+Tab / Escape / Enter), switch_window, open_url, element_id berbeda, atau ask_user.`;
        }

        extraUserNote = '';
        if (!proposed) {
          throw new Error('Model tidak menghasilkan aksi yang valid setelah intervensi Loop Guard.');
        }

        // ── Update Tier 1 Working Memory from model cognition ──
        if (proposed.plan && proposed.plan.length > 0) {
          wm.taskPlan = proposed.plan;
        }
        if (proposed.subgoal) {
          wm.currentSubgoal = proposed.subgoal;
        }
        if (!request.incognito && proposed.observed_fact) {
          void this.memory.rememberFact({
            topic: wm.currentSubgoal || observation.activeAppContext,
            fact: proposed.observed_fact,
            appContext: observation.activeAppContext,
            source: 'observation',
          });
        }
        if (
          proposed.milestone_completed &&
          !wm.completedMilestones.includes(proposed.milestone_completed)
        ) {
          wm.completedMilestones.push(proposed.milestone_completed);
          if (wm.completedMilestones.length > 12) {
            wm.completedMilestones = wm.completedMilestones.slice(-12);
          }
        }
        if (proposed.remember_key && proposed.remember_value) {
          const safeVal = scrubSensitiveText(proposed.remember_value);
          if (safeVal && !safeVal.includes('[REDACTED')) {
            wm.crossAppVars[proposed.remember_key] = safeVal;
          }
        }
        if (proposed.lesson_learned) {
          void this.memory.recordProceduralSkill({
            appContext: observation.activeAppContext,
            intent: wm.currentSubgoal || request.prompt,
            strategy: proposed.strategy || 'adaptive',
            procedureSummary: formatActionSummary(proposed),
            lesson: proposed.lesson_learned,
            succeeded: true,
          });
        }
        this.syncWorkingMemoryToState(wm, retrievedMemory.totalHints, retrievedMemory.activeBuiltinSkills);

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
          loopGuarded,
          subgoal: proposed.subgoal,
          reflection: proposed.reflection,
          strategy: proposed.strategy,
        };
        // Keep text history, but avoid retransmitting old screenshots on each state update.
        const expired = this.state.steps.at(-4);
        if (expired) delete expired.thumbnailDataUrl;
        this.state.steps = [...this.state.steps, stepEntry];
        this.emitState();

        if (proposed.action === 'done') {
          const distilledMacro = distillRunIntoMacroSkill({
            prompt: request.prompt,
            activeAppContext: observation.activeAppContext,
            steps: this.state.steps,
          });
          if (distilledMacro) {
            await this.memory.teachSkill(distilledMacro);
          }
          this.state.finalMessage = proposed.message || proposed.thought || 'Tugas selesai.';
          // Selective Write Gate: record verified successful procedure into Tier 3 Memory
          const verifiedTrail = this.state.steps
            .filter((s) => s.status === 'executed' && s.stateChanged !== false)
            .slice(-6)
            .map((s) => s.summary)
            .join(' -> ');
          if (!request.incognito && verifiedTrail) {
            await this.memory.recordProceduralSkill({
              appContext: observation.activeAppContext,
              intent: request.prompt,
              strategy: proposed.strategy || 'verified_flow',
              procedureSummary: verifiedTrail,
              lesson: proposed.lesson_learned || proposed.message || 'Prosedur terverifikasi selesai.',
              succeeded: true,
            });
          }
          if (!request.incognito) {
            await this.memory.recordSkillFeedback(wm.appliedSkillIds, true);
          }
          this.activeRunId = null;
          this.unregisterEmergencyShortcut();
          this.setStatus('completed');
          return;
        }

        if (proposed.action === 'ask_user') {
          const allowAutoConfirm = Boolean(
            this.config.turboMode || this.config.autoApproveConfirmations
          );
          const askText = `${proposed.message || ''} ${proposed.thought || ''}`.trim();
          if (
            allowAutoConfirm &&
            !loopGuarded &&
            !isSensitiveHumanPrompt(askText) &&
            autoConfirmStreak < 2
          ) {
            autoConfirmStreak += 1;
            stepEntry.status = 'executed';
            stepEntry.resultNote =
              'Disetujui otomatis (Mode Turbo / Auto-Approve aktif) — melanjutkan eksekusi.';
            extraUserNote =
              'Auto-approved (Mode Turbo / Auto-Approve aktif): lanjutkan eksekusi langsung tanpa meminta konfirmasi rutin.';
            this.emitState();
            prevObservation = observation;
            prevStepEntry = stepEntry;
            prevAction = proposed;
            continue;
          }

          autoConfirmStreak = 0;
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
          let personalLessonsCount = 0;
          if (!request.incognito && decision.userReply) {
            const { lessons } = analyzeMessage(decision.userReply);
            personalLessonsCount = lessons.length;
            if (lessons.length) void this.learner.learn(lessons).catch(() => {});
          }
          extraUserNote = decision.userReply || 'Pengguna menyetujui untuk melanjutkan.';
          // Record operational human corrections as Tier 2 episodes (keep personal preferences local-only).
          if (!request.incognito && decision.userReply && personalLessonsCount === 0) {
            void this.memory.recordEpisode({
              appContext: observation.activeAppContext,
              intent: request.prompt,
              triggerEvent: proposed.message || 'Membutuhkan arahan pengguna',
              rootCause: 'Koreksi / arahan langsung dari pengguna (HITL)',
              verifiedResolution: decision.userReply,
              verificationProof: 'Konfirmasi langsung pengguna',
            });
          }
          wm.noChangeStreak = 0;
          wm.strategyFailureCount = 0;
          this.setStatus('running');
          prevObservation = observation;
          prevStepEntry = stepEntry;
          prevAction = proposed;
          continue;
        }

        const psSafety =
          proposed.action === 'run_command' && proposed.command
            ? classifyPowerShellSafety(proposed.command)
            : null;
        if (psSafety?.level === 'blocked') {
          throw new Error(`Perintah diblokir Zero-Trust: ${psSafety.reason}`);
        }

        const allowAutoPs = Boolean(this.config.turboMode || this.config.autoApprovePowerShell);
        const allowAutoConfirm = Boolean(
          this.config.turboMode || this.config.autoApproveConfirmations
        );
        const commandNeedsHitl = psSafety?.level === 'needs_approval' && !allowAutoPs;
        const manualStepApproval =
          Boolean(this.config.requireApproval) && !this.config.turboMode && !allowAutoConfirm;

        if (manualStepApproval || commandNeedsHitl) {
          this.state.pendingAction = proposed;
          this.state.pendingSummary =
            proposed.action === 'run_command' && proposed.command
              ? `PowerShell: ${proposed.command}`
              : summary;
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

        autoConfirmStreak = 0;
        this.host.beforeAction?.();
        let execResult: Awaited<ReturnType<CursorAgentManager['executeAction']>>;
        try {
          execResult = await this.executeAction(
            proposed,
            target,
            signal,
            wm,
            observation.uiElements,
            observation.popups ?? [],
            observation.targetKind === 'screen' && target.kind === 'window'
          );
        } catch (execErr) {
          const heal = classifyAndPlanSelfHeal({
            error: execErr,
            phase: 'execution',
            budget: selfHealBudget,
            failedAction: proposed,
          });
          if (!heal.recoverable) {
            throw execErr;
          }
          this.state.selfHealsCount = selfHealBudget.totalHeals;
          this.state.lastSelfHealNote = heal.summary;
          stepEntry.status = 'error';
          stepEntry.resultNote = heal.summary;
          extraUserNote = heal.correctivePrompt;
          this.emitState();
          if (heal.backoffMs > 0) {
            await sleep(heal.backoffMs, signal);
          }
          prevObservation = observation;
          prevStepEntry = stepEntry;
          prevAction = proposed;
          continue;
        } finally {
          this.host.afterAction?.();
        }
        resetConsecutiveHeals(selfHealBudget);
        target = execResult.nextTarget;
        if (!request.incognito && !signal.aborted && target.processName &&
            (proposed.action === 'launch_app' || proposed.action === 'switch_window') &&
            !used.has(target.processName)) {
          used.add(target.processName);
          void this.learner.activity(target.processName)?.catch(() => {});
        }
        this.state.currentTargetLabel = target.label;
        stepEntry.status = 'executed';
        stepEntry.resultNote =
          psSafety?.level === 'needs_approval' && allowAutoPs
            ? `[Auto-Approve PS] ${execResult.note}`
            : execResult.note;
        this.emitState();

        prevObservation = observation;
        prevStepEntry = stepEntry;
        prevAction = proposed;

        // Enforce minimum render-settle delay after clicks/keys/switches so the next screenshot
        // does not capture a stale pre-animation frame and trigger repeat clicks.
        const isFastAction =
          proposed.action === 'clipboard_read' ||
          proposed.action === 'clipboard_write' ||
          proposed.action === 'run_command' ||
          proposed.action === 'learn_skill' ||
          proposed.action === 'dom_action' ||
          proposed.action === 'press_key' ||
          proposed.action === 'type_text';
        const settleDelayMs =
          proposed.action === 'wait'
            ? this.config.stepDelayMs
            : this.config.turboMode
            ? Math.min(this.config.stepDelayMs, isFastAction ? 40 : 90)
            : this.config.fastMode !== false && isFastAction
            ? Math.min(this.config.stepDelayMs, 140)
            : Math.max(this.config.stepDelayMs, 180);
        const elapsedMs = Math.max(1, Date.now() - stepStartMs);
        totalStepMs += elapsedMs;
        completedStepsTiming += 1;
        this.state.lastStepMs = elapsedMs;
        this.state.avgStepMs = Math.round(totalStepMs / completedStepsTiming);
        const adaptiveMs = computeAdaptiveSettleMs(proposed.action, this.config.stepDelayMs, this.config.fastMode !== false);
        await sleep(Math.min(settleDelayMs, adaptiveMs), signal);
      }

      if (!signal.aborted && this.activeRunId === runId) {
        await this.memory.recordSkillFeedback(wm.appliedSkillIds, false);
        this.activeRunId = null;
        this.unregisterEmergencyShortcut();
        this.state.finalMessage = `Mencapai batas maksimum ${this.config.maxSteps} langkah.`;
        this.setStatus('completed');
      }
    } catch (error) {
      if (signal.aborted || this.activeRunId !== runId) {
        return;
      }
      await this.memory.recordSkillFeedback(wm.appliedSkillIds, false);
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
