import type { CursorAgentAction, DesktopUiElementInfo } from './types';

export type FaultCategory =
  | 'transient_network'
  | 'json_malformed'
  | 'stale_element_target'
  | 'focus_or_window_lost'
  | 'dom_selector_miss'
  | 'shell_runtime_error'
  | 'fatal_auth_or_config'
  | 'unknown_recoverable';

export interface SelfHealRecord {
  timestamp: number;
  phase: 'model' | 'execution';
  category: FaultCategory;
  errorSnippet: string;
  recoverySummary: string;
}

export interface SelfHealingBudget {
  maxRunHeals: number;
  maxConsecutiveHeals: number;
  totalHeals: number;
  consecutiveHeals: number;
  history: SelfHealRecord[];
}

export interface SelfHealDecision {
  category: FaultCategory;
  recoverable: boolean;
  backoffMs: number;
  shouldReobserve: boolean;
  summary: string;
  correctivePrompt: string;
}

export interface HealedUiTarget {
  elementId: string;
  elementName: string;
  x: number;
  y: number;
  confidence: number;
  note: string;
}

export function createSelfHealingBudget(
  maxRunHeals = 6,
  maxConsecutiveHeals = 3
): SelfHealingBudget {
  return {
    maxRunHeals,
    maxConsecutiveHeals,
    totalHeals: 0,
    consecutiveHeals: 0,
    history: [],
  };
}

export function resetConsecutiveHeals(budget: SelfHealingBudget): void {
  budget.consecutiveHeals = 0;
}

/**
 * Classifies a runtime fault from either the LLM call or OS/DOM action execution
 * and produces a bounded, deterministic self-healing plan.
 */
export function classifyAndPlanSelfHeal(params: {
  error: unknown;
  phase: 'model' | 'execution';
  budget: SelfHealingBudget;
  failedAction?: CursorAgentAction;
}): SelfHealDecision {
  const rawMessage =
    params.error instanceof Error
      ? params.error.message
      : typeof params.error === 'string'
        ? params.error
        : 'Unknown runtime error';
  const lower = rawMessage.toLowerCase();
  const snippet = rawMessage.replace(/\s+/g, ' ').trim().slice(0, 180);

  // 1. Fatal authentication, missing key, or invalid billing/config — never retry blindly.
  if (
    /\b(401|403|invalid api key|api key not valid|unauthorized|permission_denied|billing|quota exceeded|insufficient_quota|model not found|404)\b/i.test(
      lower
    ) ||
    lower.includes('api key belum diatur')
  ) {
    return {
      category: 'fatal_auth_or_config',
      recoverable: false,
      backoffMs: 0,
      shouldReobserve: false,
      summary: `Kesalahan konfigurasi/autentikasi fatal: ${snippet}`,
      correctivePrompt: '',
    };
  }

  // Check remaining self-healing budget before attempting recovery
  if (
    params.budget.totalHeals >= params.budget.maxRunHeals ||
    params.budget.consecutiveHeals >= params.budget.maxConsecutiveHeals
  ) {
    return {
      category: 'unknown_recoverable',
      recoverable: false,
      backoffMs: 0,
      shouldReobserve: false,
      summary: `Batas pemulihan mandiri tercapai (${params.budget.totalHeals}/${params.budget.maxRunHeals} total, ${params.budget.consecutiveHeals}/${params.budget.maxConsecutiveHeals} beruntun): ${snippet}`,
      correctivePrompt: '',
    };
  }

  const nextConsecutive = params.budget.consecutiveHeals + 1;
  const boundedBackoff = Math.min(2800, 400 * Math.pow(2, nextConsecutive - 1));

  let category: FaultCategory = 'unknown_recoverable';
  let shouldReobserve = true;
  let correctivePrompt = '';
  let summary = '';

  if (
    /\b(429|500|502|503|504|rate limit|resource_exhausted|overloaded|timeout|timed out|etimedout|econnreset|fetch failed|network|socket hang up)\b/i.test(
      lower
    )
  ) {
    category = 'transient_network';
    shouldReobserve = false;
    summary = `Gangguan jaringan/rate-limit sementara terdeteksi — Self-Healing menunggu ${boundedBackoff}ms lalu mencoba ulang.`;
    correctivePrompt =
      'Panggilan model sebelumnya mengalami gangguan jaringan sementara dan telah pulih. Lanjutkan langkah dengan presisi.';
  } else if (
    params.phase === 'model' &&
    /\b(json|unexpected token|parse|syntaxerror|format aksi|invalid action)\b/i.test(lower)
  ) {
    category = 'json_malformed';
    shouldReobserve = false;
    summary = 'Output JSON model tidak valid — Self-Healing meminta ulang respons JSON ketat.';
    correctivePrompt =
      'SELF-HEAL JSON: Respons sebelumnya gagal diparsing. Kembalikan HANYA 1 objek JSON valid tanpa markdown fence tambahan dan sertakan field `action` yang sah.';
  } else if (
    /\b(element_id|uia|element not found|stale|offscreen|bounding|target tidak ditemukan)\b/i.test(
      lower
    )
  ) {
    category = 'stale_element_target';
    shouldReobserve = true;
    summary = 'Target UIA/elemen berubah — Self-Healing menyegarkan observasi & beralih ke strategi alternatif.';
    correctivePrompt = `SELF-HEAL TARGET STALE: Aksi "${params.failedAction?.action ?? 'klik'}" gagal (${snippet}). Elemen UI kemungkinan sudah bergeser/berubah. Pilih element_id terbaru dari daftar Set-of-Mark segar, atau gunakan shortcut keyboard / PowerShell.`;
  } else if (
    /\b(window|hwnd|focus|foreground|minimized|not attached|session not found)\b/i.test(lower)
  ) {
    category = 'focus_or_window_lost';
    shouldReobserve = true;
    summary = 'Fokus jendela hilang — Self-Healing memicu observasi ulang dan fokus ulang jendela target.';
    correctivePrompt = `SELF-HEAL FOKUS JENDELA: Jendela target kehilangan fokus (${snippet}). Gunakan \`switch_window\` atau \`window_control\` (focus/restore) terlebih dahulu sebelum mengirim input.`;
  } else if (/\b(dom|selector|webcontents|queryselector|no matching node)\b/i.test(lower)) {
    category = 'dom_selector_miss';
    shouldReobserve = true;
    summary = 'Selector DOM tidak cocok — Self-Healing beralih ke observasi DOM segar atau interaksi UIA/keyboard.';
    correctivePrompt = `SELF-HEAL DOM MISS: Aksi DOM gagal (${snippet}). Periksa ulang daftar elemen DOM terbaru atau gunakan \`press_key\` / Set-of-Mark \`element_id\`.`;
  } else if (
    params.failedAction?.action === 'run_command' ||
    /\b(powershell|command failed|exit code|spawn|enoent|cannot find path|access is denied)\b/i.test(
      lower
    )
  ) {
    category = 'shell_runtime_error';
    shouldReobserve = true;
    summary = 'Perintah shell gagal — Self-Healing mengumpankan pesan galat agar agen memperbaiki argumen/jalur.';
    correctivePrompt = `SELF-HEAL SHELL ERROR: Perintah sebelumnya gagal (${snippet}). Periksa jalur file/parameter PowerShell, pastikan syntax valid dan hanya baca/ubah lokasi yang ada, atau gunakan jalur GUI alternatif.`;
  } else {
    category = 'unknown_recoverable';
    shouldReobserve = true;
    summary = `Galat eksekusi sementara (${snippet}) — Self-Healing mengamati ulang layar untuk pemulihan.`;
    correctivePrompt = `SELF-HEAL RECOVERY: Aksi sebelumnya gagal dengan galat "${snippet}". Analisis kondisi layar terbaru dan pilih strategi alternatif yang lebih deterministik.`;
  }

  params.budget.totalHeals += 1;
  params.budget.consecutiveHeals = nextConsecutive;
  params.budget.history.push({
    timestamp: Date.now(),
    phase: params.phase,
    category,
    errorSnippet: snippet,
    recoverySummary: summary,
  });
  if (params.budget.history.length > 20) {
    params.budget.history = params.budget.history.slice(-20);
  }

  return {
    category,
    recoverable: true,
    backoffMs: category === 'transient_network' ? boundedBackoff : Math.min(350, boundedBackoff),
    shouldReobserve,
    summary,
    correctivePrompt,
  };
}

function tokenizeLabel(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/**
 * Self-Healing UIA Target Resolver:
 * When the LLM references a stale `element_id` that disappeared between frames,
 * searches current `uiElements` using semantic token overlap against the action's
 * `thought` / `text` hints to recover the live coordinates deterministically.
 */
export function healStaleUiTarget(
  action: CursorAgentAction,
  uiElements: DesktopUiElementInfo[]
): HealedUiTarget | null {
  if (!action.element_id || uiElements.length === 0) return null;

  // If the exact ID still exists, no healing is needed
  const exact = uiElements.find((el) => el.id === action.element_id);
  if (exact) return null;

  const hintText = `${action.thought ?? ''} ${action.text ?? ''} ${action.subgoal ?? ''}`.trim();
  const hintTokens = new Set(tokenizeLabel(hintText));
  if (hintTokens.size === 0) return null;

  let best: DesktopUiElementInfo | null = null;
  let bestScore = 0;

  for (const el of uiElements) {
    if (!el.isEnabled) continue;
    const labelTokens = tokenizeLabel(`${el.name} ${el.automationId ?? ''} ${el.controlType}`);
    if (labelTokens.length === 0) continue;

    let overlap = 0;
    for (const tok of labelTokens) {
      if (hintTokens.has(tok)) overlap += 1;
    }
    if (overlap === 0) continue;

    const score = overlap / Math.max(1, Math.min(labelTokens.length, 4));
    if (score > bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (!best || bestScore < 0.5) return null;

  const scale =
    best.normX <= 1 && best.normY <= 1 && best.normW <= 1 && best.normH <= 1 ? 1000 : 1;
  const x = Math.round(Math.max(0, Math.min(1000, (best.normX + best.normW / 2) * scale)));
  const y = Math.round(Math.max(0, Math.min(1000, (best.normY + best.normH / 2) * scale)));

  return {
    elementId: best.id,
    elementName: best.name,
    x,
    y,
    confidence: Math.min(0.95, Number(bestScore.toFixed(2))),
    note: `Self-Heal UIA: ID lama "${action.element_id}" dipulihkan ke [${best.id}] "${best.name}" (${x}, ${y}).`,
  };
}
