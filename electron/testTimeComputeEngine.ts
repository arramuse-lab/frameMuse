import type {
  CursorAgentAction,
  CursorAgentStepLog,
  DesktopUiElementInfo,
  ReasoningEffortLevel,
} from './types';
import {
  critiqueProposedAction,
  type MultiAgentSessionState,
} from './multiAgentOrchestrator';
import { healStaleUiTarget } from './selfHealingEngine';

export type SpecialistLens = 'deterministic_cli' | 'precision_uia_dom' | 'lateral_recovery';

export interface CandidateSpec {
  id: string;
  lens: SpecialistLens;
  temperature: number;
  lensInstruction: string;
}

export interface TestTimeComputePlan {
  effort: ReasoningEffortLevel;
  enabled: boolean;
  candidateCount: number;
  candidates: CandidateSpec[];
  enableDeepDeliberation: boolean;
  enableRefinementPass: boolean;
  minAcceptableScore: number;
  lockModel: boolean;
  label: string;
}

export interface ScoredCandidate {
  spec: CandidateSpec;
  action: CursorAgentAction;
  score: number; // 0..100
  criticApproved: boolean;
  criticReason: string;
  groundingStatus: 'verified_uia' | 'healed_uia' | 'deterministic_tool' | 'raw_visual' | 'hallucinated_id';
  reasons: string[];
}

export interface TournamentResult {
  winner: ScoredCandidate;
  allCandidates: ScoredCandidate[];
  consensusCount: number;
  needsRefinement: boolean;
  telemetryLabel: string;
}

/**
 * Detects fast/lightweight models (e.g. gemini-3.5-flash-lite, gpt-4o-mini, small local VLMs)
 * that benefit dramatically from parallel Test-Time Compute (Best-of-N + Verifier).
 */
export function isLightweightModel(model: string): boolean {
  const m = (model || '').toLowerCase();
  return /\b(flash-lite|lite|mini|helium|nano|haiku|7b|8b|3b|4b)\b/i.test(m);
}

/**
 * Computes the optimal Test-Time Compute (TTC) plan for the current step.
 * In `extra_high` mode (especially on `gemini-3.5-flash-lite`), runs parallel Best-of-3
 * specialist candidates + deterministic Verifier tournament + optional Self-Critique Refinement
 * while staying 100% on the configured Flash-Lite API.
 */
export function resolveTestTimeComputePlan(params: {
  provider?: 'gemini' | 'openai' | 'openai-compatible';
  model: string;
  reasoningEffort: ReasoningEffortLevel;
  lockConfiguredModel: boolean;
  cognitiveMode: 'system1_fast' | 'system2_deep';
  step: number;
  noChangeStreak: number;
  replanCount: number;
}): TestTimeComputePlan {
  const lite = isLightweightModel(params.model);
  const isHardStep =
    params.cognitiveMode === 'system2_deep' ||
    params.noChangeStreak >= 1 ||
    params.replanCount >= 1 ||
    params.step === 1;

  if (params.reasoningEffort === 'balanced' && !isHardStep) {
    return {
      effort: 'balanced',
      enabled: false,
      candidateCount: 1,
      candidates: [
        {
          id: 'c1',
          lens: 'deterministic_cli',
          temperature: 0.2,
          lensInstruction: '',
        },
      ],
      enableDeepDeliberation: false,
      enableRefinementPass: false,
      minAcceptableScore: 55,
      lockModel: params.lockConfiguredModel,
      label: 'Standard',
    };
  }

  // Local/custom OpenAI-compatible endpoints (e.g. Ollama single-GPU) run 1 deep-deliberation pass
  // to avoid GPU queue contention; cloud Gemini/OpenAI APIs run full parallel Best-of-N tournaments.
  const allowParallelCloud = params.provider !== 'openai-compatible';
  const wantThree =
    allowParallelCloud && params.reasoningEffort === 'extra_high' && (lite || isHardStep);
  const wantTwo =
    allowParallelCloud &&
    (params.reasoningEffort === 'high' ||
      (params.reasoningEffort === 'extra_high' && !wantThree) ||
      (lite && isHardStep));

  const candidates: CandidateSpec[] = [
    {
      id: 'c1-det',
      lens: 'deterministic_cli',
      temperature: 0.12,
      lensInstruction:
        'LENSA SPESIALIS 1 (Deterministic CLI/Shortcut): Utamakan 1 aksi deterministik paling cepat & pasti berhasil (`run_command` read-only/aman, `press_key` shortcut native Windows/app, `batch_actions`, atau `dom_action`) dibanding klik koordinat manual.',
    },
  ];

  if (wantTwo || wantThree) {
    candidates.push({
      id: 'c2-uia',
      lens: 'precision_uia_dom',
      temperature: 0.22,
      lensInstruction:
        'LENSA SPESIALIS 2 (Precision UIA/DOM Grounding): Fokus pada verifikasi ketat elemen UI nyata (`element_id` dari daftar Set-of-Mark atau `dom_id`/`dom_selector` nyata). Dilarang mengarang ID yang tidak ada di daftar!',
    });
  }

  if (wantThree) {
    candidates.push({
      id: 'c3-lat',
      lens: 'lateral_recovery',
      temperature: 0.34,
      lensInstruction:
        'LENSA SPESIALIS 3 (Deep Frontier Strategist): Lakukan pre-mortem kegagalan: cek apakah fokus jendela benar, ada dialog tersembunyi, atau perlu jalur alternatif/dekomposisi sub-tujuan lebih cerdas.',
    });
  }

  const count = candidates.length;
  return {
    effort: params.reasoningEffort,
    enabled: count > 1 || params.reasoningEffort === 'extra_high',
    candidateCount: count,
    candidates,
    enableDeepDeliberation: params.reasoningEffort === 'extra_high' || (params.reasoningEffort === 'high' && isHardStep),
    enableRefinementPass: params.reasoningEffort === 'extra_high',
    minAcceptableScore: params.reasoningEffort === 'extra_high' ? 68 : 58,
    lockModel: params.lockConfiguredModel || (params.reasoningEffort === 'extra_high' && lite),
    label:
      params.reasoningEffort === 'extra_high'
        ? `TTC Extra-High (Best-of-${count})`
        : `TTC High (Best-of-${count})`,
  };
}

/**
 * 6-Stage Frontier Deliberation Scaffold injected into Flash-Lite / lightweight models
 * so they emulate extra-high-effort structured reasoning before emitting JSON.
 */
export function buildExtraHighDeliberationBlock(lensInstruction?: string): string {
  const lines = [
    'PROTOKOL PENALARAN EXTRA-HIGH EFFORT (TEST-TIME COMPUTE — WAJIB DIIKUTI SEBELUM OUTPUT JSON):',
    '1. Audit Delta Layar: Bandingkan frame sekarang vs langkah sebelumnya — apa yang sudah tercapai dan apa penghalang nyatanya?',
    '2. Dekomposisi Jalur Terpendek: Bisakah tugas ini diselesaikan dalam 1 langkah deterministik (`run_command`, `dom_action`, `press_key`, `batch_actions`) daripada banyak klik visual?',
    '3. Pre-Mortem Kegagalan: Sebelum memilih aksi, bayangkan 1 alasan paling mungkin aksi ini gagal (fokus jendela salah, dialog modal aktif, ID stale, atau syntax) lalu cegah di dalam aksi.',
    '4. Bukti Grounding Ketat: Hanya gunakan `element_id` / `dom_id` yang benar-benar tertulis pada daftar observasi aktif; isi `verification_check` dan `fallback_plan`.',
    '5. Keamanan & Privasi: Nol aksi destruktif tanpa izin; jika ada CAPTCHA, wajib `ask_user` (jeda HITL).',
  ];
  if (lensInstruction) {
    lines.push(`6. ${lensInstruction}`);
  }
  return lines.join('\n');
}

function actionSignature(action: CursorAgentAction): string {
  if (action.action === 'run_command') {
    return `cmd:${(action.command ?? '').trim().toLowerCase().slice(0, 60)}`;
  }
  if (action.action === 'press_key') {
    return `key:${action.ctrl ? 'C+' : ''}${action.alt ? 'A+' : ''}${action.shift ? 'S+' : ''}${(action.key ?? '').toLowerCase()}`;
  }
  if (action.action === 'dom_action') {
    return `dom:${action.dom_op ?? ''}:${action.dom_id ?? action.dom_selector ?? ''}`;
  }
  if (action.element_id) {
    return `${action.action}:id:${action.element_id.toLowerCase()}`;
  }
  if (typeof action.x === 'number' && typeof action.y === 'number') {
    return `${action.action}:xy:${Math.round(action.x / 35)}:${Math.round(action.y / 35)}`;
  }
  return `${action.action}:${(action.app_target ?? action.url ?? '').toLowerCase()}`;
}

/**
 * Deterministic 7-Criterion Frontier Verifier:
 * Scores each candidate action (0..100) using objective OS/UIA/DAG/Critic/Bandit signals.
 */
export function scoreCandidateAction(params: {
  spec: CandidateSpec;
  action: CursorAgentAction;
  uiElements: DesktopUiElementInfo[];
  multiAgentSession: MultiAgentSessionState;
  step: number;
  noChangeStreak: number;
  recentSteps: CursorAgentStepLog[];
  blockedOnCurrentScreen: string[];
  topEmpiricalStrategy?: string;
  avoidEmpiricalStrategy?: string;
}): ScoredCandidate {
  let score = 50;
  const reasons: string[] = [];
  const { action, uiElements, multiAgentSession } = params;

  // 1. Critic Pre-Flight Audit
  const critic = critiqueProposedAction({
    action,
    session: multiAgentSession,
    step: params.step,
    noChangeStreak: params.noChangeStreak,
    recentSteps: params.recentSteps,
  });
  if (critic.approved && critic.severity === 'ok') {
    score += 18;
    reasons.push('+18 Critic OK');
  } else if (critic.approved && critic.severity === 'warn') {
    score += 4;
    reasons.push('+4 Critic Warn');
  } else {
    score -= 48;
    reasons.push('-48 Critic Block');
  }

  // 2. Blocked / Duplicate Action Penalty
  const sig = actionSignature(action);
  const isBlocked = params.blockedOnCurrentScreen.some((b) =>
    b.toLowerCase().includes(action.action.toLowerCase()) &&
    (action.element_id ? b.toLowerCase().includes(action.element_id.toLowerCase()) : false)
  );
  if (isBlocked) {
    score -= 45;
    reasons.push('-45 Aksi diblokir Loop Guard');
  }

  // 3. Tool Determinism & Grounding Verification
  let groundingStatus: ScoredCandidate['groundingStatus'] = 'raw_visual';
  if (
    action.action === 'run_command' ||
    action.action === 'dom_action' ||
    action.action === 'press_key' ||
    action.action === 'batch_actions' ||
    action.action === 'launch_app' ||
    action.action === 'open_url' ||
    action.action === 'window_control'
  ) {
    score += 14;
    groundingStatus = 'deterministic_tool';
    reasons.push(`+14 Deterministik (${action.action})`);
  } else if (action.element_id) {
    const exactMatch = uiElements.some(
      (el) => el.id.toLowerCase() === action.element_id!.toLowerCase()
    );
    if (exactMatch || /^m\d+$/i.test(action.element_id)) {
      score += 15;
      groundingStatus = 'verified_uia';
      reasons.push(`+15 UIA/SoM terverifikasi (${action.element_id})`);
    } else {
      const healed = healStaleUiTarget(action, uiElements);
      if (healed) {
        score += 6;
        groundingStatus = 'healed_uia';
        reasons.push('+6 UIA dipulihkan semantik');
      } else if (uiElements.length > 0) {
        score -= 26;
        groundingStatus = 'hallucinated_id';
        reasons.push(`-26 element_id "${action.element_id}" tidak ada di observasi`);
      }
    }
  } else if (action.action === 'click' || action.action === 'double_click') {
    if (uiElements.length >= 4) {
      score -= 8;
      reasons.push('-8 Klik koordinat mentah saat UIA tersedia');
    }
  }

  // 4. Planner DAG Preferred-Tool Alignment
  const activeNode = multiAgentSession.nodes[multiAgentSession.activeNodeIndex];
  if (activeNode) {
    const pref = activeNode.preferredTool;
    const aligned =
      (pref === 'shell' && action.action === 'run_command') ||
      (pref === 'dom' && (action.action === 'dom_action' || action.action === 'open_url')) ||
      (pref === 'shortcut' && (action.action === 'press_key' || action.action === 'batch_actions')) ||
      (pref === 'uia' && Boolean(action.element_id));
    if (aligned) {
      score += 10;
      reasons.push(`+10 Selaras DAG (${pref})`);
    }
  }

  // 5. Empirical Strategy Bandit Alignment
  if (params.topEmpiricalStrategy && action.strategy === params.topEmpiricalStrategy) {
    score += 8;
    reasons.push(`+8 Strategi pemenang empiris (${action.strategy})`);
  } else if (params.avoidEmpiricalStrategy && action.strategy === params.avoidEmpiricalStrategy) {
    score -= 12;
    reasons.push(`-12 Strategi rentan gagal (${action.strategy})`);
  }

  // 6. Structured Metacognition Quality (verification_check + fallback_plan + concise thought)
  if (action.verification_check && action.verification_check.trim().length >= 8) {
    score += 4;
  }
  if (action.fallback_plan && action.fallback_plan.trim().length >= 8) {
    score += 4;
  }
  if (!action.thought || action.thought.trim().length < 6) {
    score -= 6;
  }

  // Ensure signature variable is referenced cleanly
  void sig;

  return {
    spec: params.spec,
    action,
    score: Math.max(0, Math.min(100, Math.round(score))),
    criticApproved: critic.approved,
    criticReason: critic.reason,
    groundingStatus,
    reasons,
  };
}

/**
 * Runs the Best-of-N Verifier Tournament with Self-Consistency Consensus bonus.
 */
export function selectBestCandidateFromTournament(
  scored: ScoredCandidate[],
  minAcceptableScore = 68
): TournamentResult {
  if (scored.length === 0) {
    throw new Error('Tidak ada kandidat aksi valid dari Test-Time Compute.');
  }

  // Count self-consistency agreement across independent parallel candidates
  const sigCounts = new Map<string, number>();
  for (const item of scored) {
    const sig = actionSignature(item.action);
    sigCounts.set(sig, (sigCounts.get(sig) ?? 0) + 1);
  }

  const adjusted = scored.map((item) => {
    const sig = actionSignature(item.action);
    const votes = sigCounts.get(sig) ?? 1;
    if (votes >= 2 && item.criticApproved) {
      const bonus = Math.min(14, (votes - 1) * 10);
      return {
        ...item,
        score: Math.min(100, item.score + bonus),
        reasons: [...item.reasons, `+${bonus} Konsensus ${votes}/${scored.length} kandidat`],
      };
    }
    return item;
  });

  adjusted.sort((a, b) => b.score - a.score);
  const winner = adjusted[0];
  const winnerVotes = sigCounts.get(actionSignature(winner.action)) ?? 1;
  const needsRefinement = !winner.criticApproved || winner.score < minAcceptableScore;

  return {
    winner,
    allCandidates: adjusted,
    consensusCount: winnerVotes,
    needsRefinement,
    telemetryLabel: `TTC Best-of-${scored.length} · Skor ${winner.score}/100${winnerVotes >= 2 ? ` · Konsensus ${winnerVotes}x` : ''}`,
  };
}

/**
 * Builds a surgical Self-Critique Refinement instruction when even the tournament winner
 * falls below the frontier quality bar.
 */
export function buildVerifierRefinementPrompt(winner: ScoredCandidate): string {
  return [
    `SELF-CRITIQUE REFINEMENT (Skor kandidat terbaik baru ${winner.score}/100):`,
    `- Kandidat sebelumnya: aksi \`${winner.action.action}\` (${winner.groundingStatus}).`,
    `- Audit Verifier: ${winner.reasons.join('; ')}.`,
    `- Catatan Critic: ${winner.criticReason}`,
    'Perbaiki menjadi 1 aksi JSON yang jauh lebih akurat, terverifikasi pada elemen UI/DOM nyata atau jalur deterministik PowerShell/shortcut, serta isi `verification_check` dan `fallback_plan`.',
  ].join('\n');
}
