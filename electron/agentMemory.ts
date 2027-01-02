import { app } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_AGENT_MEMORY_MD } from './defaultMemory';
import {
  createPortableSkillBundle,
  mergeSkillBundleIntoLists,
  parseAndValidateSkillBundle,
  type PortablePlaybookEntry,
  type PortableSkillBundle,
  type SkillBundleMergeResult,
} from './skillBundleTransfer';
import { BUILTIN_WINDOWS_SKILLS, selectRelevantWindowsSkills } from './windowsSkills';
import type {
  AgentMemoryEpisode,
  AgentMemoryFact,
  AgentMemoryParameters,
  AgentMemorySkill,
  AgentMemorySnapshot,
  AgentObservedAnchor,
  CursorAgentAction,
  DesktopPopupNotice,
  DesktopUiElementInfo,
} from './types';

const DEFAULT_PARAMETERS: AgentMemoryParameters = {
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
};

interface PersistedMemoryStore {
  version: number;
  skills: AgentMemorySkill[];
  episodes: AgentMemoryEpisode[];
  facts: AgentMemoryFact[];
  anchors: AgentObservedAnchor[];
  totalRunsLearned: number;
  lastConsolidatedAt?: number;
}

export interface VisualFingerprint {
  digest: string;
  luminance: Uint8Array;
}

export interface VisualDiffResult {
  diffPct: number;
  changedCells: number;
  changed: boolean;
}

export interface RetrievedMemoryContext {
  skills: Array<AgentMemorySkill & { score: number }>;
  episodes: Array<AgentMemoryEpisode & { score: number }>;
  facts: Array<AgentMemoryFact & { score: number }>;
  anchors: AgentObservedAnchor[];
  activeBuiltinSkills: string[];
  degradedWarnings: string[];
  promptBlock: string;
  totalHints: number;
}

export interface RecentActionTrace {
  sig: string;
  action: CursorAgentAction['action'];
  x?: number;
  y?: number;
  appContext: string;
  summary: string;
  stateChanged: boolean;
  diffPct: number;
  digest: string;
}

export interface WorkingMemoryState {
  taskId: string;
  taskPlan: string[];
  currentSubgoal: string;
  completedMilestones: string[];
  crossAppVars: Record<string, string>;
  lastClipboardPreview?: string;
  lastCommandOutput?: string;
  loopGuardWarnings: number;
  noChangeStreak: number;
  strategyFailureCount: number;
  /** Blocked action signatures mapped per unchanged screen digest. */
  blockedByDigest: Map<string, Map<string, { summary: string; count: number; reason: string }>>;
  /** Global attempt counter per signature across the current task. */
  attemptsBySignature: Map<string, number>;
  /** Last N spatial click coordinates that had zero effect on the current screen. */
  blockedCoordsOnDigest: Map<string, Array<{ x: number; y: number; action: string; summary: string }>>;
  /** Rolling history of recent executed actions for oscillation (A-B-A-B) and flicker-immune loop detection. */
  recentActions: RecentActionTrace[];
  /** Number of consecutive wait actions to prevent passive wait-loops. */
  consecutiveWaits: number;
  /** IDs of Tier 3 skills applied during this run for post-run reinforcement/circuit-breaker feedback. */
  appliedSkillIds: Set<string>;
}

/**
 * Zero-Trust PII & Secret Scrubber (MEMORY.md §7.2 & §9.2).
 * Prevents raw credentials, API keys, OTPs, and card numbers from entering persistent memory.
 */
export function scrubSensitiveText(input: string): string {
  if (!input) {
    return '';
  }
  return input
    .replace(/\b(sk-[a-zA-Z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[a-zA-Z0-9]{20,}|gho_[a-zA-Z0-9]{20,})\b/g, '[REDACTED_KEY]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{16,}/gi, '$1[REDACTED_TOKEN]')
    .replace(/((?:password|passwd|pwd|pin|otp|secret|token|api[_-]?key)\s*[:=]\s*)([^\s,;]+)/gi, '$1[REDACTED]')
    .replace(/\b(?:\d[ -]*?){15,19}\b/g, '[REDACTED_NUMBER]')
    .trim();
}

/**
 * Extracts runtime parameters from MEMORY.md YAML frontmatter and rule directives.
 */
export function parseMemoryMarkdownParameters(markdown: string): AgentMemoryParameters {
  const params: AgentMemoryParameters = { ...DEFAULT_PARAMETERS };
  const fmMatch = /^---\s*\n([\s\S]*?)\n---/.exec(markdown);
  if (fmMatch && fmMatch[1]) {
    const fm = fmMatch[1];
    const ver = /^schema_version:\s*["']?([^"'\n]+)["']?/m.exec(fm);
    if (ver?.[1]) params.schemaVersion = ver[1].trim();
    const arch = /^agent_archetype:\s*["']?([^"'\n]+)["']?/m.exec(fm);
    if (arch?.[1]) params.agentArchetype = arch[1].trim();
  }
  // Honor explicit numeric overrides if edited by user in MEMORY.md
  const repeatMatch = /identik terjadi\s+\*\*(\d+)\s+kali/i.exec(markdown);
  if (repeatMatch?.[1]) {
    const n = Number.parseInt(repeatMatch[1], 10);
    if (Number.isFinite(n) && n >= 1 && n <= 5) params.maxIdenticalRepeats = n;
  }
  const failMatch = /gagal\s+\*\*(\d+)\s+kali/i.exec(markdown);
  if (failMatch?.[1]) {
    const n = Number.parseInt(failMatch[1], 10);
    if (Number.isFinite(n) && n >= 2 && n <= 8) params.maxStrategyFailures = n;
  }
  const decayMatch = />(\d+)\s+hari/i.exec(markdown);
  if (decayMatch?.[1]) {
    const n = Number.parseInt(decayMatch[1], 10);
    if (Number.isFinite(n) && n >= 7 && n <= 365) params.decayDays = n;
  }
  return params;
}

/**
 * Computes a fast 16x16 perceptual luminance vector and quantized digest from an RGBA/BGRA buffer.
 */
export function computeVisualFingerprintFromBitmap(
  bitmap: Buffer,
  contextTag: string
): VisualFingerprint {
  const totalPixels = Math.min(256, Math.floor(bitmap.length / 4));
  const luminance = new Uint8Array(256);
  const quantized = Buffer.alloc(256);
  for (let i = 0; i < totalPixels; i += 1) {
    const off = i * 4;
    // Works accurately for both BGRA (Electron nativeImage.toBitmap on Win/Linux) and RGBA.
    const c0 = bitmap[off] ?? 0;
    const c1 = bitmap[off + 1] ?? 0;
    const c2 = bitmap[off + 2] ?? 0;
    const lum = Math.round(0.299 * c2 + 0.587 * c1 + 0.114 * c0);
    luminance[i] = lum;
    // Quantize to 16 levels (4-bit) so minor compression/cursor noise doesn't alter digest.
    quantized[i] = lum >> 4;
  }
  const digest = createHash('sha256')
    .update(quantized)
    .update('|')
    .update(contextTag.toLowerCase().trim())
    .digest('hex')
    .slice(0, 14);
  return { digest, luminance };
}

/**
 * Fallback digest when bitmap decoding is unavailable (e.g. headless unit tests).
 */
export function computeFallbackVisualFingerprint(base64: string, contextTag: string): VisualFingerprint {
  const buf = Buffer.from(base64.slice(0, 4096), 'utf8');
  const luminance = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    luminance[i] = buf[i % Math.max(1, buf.length)] ?? 0;
  }
  const digest = createHash('sha256')
    .update(base64)
    .update('|')
    .update(contextTag.toLowerCase().trim())
    .digest('hex')
    .slice(0, 14);
  return { digest, luminance };
}

/**
 * Compares two 16x16 visual fingerprints to verify post-action screen change (MEMORY.md Law #4).
 */
export function computeVisualDiff(
  before: VisualFingerprint | null,
  after: VisualFingerprint | null,
  thresholdPct = DEFAULT_PARAMETERS.visualChangeThresholdPct
): VisualDiffResult {
  if (!before || !after) {
    return { diffPct: 100, changedCells: 256, changed: true };
  }
  if (before.digest === after.digest) {
    return { diffPct: 0, changedCells: 0, changed: false };
  }
  let sumAbs = 0;
  let changedCells = 0;
  for (let i = 0; i < 256; i += 1) {
    const d = Math.abs(before.luminance[i] - after.luminance[i]);
    sumAbs += d;
    if (d >= 16) {
      changedCells += 1;
    }
  }
  const diffPct = Number(((sumAbs / (256 * 255)) * 100).toFixed(2));
  const changed = diffPct >= thresholdPct || changedCells >= 4;
  return { diffPct, changedCells, changed };
}

/**
 * Computes a spatial-bucketed signature for an action so near-identical repeat clicks
 * (e.g. (447, 38) and (455, 42)) map to the SAME signature (MEMORY.md §4.4).
 */
export function computeActionSignature(appContext: string, action: CursorAgentAction): string {
  const normApp = appContext.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 48);
  if (
    action.action === 'click' ||
    action.action === 'double_click' ||
    action.action === 'right_click' ||
    action.action === 'move'
  ) {
    if (action.element_id) {
      return `${normApp}|${action.action}|el:${action.element_id.toLowerCase()}`;
    }
    const bx = Math.round((action.x ?? 500) / 30) * 30;
    const by = Math.round((action.y ?? 500) / 30) * 30;
    return `${normApp}|${action.action}|${bx},${by}`;
  }
  if (action.action === 'drag') {
    const bx1 = Math.round((action.x ?? 500) / 35) * 35;
    const by1 = Math.round((action.y ?? 500) / 35) * 35;
    const bx2 = Math.round((action.to_x ?? 500) / 35) * 35;
    const by2 = Math.round((action.to_y ?? 500) / 35) * 35;
    return `${normApp}|drag|${bx1},${by1}->${bx2},${by2}`;
  }
  if (action.action === 'type_text') {
    return `${normApp}|type|${(action.text ?? '').trim().toLowerCase().slice(0, 40)}`;
  }
  if (action.action === 'press_key') {
    const mods = [
      action.ctrl ? 'c' : '',
      action.alt ? 'a' : '',
      action.shift ? 's' : '',
      action.meta ? 'm' : '',
    ].join('');
    return `${normApp}|key|${mods}:${(action.key ?? '').toLowerCase()}`;
  }
  if (action.action === 'launch_app' || action.action === 'switch_window') {
    return `${normApp}|${action.action}|${(action.app_target ?? '').toLowerCase().trim()}`;
  }
  if (action.action === 'open_url') {
    return `${normApp}|open_url|${(action.url ?? '').toLowerCase().trim()}`;
  }
  if (action.action === 'scroll') {
    return `${normApp}|scroll|${action.direction ?? 'down'}`;
  }
  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    const stepsSig = action.actions
      .slice(0, 4)
      .map((m) =>
        m.element_id
          ? `${m.action}:${m.element_id.toLowerCase()}`
          : m.key
          ? `${m.action}:${m.key.toLowerCase()}`
          : typeof m.x === 'number' && typeof m.y === 'number'
          ? `${m.action}:${Math.round(m.x / 30) * 30},${Math.round(m.y / 30) * 30}`
          : `${m.action}:${(m.text ?? '').slice(0, 16).toLowerCase()}`
      )
      .join(';');
    return `${normApp}|batch|${stepsSig}`;
  }
  if (action.action === 'run_command') {
    return `${normApp}|cmd|${(action.command ?? '').trim().toLowerCase().slice(0, 64)}`;
  }
  if (action.action === 'window_control') {
    return `${normApp}|win|${action.window_action ?? ''}`;
  }
  if (action.action === 'dom_action') {
    return `${normApp}|dom|${action.dom_op ?? ''}:${(action.dom_id ?? action.dom_selector ?? '').toLowerCase().slice(0, 40)}`;
  }
  return `${normApp}|${action.action}`;
}

function tokenizeForSimilarity(text: string): Map<string, number> {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const freq = new Map<string, number>();
  if (!clean) {
    return freq;
  }
  const words = clean.split(' ').filter((w) => w.length >= 2);
  for (const w of words) {
    freq.set(`w:${w}`, (freq.get(`w:${w}`) ?? 0) + 2);
    if (w.length >= 4) {
      const prefix = `p:${w.slice(0, 4)}`;
      freq.set(prefix, (freq.get(prefix) ?? 0) + 1);
      for (let i = 0; i <= w.length - 3; i += 1) {
        const tri = `t:${w.slice(i, i + 3)}`;
        freq.set(tri, (freq.get(tri) ?? 0) + 1);
      }
    }
  }
  return freq;
}

export function computeSemanticSimilarity(a: string, b: string): number {
  const va = tokenizeForSimilarity(a);
  const vb = tokenizeForSimilarity(b);
  if (va.size === 0 || vb.size === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of va) {
    normA += v * v;
    const other = vb.get(k);
    if (other) {
      dot += v * other;
    }
  }
  for (const v of vb.values()) {
    normB += v * v;
  }
  if (normA === 0 || normB === 0) {
    return 0;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Exact combined retrieval score from MEMORY.md §9.1:
 * Score = 0.45 * Sim_semantik + 0.25 * Recency(t) + 0.20 * SuccessRate + 0.10 * ExactContextMatch
 */
export function computeMemoryRetrievalScore(params: {
  queryText: string;
  candidateText: string;
  lastVerifiedAt: number;
  successCount: number;
  failCount: number;
  queryApp: string;
  candidateApp: string;
  now?: number;
}): number {
  const now = params.now ?? Date.now();
  const sim = computeSemanticSimilarity(params.queryText, params.candidateText);
  const ageDays = Math.max(0, (now - params.lastVerifiedAt) / (1000 * 60 * 60 * 24));
  const recency = Math.exp(-ageDays / 30);
  const successRate = (params.successCount + 1) / (params.successCount + params.failCount + 2);

  const qa = params.queryApp.toLowerCase().trim();
  const ca = params.candidateApp.toLowerCase().trim();
  let exactContext = 0;
  if (qa && ca) {
    if (qa === ca || qa.includes(ca) || ca.includes(qa)) {
      exactContext = 1;
    } else if (qa.split(/\s+/)[0] && qa.split(/\s+/)[0] === ca.split(/\s+/)[0]) {
      exactContext = 0.5;
    }
  }

  return 0.45 * sim + 0.25 * recency + 0.2 * successRate + 0.1 * exactContext;
}

export function createWorkingMemory(taskId: string): WorkingMemoryState {
  return {
    taskId,
    taskPlan: [],
    currentSubgoal: 'Analisis layar & pecah tugas menjadi langkah terukur',
    completedMilestones: [],
    crossAppVars: {},
    loopGuardWarnings: 0,
    noChangeStreak: 0,
    strategyFailureCount: 0,
    blockedByDigest: new Map(),
    attemptsBySignature: new Map(),
    blockedCoordsOnDigest: new Map(),
    recentActions: [],
    consecutiveWaits: 0,
    appliedSkillIds: new Set(),
  };
}

/**
 * Checks whether a proposed action violates MEMORY.md §4.4 Loop & Deadlock Guard.
 * Blocks repeat clicks, A->B->A->B oscillation, flicker-masked dead clicks, wait-loops,
 * and clicks behind blocking Windows modal dialogs BEFORE executing!
 */
export function evaluateLoopGuard(
  wm: WorkingMemoryState,
  params: AgentMemoryParameters,
  stateDigest: string,
  appContext: string,
  action: CursorAgentAction,
  activePopups?: DesktopPopupNotice[]
): {
  allowed: boolean;
  reason?: string;
  shouldEscalateHitl?: boolean;
  blockedSummaries: string[];
} {
  if (action.action === 'done' || action.action === 'ask_user') {
    return { allowed: true, blockedSummaries: [] };
  }

  const digestMap = wm.blockedByDigest.get(stateDigest);
  const blockedSummaries = digestMap
    ? Array.from(digestMap.values()).map((entry) => `- ${entry.summary} (${entry.reason})`)
    : [];

  // 0. Prevent passive wait-loop (max 2 consecutive waits)
  if (action.action === 'wait') {
    if ((wm.consecutiveWaits ?? 0) >= 2) {
      return {
        allowed: false,
        reason: `Sudah menunggu ${wm.consecutiveWaits}x berturut-turut tanpa kemajuan. DILARANG wait lagi — ambil tindakan aktif (cek popup, tekan tombol/shortcut, klik elemen UIA berbeda, atau verifikasi via run_command).`,
        shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
        blockedSummaries,
      };
    }
    return { allowed: true, blockedSummaries };
  }

  const sig = computeActionSignature(appContext, action);
  const isPointerClick =
    action.action === 'click' ||
    action.action === 'double_click' ||
    action.action === 'right_click' ||
    action.action === 'move';

  // 1. Blocking Windows Modal Dialog guard — prevent dead clicks behind an active popup!
  const modalPopups = (activePopups ?? []).filter(
    (p) => p.kind === 'modal_dialog' && p.buttons.length > 0
  );
  if (modalPopups.length > 0 && isPointerClick) {
    const targetingPopupBtn = Boolean(action.element_id && action.element_id.startsWith('popup-'));
    let insideAnyModal = false;
    if (!targetingPopupBtn && typeof action.x === 'number' && typeof action.y === 'number') {
      const clickNormX = action.x / 1000;
      const clickNormY = action.y / 1000;
      insideAnyModal = modalPopups.some((p) => {
        if (!p.buttons.length) return false;
        let minX = 1,
          minY = 1,
          maxX = 0,
          maxY = 0;
        for (const b of p.buttons) {
          minX = Math.min(minX, b.normX - b.normW);
          minY = Math.min(minY, b.normY - b.normH * 4);
          maxX = Math.max(maxX, b.normX + b.normW);
          maxY = Math.max(maxY, b.normY + b.normH);
        }
        return (
          clickNormX >= minX - 0.14 &&
          clickNormX <= maxX + 0.14 &&
          clickNormY >= minY - 0.18 &&
          clickNormY <= maxY + 0.08
        );
      });
    }
    if (!targetingPopupBtn && !insideAnyModal && wm.noChangeStreak >= 1) {
      const topPopup = modalPopups[0];
      const btnHint = topPopup.buttons
        .slice(0, 4)
        .map((b) => `[${b.id}] "${b.name}"`)
        .join(', ');
      return {
        allowed: false,
        reason: `Ada POPUP MODAL WINDOWS aktif "${topPopup.title}" (${topPopup.messageText.slice(0, 120) || 'dialog sistem'}) yang memblokir jendela di belakangnya! Jangan klik di luar popup — tangani popup dulu menggunakan element_id: ${btnHint} atau tombol Enter/Escape.`,
        shouldEscalateHitl: false,
        blockedSummaries,
      };
    }
  }

  // 2. Exact signature already failed with zero visual change on THIS screen digest
  const priorOnSameDigest = digestMap?.get(sig);
  if (priorOnSameDigest) {
    const limit = isPointerClick ? 1 : params.maxIdenticalRepeats;
    if (priorOnSameDigest.count >= limit) {
      return {
        allowed: false,
        reason: `Aksi "${priorOnSameDigest.summary}" sudah dicoba ${priorOnSameDigest.count}x pada layar yang sama tanpa perubahan visual. Koordinat/aksi ini DIBLOKIR — wajib ganti strategi (mis. shortcut keyboard, switch_window, elemen UIA lain, atau launch_app).`,
        shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
        blockedSummaries,
      };
    }
  }

  // 3. Spatial proximity check (within 36/1000 units of a previously dead click on this screen)
  if (isPointerClick && typeof action.x === 'number' && typeof action.y === 'number') {
    const deadCoords = wm.blockedCoordsOnDigest.get(stateDigest) ?? [];
    const nearby = deadCoords.find(
      (c) =>
        c.action === action.action &&
        Math.hypot(c.x - action.x!, c.y - action.y!) <= 36
    );
    if (nearby) {
      return {
        allowed: false,
        reason: `Klik di (${action.x}, ${action.y}) terlalu dekat dengan klik yang baru saja gagal tanpa efek di (${nearby.x}, ${nearby.y}). Dilarang repeat-click area mati yang sama — gunakan pintasan keyboard, UIA element_id berbeda, atau switch_window.`,
        shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
        blockedSummaries,
      };
    }
  }

  // 4. Flicker-immune dead-click check across last 5 steps (even if blinking cursor/clock changed digest!)
  const recent = wm.recentActions ?? [];
  const normApp = appContext.toLowerCase().trim();
  const recentSameApp = recent.slice(-5);
  if (isPointerClick) {
    const recentDeadSameSig = recentSameApp.find(
      (r) => r.sig === sig && (!r.stateChanged || r.diffPct < 1.8)
    );
    if (recentDeadSameSig) {
      return {
        allowed: false,
        reason: `Anti-Loop Flicker-Immune: Aksi "${recentDeadSameSig.summary}" baru saja gagal/nyaris tanpa perubahan (Δ${recentDeadSameSig.diffPct}%) beberapa langkah lalu. Jangan ulangi klik ini — GANTI STRATEGI (shortcut, UIA/popup tombol lain, atau run_command).`,
        shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
        blockedSummaries,
      };
    }
    if (typeof action.x === 'number' && typeof action.y === 'number') {
      const recentDeadNearby = recentSameApp.find(
        (r) =>
          r.appContext.toLowerCase().trim() === normApp &&
          r.action === action.action &&
          (!r.stateChanged || r.diffPct < 1.8) &&
          typeof r.x === 'number' &&
          typeof r.y === 'number' &&
          Math.hypot(r.x - action.x!, r.y - action.y!) <= 42
      );
      if (recentDeadNearby) {
        return {
          allowed: false,
          reason: `Anti-Loop Spasial: Klik di (${action.x}, ${action.y}) terlalu dekat dengan klik mati terbaru di (${recentDeadNearby.x}, ${recentDeadNearby.y}) pada aplikasi yang sama (Δ${recentDeadNearby.diffPct}%). Ganti ke shortcut keyboard atau kontrol UIA/popup berbeda.`,
          shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
          blockedSummaries,
        };
      }
    }
  }

  // 5. Oscillation / Ping-Pong Cycle Detector (A -> B -> A -> B)
  if (recent.length >= 3) {
    const r1 = recent[recent.length - 1];
    const r2 = recent[recent.length - 2];
    const r3 = recent[recent.length - 3];
    if (r1.sig === r3.sig && r1.sig !== r2.sig && sig === r2.sig) {
      return {
        allowed: false,
        reason: `Terdeteksi OSILASI PING-PONG (A ↔ B berulang: "${r1.summary}" ↔ "${r2.summary}"). Siklus ini DIBLOKIR — hentikan bolak-balik dan gunakan pendekatan yang benar-benar baru (shortcut, run_command, switch_window, atau ask_user).`,
        shouldEscalateHitl: wm.strategyFailureCount >= Math.max(2, params.maxStrategyFailures - 1),
        blockedSummaries,
      };
    }
  }

  // 6. Rolling window frequency cap (same signature >= 3x in last 6 steps = toggle/retry loop)
  const lastSix = recent.slice(-6);
  const recentSameCount = lastSix.filter((r) => r.sig === sig).length;
  if (recentSameCount >= 3 && action.action !== 'scroll') {
    return {
      allowed: false,
      reason: `Aksi dengan pola sama sudah muncul ${recentSameCount}x dalam 6 langkah terakhir. Kemungkinan besar tombol/menu hanya toggle bolak-balik tanpa progres — WAJIB ganti strategi!`,
      shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
      blockedSummaries,
    };
  }

  // 7. Global repeat guard on consecutive unchanged screens
  if (
    wm.noChangeStreak >= params.maxIdenticalRepeats &&
    (wm.attemptsBySignature.get(sig) ?? 0) >= params.maxIdenticalRepeats
  ) {
    return {
      allowed: false,
      reason: `Aksi identik sudah diulang ${wm.attemptsBySignature.get(sig)}x saat layar tidak berubah selama ${wm.noChangeStreak} langkah berturut-turut.`,
      shouldEscalateHitl: wm.strategyFailureCount >= params.maxStrategyFailures,
      blockedSummaries,
    };
  }

  return { allowed: true, blockedSummaries };
}

export function recordLoopGuardOutcome(
  wm: WorkingMemoryState,
  stateDigest: string,
  appContext: string,
  action: CursorAgentAction,
  summary: string,
  stateChanged: boolean,
  diffPct: number
): void {
  const sig = computeActionSignature(appContext, action);
  wm.attemptsBySignature.set(sig, (wm.attemptsBySignature.get(sig) ?? 0) + 1);

  if (action.action === 'wait') {
    wm.consecutiveWaits = (wm.consecutiveWaits ?? 0) + 1;
  } else {
    wm.consecutiveWaits = 0;
  }

  if (!Array.isArray(wm.recentActions)) {
    wm.recentActions = [];
  }
  wm.recentActions.push({
    sig,
    action: action.action,
    x: action.x,
    y: action.y,
    appContext,
    summary,
    stateChanged,
    diffPct,
    digest: stateDigest,
  });
  if (wm.recentActions.length > 14) {
    wm.recentActions = wm.recentActions.slice(-14);
  }

  if (!stateChanged) {
    wm.noChangeStreak += 1;
    wm.strategyFailureCount += 1;

    let digestMap = wm.blockedByDigest.get(stateDigest);
    if (!digestMap) {
      digestMap = new Map();
      wm.blockedByDigest.set(stateDigest, digestMap);
    }
    const existing = digestMap.get(sig);
    digestMap.set(sig, {
      summary,
      count: (existing?.count ?? 0) + 1,
      reason: `layar tidak berubah (Δ${diffPct}%)`,
    });

    if (
      (action.action === 'click' ||
        action.action === 'double_click' ||
        action.action === 'right_click' ||
        action.action === 'move') &&
      typeof action.x === 'number' &&
      typeof action.y === 'number'
    ) {
      const list = wm.blockedCoordsOnDigest.get(stateDigest) ?? [];
      list.push({ x: action.x, y: action.y, action: action.action, summary });
      wm.blockedCoordsOnDigest.set(stateDigest, list);
    }
  } else {
    wm.noChangeStreak = 0;
    wm.strategyFailureCount = 0;
    // Clear stale blocklists for previous screens so memory stays tight.
    if (wm.blockedByDigest.size > 4) {
      wm.blockedByDigest.clear();
      wm.blockedCoordsOnDigest.clear();
    }
  }
}

export class AgentMemoryEngine {
  private initialized = false;
  private memoryMarkdown = DEFAULT_AGENT_MEMORY_MD;
  private parameters: AgentMemoryParameters = parseMemoryMarkdownParameters(DEFAULT_AGENT_MEMORY_MD);
  private store: PersistedMemoryStore = {
    version: 2,
    skills: [],
    episodes: [],
    facts: [],
    anchors: [],
    totalRunsLearned: 0,
  };

  private getMarkdownPath(): string {
    return path.join(app.getPath('userData'), 'agent-memory.md');
  }

  private getStorePath(): string {
    return path.join(app.getPath('userData'), 'agent-memory-store.json');
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    const mdPath = this.getMarkdownPath();
    try {
      if (existsSync(mdPath)) {
        const rawMd = await fs.readFile(mdPath, 'utf8');
        if (rawMd.trim().length > 0) {
          this.memoryMarkdown = rawMd;
        }
      } else {
        await fs.mkdir(path.dirname(mdPath), { recursive: true });
        await fs.writeFile(mdPath, DEFAULT_AGENT_MEMORY_MD, 'utf8');
      }
    } catch {
      this.memoryMarkdown = DEFAULT_AGENT_MEMORY_MD;
    }
    this.parameters = parseMemoryMarkdownParameters(this.memoryMarkdown);

    const storePath = this.getStorePath();
    try {
      if (existsSync(storePath)) {
        const raw = await fs.readFile(storePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedMemoryStore>;
        this.store = {
          version: 2,
          skills: Array.isArray(parsed.skills) ? parsed.skills : [],
          episodes: Array.isArray(parsed.episodes) ? parsed.episodes : [],
          facts: Array.isArray(parsed.facts) ? parsed.facts : [],
          anchors: Array.isArray(parsed.anchors) ? parsed.anchors : [],
          totalRunsLearned:
            typeof parsed.totalRunsLearned === 'number' ? parsed.totalRunsLearned : 0,
          lastConsolidatedAt: parsed.lastConsolidatedAt,
        };
      }
    } catch {
      this.store = { version: 2, skills: [], episodes: [], facts: [], anchors: [], totalRunsLearned: 0 };
    }

  }

  private async persistStore(): Promise<void> {
    const storePath = this.getStorePath();
    try {
      await fs.mkdir(path.dirname(storePath), { recursive: true });
      await fs.writeFile(storePath, JSON.stringify(this.store, null, 2), 'utf8');
    } catch {
      // Ignore disk write issues in read-only test harnesses.
    }
  }

  getParameters(): AgentMemoryParameters {
    return { ...this.parameters };
  }

  getSnapshot(): AgentMemorySnapshot {
    return {
      parameters: { ...this.parameters },
      memoryMarkdown: this.memoryMarkdown,
      skills: [...this.store.skills].sort((a, b) => b.lastVerifiedAt - a.lastVerifiedAt),
      episodes: [...this.store.episodes].sort((a, b) => b.lastVerifiedAt - a.lastVerifiedAt),
      facts: [...this.store.facts].sort((a, b) => b.lastVerifiedAt - a.lastVerifiedAt),
      anchors: [...this.store.anchors].sort((a, b) => b.lastVerifiedAt - a.lastVerifiedAt).slice(0, 60),
      builtinSkillsCount: BUILTIN_WINDOWS_SKILLS.length,
      totalRunsLearned: this.store.totalRunsLearned,
      lastConsolidatedAt: this.store.lastConsolidatedAt,
    };
  }

  async saveMemoryMarkdown(markdown: string): Promise<AgentMemorySnapshot> {
    await this.init();
    const cleaned = scrubSensitiveText(markdown);
    if (!cleaned || cleaned.length < 3) {
      throw new Error('Isi MEMORY.md tidak boleh kosong.');
    }
    this.memoryMarkdown = cleaned;
    this.parameters = parseMemoryMarkdownParameters(cleaned);
    const mdPath = this.getMarkdownPath();
    await fs.mkdir(path.dirname(mdPath), { recursive: true });
    await fs.writeFile(mdPath, cleaned, 'utf8');
    return this.getSnapshot();
  }

  async resetMemoryMarkdown(): Promise<AgentMemorySnapshot> {
    await this.init();
    this.memoryMarkdown = DEFAULT_AGENT_MEMORY_MD;
    this.parameters = parseMemoryMarkdownParameters(DEFAULT_AGENT_MEMORY_MD);
    const mdPath = this.getMarkdownPath();
    await fs.mkdir(path.dirname(mdPath), { recursive: true });
    await fs.writeFile(mdPath, DEFAULT_AGENT_MEMORY_MD, 'utf8');
    return this.getSnapshot();
  }

  async deleteItem(kind: 'skill' | 'episode' | 'fact', id: string): Promise<AgentMemorySnapshot> {
    await this.init();
    if (kind === 'skill') {
      this.store.skills = this.store.skills.filter((s) => s.id !== id);
    } else if (kind === 'fact') {
      this.store.facts = this.store.facts.filter((f) => f.id !== id);
    } else {
      this.store.episodes = this.store.episodes.filter((e) => e.id !== id);
    }
    await this.persistStore();
    return this.getSnapshot();
  }

  async clearLearnedMemory(): Promise<AgentMemorySnapshot> {
    await this.init();
    this.store = {
      version: 2,
      skills: [],
      episodes: [],
      facts: [],
      anchors: [],
      totalRunsLearned: 0,
    };
    await this.persistStore();
    return this.getSnapshot();
  }

  /**
   * Extracts ALL user-edited or newly added sections from agent-memory.md compared
   * against DEFAULT_AGENT_MEMORY_MD so no user rule or note is ever silently ignored.
   */
  private extractUserCustomMarkdown(): string {
    const stripFm = (md: string) => md.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, '').trim();
    const parseSections = (body: string): Array<{ title: string; content: string }> => {
      const parts = body.split(/^##\s+/m);
      const result: Array<{ title: string; content: string }> = [];
      for (let i = 0; i < parts.length; i += 1) {
        const chunk = parts[i].trim();
        if (!chunk) continue;
        if (i === 0 && !body.trimStart().startsWith('## ')) {
          result.push({ title: '__intro__', content: chunk });
        } else {
          const nl = chunk.indexOf('\n');
          if (nl === -1) {
            result.push({ title: chunk.trim(), content: '' });
          } else {
            result.push({
              title: chunk.slice(0, nl).trim(),
              content: chunk.slice(nl + 1).trim(),
            });
          }
        }
      }
      return result;
    };

    const currentBody = stripFm(this.memoryMarkdown);
    const defaultBody = stripFm(DEFAULT_AGENT_MEMORY_MD);
    if (!currentBody) return '';

    const currentSections = parseSections(currentBody);
    if (currentSections.length === 1 && currentSections[0].title === '__intro__') {
      return currentBody === defaultBody ? '' : currentBody.slice(0, 1500);
    }

    const defaultMap = new Map<string, string>();
    for (const sec of parseSections(defaultBody)) {
      defaultMap.set(sec.title.toLowerCase(), sec.content.replace(/\s+/g, ' ').trim());
    }

    const customBlocks: string[] = [];
    for (const sec of currentSections) {
      if (!sec.content) continue;
      const key = sec.title.toLowerCase();
      const normCurrent = sec.content.replace(/\s+/g, ' ').trim();
      const defaultContent = defaultMap.get(key);
      const isAlwaysCustomHeading = /^(?:custom|catatan|aturan tambahan|sop kustom|profil|preferensi)/i.test(
        sec.title
      );
      if (isAlwaysCustomHeading || defaultContent === undefined || defaultContent !== normCurrent) {
        const label = sec.title === '__intro__' ? 'Catatan Utama' : `## ${sec.title}`;
        customBlocks.push(`${label}\n${sec.content}`);
      }
    }

    return customBlocks.join('\n\n').slice(0, 1500).trim();
  }

  /**
   * Builds a concise, context-aware operational doctrine digest extracted from MEMORY.md
   * tailored to the active application (Browser, Excel, Word/PowerPoint, Outlook, Windows OS).
   */
  buildContextualDoctrine(activeApp: string, intent: string): string {
    const tips: string[] = [
      '5 HUKUM PENALARAN (MEMORY.md):',
      '1) Observe-Before-Act: Verifikasi jendela/tab/elemen aktif & cek POPUP/NOTIFIKASI WINDOWS sebelum mengirim input.',
      '2) Deterministik Sebelum Visual: Utamakan shortcut keyboard (Ctrl+L, Ctrl+T, Ctrl+Tab, Ctrl+S, Enter, Esc, Alt+Tab), element_id UIA/popup, launch_app, atau open_url daripada menebak klik koordinat berulang.',
      '3) Post-Action Verification: Periksa status [TERVERIFIKASI] vs [TIDAK BERUBAH] pada riwayat. Aksi baru sukses jika layar/state benar-benar berubah.',
      '4) Anti-Repeat & Loop Guard: Jika klik/aksi gagal mengubah layar atau bolak-balik A↔B, DILARANG mengulang! Diagnosis (cek dialog modal, fokus jendela, atau Edit Mode) lalu GANTI STRATEGI.',
      '5) Zero-Trust & HITL: Jangan mengeksekusi aksi destruktif massal, transfer finansial, atau kirim pesan sensitif tanpa ask_user.',
    ];

    const winSkills = selectRelevantWindowsSkills(activeApp, intent, this.store.skills, 3);
    if (winSkills.promptBlock) {
      tips.push('', winSkills.promptBlock);
    }

    // Include ALL user-edited or custom sections from agent-memory.md (never silently dropped)
    const userCustomMd = this.extractUserCustomMarkdown();
    if (userCustomMd) {
      tips.push(`INSTRUKSI & ATURAN PENGGUNA DARI MEMORY.md (WAJIB DIPATUHI):\n${userCustomMd}`);
    }

    return tips.join('\n');
  }

  /**
   * Pre-Action Retrieval (MEMORY.md §9.1) using the exact 4-term weighted scoring formula
   * plus guaranteed fallback recall for user-saved facts and verified skills.
   */
  retrieveForContext(params: {
    appContext: string;
    intent: string;
    errorHint?: string;
    topK?: number;
  }): RetrievedMemoryContext {
    const topK = params.topK ?? 4;
    const queryText = `${params.intent} ${params.appContext} ${params.errorHint ?? ''}`.trim();
    const now = Date.now();
    const appLower = params.appContext.toLowerCase();

    const scoredSkills = this.store.skills
      .map((skill) => ({
        ...skill,
        score: computeMemoryRetrievalScore({
          queryText,
          candidateText: `${skill.intent} ${skill.appContext} ${skill.strategy} ${skill.procedureSummary} ${skill.lesson}`,
          lastVerifiedAt: skill.lastVerifiedAt,
          successCount: skill.successCount,
          failCount: skill.failCount,
          queryApp: params.appContext,
          candidateApp: skill.appContext,
          now,
        }),
      }))
      .sort((a, b) => b.score - a.score);

    const healthySkills = scoredSkills
      .filter((s) => s.status !== 'degraded' && s.score >= 0.18)
      .slice(0, topK);

    // Fallback: guarantee user-taught or same-app verified skills are not missed due to vocabulary mismatch
    if (healthySkills.length < 2) {
      const includedIds = new Set(healthySkills.map((s) => s.id));
      const fallbackSkills = scoredSkills
        .filter(
          (s) =>
            !includedIds.has(s.id) &&
            s.status === 'verified' &&
            (s.strategy === 'taught_skill' ||
              !s.appContext ||
              s.appContext.toLowerCase() === 'windows' ||
              appLower.includes(s.appContext.toLowerCase()))
        )
        .slice(0, 2 - healthySkills.length);
      healthySkills.push(...fallbackSkills);
    }

    const degradedWarnings = scoredSkills
      .filter((s) => s.status === 'degraded' && s.score >= 0.24)
      .slice(0, 2)
      .map(
        (s) =>
          `- HINDARI strategi "${s.strategy}" untuk "${s.intent}" (sering gagal: ${s.failCount}x). Cari pendekatan baru.`
      );

    const scoredEpisodes = this.store.episodes
      .map((ep) => ({
        ...ep,
        score: computeMemoryRetrievalScore({
          queryText,
          candidateText: `${ep.intent} ${ep.appContext} ${ep.triggerEvent} ${ep.rootCause} ${ep.verifiedResolution}`,
          lastVerifiedAt: ep.lastVerifiedAt,
          successCount: ep.successCount,
          failCount: ep.failCount,
          queryApp: params.appContext,
          candidateApp: ep.appContext,
          now,
        }),
      }))
      .filter((e) => e.score >= 0.18)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    const lines: string[] = [];
    if (healthySkills.length > 0) {
      lines.push('SKILL PROSEDURAL TERPELAJARI (Tier 3 — gunakan jika relevan):');
      for (const s of healthySkills) {
        const rate = Math.round(((s.successCount + 1) / (s.successCount + s.failCount + 2)) * 100);
        lines.push(
          `- [${s.status.toUpperCase()} | ${rate}% | skor ${s.score.toFixed(2)}] (${s.appContext}) ${s.intent}: ${s.procedureSummary}${s.lesson ? ` | Pelajaran: ${s.lesson}` : ''}`
        );
      }
    }
    if (scoredEpisodes.length > 0) {
      lines.push('PENGALAMAN PEMULIHAN EPISODIK (Tier 2):');
      for (const ep of scoredEpisodes) {
        lines.push(
          `- [skor ${ep.score.toFixed(2)}] (${ep.appContext}) Saat "${ep.triggerEvent}" -> Penyebab: ${ep.rootCause} -> Solusi terbukti: ${ep.verifiedResolution}`
        );
      }
    }

    const allScoredFacts = this.store.facts
      .map((f) => ({
        ...f,
        score: computeMemoryRetrievalScore({
          queryText,
          candidateText: `${f.topic} ${f.fact} ${f.appContext}`,
          lastVerifiedAt: f.lastVerifiedAt,
          successCount: f.reinforcementCount,
          failCount: 0,
          queryApp: params.appContext,
          candidateApp: f.appContext,
          now,
        }),
      }))
      .sort((a, b) => b.score - a.score);

    const scoredFacts = allScoredFacts.filter((f) => f.score >= 0.16).slice(0, 4);

    // Guaranteed user-fact recall: always surface up to 3 user-authored facts so personal memory is NEVER dropped
    const factIds = new Set(scoredFacts.map((f) => f.id));
    const userFactsFallback = allScoredFacts
      .filter((f) => !factIds.has(f.id) && f.source === 'user')
      .sort((a, b) => {
        const aGeneral =
          !a.appContext || /^(windows|umum|global|semua)$/i.test(a.appContext) || appLower.includes(a.appContext.toLowerCase());
        const bGeneral =
          !b.appContext || /^(windows|umum|global|semua)$/i.test(b.appContext) || appLower.includes(b.appContext.toLowerCase());
        if (aGeneral !== bGeneral) return aGeneral ? -1 : 1;
        return b.lastVerifiedAt - a.lastVerifiedAt;
      })
      .slice(0, 3);
    scoredFacts.push(...userFactsFallback);

    const matchedAnchors = this.store.anchors
      .filter((a) => {
        const ac = a.appContext.toLowerCase();
        return ac && appLower && (appLower.includes(ac) || ac.includes(appLower.split('—')[0].trim()));
      })
      .sort((a, b) => b.successCount - a.successCount)
      .slice(0, 5);

    if (scoredFacts.length > 0) {
      lines.push('MEMORI SEMANTIK & FAKTA LINGKUNGAN (Tier 4):');
      for (const f of scoredFacts) {
        const srcTag = f.source === 'user' ? ' [USER]' : '';
        lines.push(`- [${f.topic}${srcTag}] ${f.fact}`);
      }
    }

    if (matchedAnchors.length > 0) {
      lines.push('JANGKAR UIA TERPELAJARI DARI PENGAMATAN SEBELUMNYA:');
      for (const a of matchedAnchors) {
        lines.push(
          `- [${a.controlType}] "${a.elementName}"${a.automationId ? ` (autoId:${a.automationId})` : ''} di (~${Math.round(a.normX * 1000)}, ${Math.round(a.normY * 1000)}) [sukses ${a.successCount}x]`
        );
      }
    }

    if (degradedWarnings.length > 0) {
      lines.push('CIRCUIT BREAKER (STRATEGI USANG/GAGAL — HINDARI):');
      lines.push(...degradedWarnings);
    }

    const activeBuiltinSkills = selectRelevantWindowsSkills(
      params.appContext,
      params.intent,
      this.store.skills,
      3
    ).selected.map((s) => s.name);

    return {
      skills: healthySkills,
      episodes: scoredEpisodes,
      facts: scoredFacts,
      anchors: matchedAnchors,
      activeBuiltinSkills,
      degradedWarnings,
      promptBlock: lines.join('\n'),
      totalHints:
        healthySkills.length +
        scoredEpisodes.length +
        scoredFacts.length +
        matchedAnchors.length +
        degradedWarnings.length,
    };
  }

  /**
   * Selective Write Gate for Tier 3 Procedural Skills (MEMORY.md §9.2 & §8.3).
   */
  async recordProceduralSkill(input: {
    appContext: string;
    intent: string;
    strategy: string;
    procedureSummary: string;
    lesson: string;
    succeeded: boolean;
  }): Promise<AgentMemorySkill | null> {
    await this.init();
    const cleanIntent = scrubSensitiveText(input.intent).slice(0, 180);
    const cleanProc = scrubSensitiveText(input.procedureSummary).slice(0, 260);
    const cleanLesson = scrubSensitiveText(input.lesson).slice(0, 220);
    const cleanApp = scrubSensitiveText(input.appContext || 'Windows').slice(0, 80);

    if (!cleanIntent || (!cleanProc && !cleanLesson)) {
      return null;
    }

    const now = Date.now();
    const candidateSigText = `${cleanApp} ${cleanIntent} ${cleanProc}`;

    // Deduplication gate (>0.90 similarity -> reinforce instead of duplicating)
    const match = this.store.skills.find(
      (s) =>
        computeSemanticSimilarity(
          candidateSigText,
          `${s.appContext} ${s.intent} ${s.procedureSummary}`
        ) >= this.parameters.dedupSimilarityThreshold
    );

    if (match) {
      if (input.succeeded) {
        match.successCount += 1;
        match.reinforcementCount += 1;
        match.lastVerifiedAt = now;
        if (cleanLesson && cleanLesson.length > match.lesson.length) {
          match.lesson = cleanLesson;
        }
      } else {
        match.failCount += 1;
      }
      this.recomputeSkillStatus(match);
      await this.persistStore();
      return match;
    }

    if (!input.succeeded) {
      return null;
    }

    const created: AgentMemorySkill = {
      id: `skill-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      appContext: cleanApp,
      intent: cleanIntent,
      strategy: input.strategy || 'adaptive',
      procedureSummary: cleanProc,
      lesson: cleanLesson,
      status: 'candidate',
      successCount: 1,
      failCount: 0,
      reinforcementCount: 1,
      createdAt: now,
      lastVerifiedAt: now,
    };
    this.recomputeSkillStatus(created);
    this.store.skills.unshift(created);
    if (this.store.skills.length > 80) {
      this.store.skills = this.store.skills.slice(0, 80);
    }
    this.store.totalRunsLearned += 1;
    await this.persistStore();
    return created;
  }

  /**
   * Selective Write Gate for Tier 2 Episodic Error-Recovery Memory (MEMORY.md §6.2 & §9.2).
   */
  async recordEpisode(input: {
    appContext: string;
    intent: string;
    triggerEvent: string;
    rootCause: string;
    verifiedResolution: string;
    verificationProof: string;
  }): Promise<AgentMemoryEpisode | null> {
    await this.init();
    const cleanTrigger = scrubSensitiveText(input.triggerEvent).slice(0, 180);
    const cleanResolution = scrubSensitiveText(input.verifiedResolution).slice(0, 240);
    if (!cleanTrigger || !cleanResolution) {
      return null;
    }

    const now = Date.now();
    const cleanApp = scrubSensitiveText(input.appContext || 'Windows').slice(0, 80);
    const cleanIntent = scrubSensitiveText(input.intent).slice(0, 160);
    const cleanCause = scrubSensitiveText(input.rootCause).slice(0, 180);
    const cleanProof = scrubSensitiveText(input.verificationProof).slice(0, 120);

    const match = this.store.episodes.find(
      (e) =>
        computeSemanticSimilarity(
          `${cleanApp} ${cleanTrigger} ${cleanResolution}`,
          `${e.appContext} ${e.triggerEvent} ${e.verifiedResolution}`
        ) >= this.parameters.dedupSimilarityThreshold
    );

    if (match) {
      match.successCount += 1;
      match.reinforcementCount += 1;
      match.lastVerifiedAt = now;
      match.verificationProof = cleanProof || match.verificationProof;
      await this.persistStore();
      return match;
    }

    const ep: AgentMemoryEpisode = {
      id: `ep-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      lastVerifiedAt: now,
      appContext: cleanApp,
      intent: cleanIntent,
      triggerEvent: cleanTrigger,
      rootCause: cleanCause || 'Strategi awal tidak mengubah state UI',
      verifiedResolution: cleanResolution,
      verificationProof: cleanProof || 'Perubahan layar terverifikasi',
      successCount: 1,
      failCount: 0,
      reinforcementCount: 1,
    };
    this.store.episodes.unshift(ep);
    if (this.store.episodes.length > 100) {
      this.store.episodes = this.store.episodes.slice(0, 100);
    }
    await this.persistStore();
    return ep;
  }

  /**
   * Circuit Breaker Feedback (MEMORY.md §8.3): updates health of skills applied during a run.
   */
  async recordSkillFeedback(skillIds: Iterable<string>, succeeded: boolean): Promise<void> {
    await this.init();
    let dirty = false;
    const now = Date.now();
    for (const id of skillIds) {
      const skill = this.store.skills.find((s) => s.id === id);
      if (!skill) continue;
      if (succeeded) {
        skill.successCount += 1;
        skill.reinforcementCount += 1;
        skill.lastVerifiedAt = now;
      } else {
        skill.failCount += 1;
      }
      this.recomputeSkillStatus(skill);
      dirty = true;
    }
    if (dirty) {
      await this.persistStore();
    }
  }

  private recomputeSkillStatus(skill: AgentMemorySkill): void {
    const total = skill.successCount + skill.failCount;
    const failRate = total > 0 ? skill.failCount / total : 0;
    const successRate = total > 0 ? skill.successCount / total : 0;

    if (skill.failCount >= 2 && failRate > this.parameters.circuitBreakerFailRate) {
      skill.status = 'degraded';
    } else if (
      skill.successCount >= this.parameters.skillPromotionSuccesses &&
      successRate >= 0.8
    ) {
      skill.status = 'verified';
    } else {
      skill.status = 'candidate';
    }
  }

  /**
   * Offline Sleep Cycle Consolidation & Decay (MEMORY.md §9.3).
   * Promotes recurring episodes into Tier 3 skills and degrades stale unverified entries.
   */
  async consolidate(): Promise<{ promoted: number; decayed: number; snapshot: AgentMemorySnapshot }> {
    await this.init();
    const now = Date.now();
    const decayMs = this.parameters.decayDays * 24 * 60 * 60 * 1000;
    let promoted = 0;
    let decayed = 0;

    for (const ep of this.store.episodes) {
      if (ep.reinforcementCount >= 2) {
        const exists = this.store.skills.some(
          (s) =>
            computeSemanticSimilarity(
              `${ep.appContext} ${ep.intent} ${ep.verifiedResolution}`,
              `${s.appContext} ${s.intent} ${s.procedureSummary}`
            ) >= 0.78
        );
        if (!exists) {
          this.store.skills.unshift({
            id: `skill-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            appContext: ep.appContext,
            intent: ep.intent || ep.triggerEvent,
            strategy: 'recovery',
            procedureSummary: ep.verifiedResolution,
            lesson: `Dipromosikan dari episode pemulihan: ${ep.rootCause}`,
            status: 'verified',
            successCount: ep.successCount,
            failCount: ep.failCount,
            reinforcementCount: ep.reinforcementCount,
            createdAt: now,
            lastVerifiedAt: ep.lastVerifiedAt,
          });
          promoted += 1;
        }
      }
    }

    for (const skill of this.store.skills) {
      if (now - skill.lastVerifiedAt > decayMs && skill.status !== 'degraded') {
        skill.status = 'degraded';
        decayed += 1;
      }
    }

    this.store.lastConsolidatedAt = now;
    await this.persistStore();
    return { promoted, decayed, snapshot: this.getSnapshot() };
  }

  /**
   * Explicitly teaches or saves a verified Windows skill (from user instruction or agent self-discovery).
   */
  async teachSkill(input: {
    appContext: string;
    intent: string;
    procedureSummary: string;
    lesson?: string;
    strategy?: string;
  }): Promise<AgentMemorySnapshot> {
    await this.init();
    const cleanApp = scrubSensitiveText(input.appContext || 'Windows').slice(0, 80);
    const cleanIntent = scrubSensitiveText(input.intent).slice(0, 180);
    const cleanProc = scrubSensitiveText(input.procedureSummary).slice(0, 300);
    const cleanLesson = scrubSensitiveText(input.lesson || 'Dipelajari langsung dari pengajaran/pengamatan.').slice(0, 220);

    if (!cleanIntent || !cleanProc) {
      throw new Error('Nama skill dan prosedur langkah tidak boleh kosong.');
    }

    const now = Date.now();
    const match = this.store.skills.find(
      (s) =>
        computeSemanticSimilarity(
          `${cleanApp} ${cleanIntent}`,
          `${s.appContext} ${s.intent}`
        ) >= 0.82
    );

    if (match) {
      match.procedureSummary = cleanProc;
      match.lesson = cleanLesson;
      match.successCount = Math.max(match.successCount + 1, this.parameters.skillPromotionSuccesses);
      match.reinforcementCount += 1;
      match.lastVerifiedAt = now;
      match.status = 'verified';
    } else {
      this.store.skills.unshift({
        id: `skill-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        appContext: cleanApp,
        intent: cleanIntent,
        strategy: input.strategy || 'taught_skill',
        procedureSummary: cleanProc,
        lesson: cleanLesson,
        status: 'verified',
        successCount: Math.max(2, this.parameters.skillPromotionSuccesses),
        failCount: 0,
        reinforcementCount: 1,
        createdAt: now,
        lastVerifiedAt: now,
      });
      if (this.store.skills.length > 100) {
        this.store.skills = this.store.skills.slice(0, 100);
      }
      this.store.totalRunsLearned += 1;
    }

    await this.persistStore();
    return this.getSnapshot();
  }

  /**
   * Persists a durable environmental or user fact into Tier 4 Semantic Memory.
   */
  async rememberFact(input: {
    topic: string;
    fact: string;
    appContext?: string;
    source?: 'user' | 'observation';
  }): Promise<AgentMemorySnapshot> {
    await this.init();
    const cleanTopic = scrubSensitiveText(input.topic || 'Fakta').slice(0, 80);
    const cleanFact = scrubSensitiveText(input.fact).slice(0, 280);
    const cleanApp = scrubSensitiveText(input.appContext || 'Windows').slice(0, 80);

    if (!cleanFact || cleanFact.includes('[REDACTED')) {
      return this.getSnapshot();
    }

    const now = Date.now();
    const match = this.store.facts.find(
      (f) =>
        computeSemanticSimilarity(`${cleanTopic} ${cleanFact}`, `${f.topic} ${f.fact}`) >= 0.82
    );

    if (match) {
      match.fact = cleanFact;
      match.reinforcementCount += 1;
      match.confidence = Math.min(1, match.confidence + 0.1);
      match.lastVerifiedAt = now;
    } else {
      this.store.facts.unshift({
        id: `fact-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        topic: cleanTopic,
        fact: cleanFact,
        appContext: cleanApp,
        source: input.source || 'observation',
        confidence: input.source === 'user' ? 1.0 : 0.78,
        reinforcementCount: 1,
        createdAt: now,
        lastVerifiedAt: now,
      });
      if (this.store.facts.length > 120) {
        this.store.facts = this.store.facts.slice(0, 120);
      }
    }

    await this.persistStore();
    return this.getSnapshot();
  }

  /**
   * Continuous Observation Learner: learns reliable UIA anchors & effective shortcuts
   * automatically whenever a step produces a verified state change.
   */
  async recordObservation(input: {
    appContext: string;
    action: CursorAgentAction;
    matchedElement?: DesktopUiElementInfo;
    stateChanged: boolean;
    diffPct: number;
  }): Promise<void> {
    if (!input.stateChanged) return;
    await this.init();

    const cleanApp = scrubSensitiveText(input.appContext || 'Windows').split('—')[0].trim().slice(0, 64);
    const now = Date.now();
    let dirty = false;

    // 1. Learn reliable UIA control anchors on verified click/double_click
    if (
      input.matchedElement &&
      input.matchedElement.name &&
      (input.action.action === 'click' || input.action.action === 'double_click')
    ) {
      const el = input.matchedElement;
      const cleanName = scrubSensitiveText(el.name).slice(0, 72);
      if (cleanName && !cleanName.includes('[REDACTED')) {
        const existing = this.store.anchors.find(
          (a) =>
            a.appContext.toLowerCase() === cleanApp.toLowerCase() &&
            ((el.automationId && a.automationId === el.automationId) ||
              a.elementName.toLowerCase() === cleanName.toLowerCase())
        );
        const cx = Number((el.normX + el.normW / 2).toFixed(4));
        const cy = Number((el.normY + el.normH / 2).toFixed(4));
        if (existing) {
          existing.successCount += 1;
          existing.normX = cx;
          existing.normY = cy;
          existing.lastVerifiedAt = now;
        } else {
          this.store.anchors.unshift({
            id: `anc-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            appContext: cleanApp,
            elementName: cleanName,
            automationId: el.automationId || undefined,
            controlType: el.controlType,
            normX: cx,
            normY: cy,
            successCount: 1,
            lastVerifiedAt: now,
          });
          if (this.store.anchors.length > 120) {
            this.store.anchors = this.store.anchors.slice(0, 120);
          }
        }
        dirty = true;
      }
    }

    // 2. Auto-consolidate periodically every 5 learned runs
    if (this.store.totalRunsLearned > 0 && this.store.totalRunsLearned % 5 === 0) {
      const lastCons = this.store.lastConsolidatedAt ?? 0;
      if (now - lastCons > 60_000) {
        await this.consolidate();
        return;
      }
    }

    if (dirty) {
      await this.persistStore();
    }
  }

  exportPortableBundle(customPlaybooks: PortablePlaybookEntry[] = []): PortableSkillBundle {
    return createPortableSkillBundle({
      skills: this.store.skills,
      facts: this.store.facts ?? [],
      customPlaybooks,
      sourceVersion: 'frameMuse-v8',
    });
  }

  async importPortableBundle(rawJson: string): Promise<{
    result: SkillBundleMergeResult;
    playbooksToSave: PortablePlaybookEntry[];
    snapshot: AgentMemorySnapshot;
  }> {
    await this.init();
    const validated = parseAndValidateSkillBundle(rawJson);
    if (!validated.ok || !validated.bundle) {
      return {
        result: {
          ok: false,
          importedSkills: 0,
          upgradedSkills: 0,
          skippedSkills: 0,
          importedFacts: 0,
          skippedFacts: 0,
          importedPlaybooks: 0,
          warnings: validated.warnings,
          error: validated.error || 'Bundle tidak valid.',
        },
        playbooksToSave: [],
        snapshot: this.getSnapshot(),
      };
    }

    const merged = mergeSkillBundleIntoLists({
      existingSkills: this.store.skills,
      existingFacts: this.store.facts ?? [],
      bundle: validated.bundle,
    });
    this.store.skills = merged.skills;
    this.store.facts = merged.facts;
    await this.persistStore();

    return {
      result: {
        ok: true,
        importedSkills: merged.importedSkills,
        upgradedSkills: merged.upgradedSkills,
        skippedSkills: merged.skippedSkills,
        importedFacts: merged.importedFacts,
        skippedFacts: merged.skippedFacts,
        importedPlaybooks: validated.bundle.customPlaybooks.length,
        warnings: validated.warnings,
      },
      playbooksToSave: validated.bundle.customPlaybooks,
      snapshot: this.getSnapshot(),
    };
  }
}
