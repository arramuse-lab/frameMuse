import type {
  CursorAgentAction,
  CursorAgentStepLog,
  DailyTaskBlueprint,
  DesktopPopupNotice,
} from './types';

export type DagNodeStatus = 'pending' | 'active' | 'verified' | 'failed' | 'skipped';

export interface PlannerDagNode {
  id: string;
  index: number;
  title: string;
  preferredTool: 'shell' | 'dom' | 'shortcut' | 'uia' | 'visual' | 'hybrid';
  verificationCriteria: string;
  status: DagNodeStatus;
  attempts: number;
}

export interface CriticPreFlightVerdict {
  approved: boolean;
  severity: 'ok' | 'warn' | 'block';
  reason: string;
  suggestedCorrection?: string;
}

export interface VerifierPostFlightReport {
  nodeCompleted: boolean;
  verifierScore: number; // 0..100
  summary: string;
  shouldReplan: boolean;
}

export interface MultiAgentSessionState {
  nodes: PlannerDagNode[];
  activeNodeIndex: number;
  criticInterventions: number;
  lastCriticVerdict: string;
  verifierScore: number;
  replanCount: number;
}

/**
 * Planner Agent: Decomposes any user prompt + DailyTaskBlueprint into a structured,
 * verifiable Goal DAG with explicit preferred tools and verification criteria.
 */
export function createMultiAgentPlan(
  prompt: string,
  blueprint: DailyTaskBlueprint
): MultiAgentSessionState {
  const rawSteps =
    blueprint.goalPlan.length > 0
      ? blueprint.goalPlan
      : [
          `Pahami konteks layar/sistem untuk: ${prompt.slice(0, 80)}`,
          'Eksekusi langkah inti menggunakan jalur tercepat (CLI / DOM / Shortcut / UIA).',
          'Verifikasi hasil akhir sebelum menyelesaikan tugas.',
        ];

  const nodes: PlannerDagNode[] = rawSteps.map((stepText, idx) => {
    const lower = stepText.toLowerCase();
    let preferredTool: PlannerDagNode['preferredTool'] = 'hybrid';
    if (/\b(powershell|run_command|git|ffmpeg|ffprobe|inspeksi|cek|get-childitem)\b/i.test(lower)) {
      preferredTool = 'shell';
    } else if (/\b(browser|web|url|situs|canva|dom|halaman)\b/i.test(lower)) {
      preferredTool = 'dom';
    } else if (/\b(ctrl\+|alt\+|shortcut|snap_left|snap_right|lock|ripple|tidy up)\b/i.test(lower)) {
      preferredTool = 'shortcut';
    } else if (/\b(klik|tombol|panel|dialog|toolbar)\b/i.test(lower)) {
      preferredTool = 'uia';
    }

    const verificationCriteria =
      blueprint.qualityRubric[Math.min(idx, Math.max(0, blueprint.qualityRubric.length - 1))] ||
      'Terjadi perubahan state layar/output yang relevan dan terverifikasi.';

    return {
      id: `dag-${idx + 1}`,
      index: idx,
      title: stepText,
      preferredTool,
      verificationCriteria,
      status: idx === 0 ? 'active' : 'pending',
      attempts: 0,
    };
  });

  return {
    nodes,
    activeNodeIndex: 0,
    criticInterventions: 0,
    lastCriticVerdict: 'Planner DAG siap — Critic aktif mengawal setiap aksi.',
    verifierScore: 100,
    replanCount: 0,
  };
}

function quickActionKey(action: CursorAgentAction): string {
  if (action.element_id) return `${action.action}:el:${action.element_id.toLowerCase()}`;
  if (action.action === 'press_key') {
    return `key:${action.ctrl ? 'C' : ''}${action.alt ? 'A' : ''}${action.shift ? 'S' : ''}:${(action.key ?? '').toLowerCase()}`;
  }
  if (typeof action.x === 'number' && typeof action.y === 'number') {
    return `${action.action}:${Math.round(action.x / 35)}:${Math.round(action.y / 35)}`;
  }
  return `${action.action}:${(action.app_target ?? action.command ?? action.text ?? '').slice(0, 32).toLowerCase()}`;
}

/**
 * Critic Agent (Pre-Flight Audit): Independently reviews the Executor's proposed action
 * BEFORE it touches the OS to prevent premature `done`, risky actions, low-confidence loops,
 * ping-pong oscillation, ignored blocking Windows modal popups, or inefficient visual clicking.
 */
export function critiqueProposedAction(params: {
  action: CursorAgentAction;
  session: MultiAgentSessionState;
  step: number;
  noChangeStreak: number;
  recentSteps: CursorAgentStepLog[];
  activePopups?: DesktopPopupNotice[];
}): CriticPreFlightVerdict {
  const { action, session, step, noChangeStreak, recentSteps, activePopups } = params;
  const activeNode = session.nodes[session.activeNodeIndex];

  // 1. Prevent premature `done` on step 1 for multi-step plans unless a shell/inspection output already answered it
  if (action.action === 'done' && step === 1 && session.nodes.length >= 4) {
    const hasExecutedAction = recentSteps.some((s) => s.status === 'executed');
    const msg = (action.message ?? '').trim();
    if (!hasExecutedAction && msg.length < 40) {
      return {
        approved: false,
        severity: 'block',
        reason:
          'Critic menolak `done` prematur pada langkah 1: belum ada aksi eksekusi/verifikasi nyata untuk rencana multi-langkah.',
        suggestedCorrection:
          'Jalankan minimal langkah 1 pada Planner DAG (mis. run_command / launch_app / batch_actions) dan verifikasi hasilnya dulu.',
      };
    }
  }

  // 2. Popup-First Audit: catch clicking behind an active Windows modal dialog!
  const modalPopups = (activePopups ?? []).filter(
    (p) => p.kind === 'modal_dialog' && p.buttons.length > 0
  );
  if (
    modalPopups.length > 0 &&
    (action.action === 'click' || action.action === 'double_click') &&
    (!action.element_id || !action.element_id.startsWith('popup-'))
  ) {
    const topModal = modalPopups[0];
    const buttonsList = topModal.buttons
      .slice(0, 4)
      .map((b) => `[${b.id}] "${b.name}"`)
      .join(', ');
    if (noChangeStreak >= 1 || (action.element_id && action.element_id.startsWith('uia-'))) {
      return {
        approved: false,
        severity: 'block',
        reason: `Critic mendeteksi Popup Modal Windows "${topModal.title}" sedang aktif memblokir jendela utama.`,
        suggestedCorrection: `Tangani popup terlebih dahulu menggunakan element_id ${buttonsList} atau tombol Enter/Escape (atau ask_user jika butuh keputusan pengguna).`,
      };
    }
  }

  // 3. Catch repeated identical/nearby raw coordinate clicks across last 2 failed steps
  if (
    noChangeStreak >= 1 &&
    (action.action === 'click' || action.action === 'double_click') &&
    !action.element_id &&
    recentSteps.length > 0
  ) {
    const recentFailed = recentSteps.slice(-2).filter((s) => s.stateChanged === false);
    const matched = recentFailed.find(
      (prev) =>
        prev.action.action === action.action &&
        typeof prev.action.x === 'number' &&
        typeof action.x === 'number' &&
        Math.hypot(prev.action.x - action.x, (prev.action.y ?? 0) - (action.y ?? 0)) <= 38
    );
    if (matched) {
      return {
        approved: false,
        severity: 'block',
        reason:
          'Critic memblokir pengulangan klik koordinat visual yang sama setelah layar tidak berubah.',
        suggestedCorrection:
          'Gunakan Set-of-Mark `element_id` / `popup-*`, `dom_action`, shortcut keyboard (`press_key`), atau `run_command`.',
      };
    }
  }

  // 4. Catch A -> B -> A -> B oscillation early
  if (
    recentSteps.length >= 3 &&
    action.action !== 'scroll' &&
    action.action !== 'done' &&
    action.action !== 'ask_user'
  ) {
    const kNow = quickActionKey(action);
    const k1 = quickActionKey(recentSteps[recentSteps.length - 1].action);
    const k2 = quickActionKey(recentSteps[recentSteps.length - 2].action);
    const k3 = quickActionKey(recentSteps[recentSteps.length - 3].action);
    if (k1 === k3 && k1 !== k2 && kNow === k2) {
      return {
        approved: false,
        severity: 'block',
        reason: 'Critic memblokir pola osilasi bolak-balik (A ↔ B) yang tidak menghasilkan kemajuan.',
        suggestedCorrection:
          'Ganti pendekatan secara total (mis. shortcut keyboard berbeda, tangani popup aktif, run_command, atau ask_user).',
      };
    }
  }

  // 5. Warn when confidence is very low without a fallback plan
  if (typeof action.confidence_score === 'number' && action.confidence_score < 35 && !action.fallback_plan) {
    return {
      approved: true,
      severity: 'warn',
      reason: `Critic mencatat keyakinan rendah (${action.confidence_score}%) pada node "${activeNode?.title ?? ''}" — siapkan fallback jika gagal.`,
    };
  }

  return {
    approved: true,
    severity: 'ok',
    reason: `Critic menyetujui aksi \`${action.action}\` untuk node #${session.activeNodeIndex + 1}.`,
  };
}

/**
 * Verifier Agent (Post-Flight Audit): Evaluates whether an executed step actually advanced
 * the Goal DAG, updates node statuses, and triggers dynamic re-planning if a node stalls.
 */
export function verifyPostActionAndAdvanceDag(params: {
  session: MultiAgentSessionState;
  action: CursorAgentAction;
  stateChanged: boolean;
  visualDiffPct: number;
  commandSucceeded?: boolean;
}): VerifierPostFlightReport {
  const { session, action, stateChanged, visualDiffPct, commandSucceeded } = params;
  const activeNode = session.nodes[session.activeNodeIndex];
  if (!activeNode) {
    return {
      nodeCompleted: true,
      verifierScore: 100,
      summary: 'Semua node Planner DAG telah selesai.',
      shouldReplan: false,
    };
  }

  activeNode.attempts += 1;

  const isDeterministicSuccess =
    (action.action === 'run_command' && commandSucceeded !== false) ||
    action.action === 'clipboard_read' ||
    action.action === 'clipboard_write' ||
    action.action === 'learn_skill' ||
    action.action === 'dom_action';

  const succeeded = stateChanged || isDeterministicSuccess || Boolean(action.milestone_completed);

  if (succeeded) {
    const shouldAdvance =
      Boolean(action.milestone_completed) ||
      activeNode.attempts >= 2 ||
      action.action === 'batch_actions' ||
      action.action === 'launch_app' ||
      action.action === 'window_control' ||
      (action.action === 'run_command' && commandSucceeded !== false);

    if (shouldAdvance && session.activeNodeIndex < session.nodes.length - 1) {
      activeNode.status = 'verified';
      session.activeNodeIndex += 1;
      session.nodes[session.activeNodeIndex].status = 'active';
    } else if (action.action === 'done') {
      for (const n of session.nodes) {
        if (n.status === 'active' || n.status === 'pending') n.status = 'verified';
      }
    }

    const verifiedCount = session.nodes.filter((n) => n.status === 'verified').length;
    session.verifierScore = Math.min(
      100,
      Math.round(70 + (verifiedCount / Math.max(1, session.nodes.length)) * 30)
    );
    return {
      nodeCompleted: shouldAdvance,
      verifierScore: session.verifierScore,
      summary: `Verifier mengonfirmasi progres (Δ${visualDiffPct}%${isDeterministicSuccess ? ', deterministik OK' : ''}).`,
      shouldReplan: false,
    };
  }

  // Action had no observable effect
  session.verifierScore = Math.max(25, session.verifierScore - 15);
  const shouldReplan = activeNode.attempts >= 3;
  if (shouldReplan) {
    activeNode.status = 'failed';
    session.replanCount += 1;
    // Insert a recovery pivot node right after the failed node
    const recoveryNode: PlannerDagNode = {
      id: `dag-recover-${session.replanCount}`,
      index: session.activeNodeIndex + 1,
      title: `Pemulihan & Jalur Alternatif untuk: ${activeNode.title.slice(0, 70)}`,
      preferredTool: 'shell',
      verificationCriteria: 'Keluar dari kebuntuan menggunakan jalur alternatif (CLI/Shortcut/Switch Window).',
      status: 'active',
      attempts: 0,
    };
    session.nodes.splice(session.activeNodeIndex + 1, 0, recoveryNode);
    session.nodes.forEach((n, i) => {
      n.index = i;
    });
    session.activeNodeIndex += 1;
  }

  return {
    nodeCompleted: false,
    verifierScore: session.verifierScore,
    summary: shouldReplan
      ? `Verifier mendeteksi kebuntuan 3x pada node "${activeNode.title}" — Planner menyisipkan node pemulihan otomatis!`
      : `Verifier mendeteksi layar tidak berubah (percobaan ${activeNode.attempts}/3 pada node aktif).`,
    shouldReplan,
  };
}

/**
 * Formats the live Multi-Agent Planner/Critic/Verifier status block for prompt injection.
 */
export function buildMultiAgentPromptBlock(session: MultiAgentSessionState): string {
  const lines: string[] = [
    `ORKESTRASI MULTI-AGEN (Planner + Executor + Critic/Verifier | Skor Verifier: ${session.verifierScore}%):`,
  ];
  for (const node of session.nodes.slice(0, 7)) {
    const icon =
      node.status === 'verified'
        ? '[✓]'
        : node.status === 'active'
          ? '[▶ AKTIF]'
          : node.status === 'failed'
            ? '[✗ GAGAL]'
            : '[ ]';
    lines.push(`  ${icon} #${node.index + 1} (${node.preferredTool}): ${node.title}`);
  }
  const active = session.nodes[session.activeNodeIndex];
  if (active) {
    lines.push(`• Kriteria Verifikasi Node Aktif: ${active.verificationCriteria}`);
  }
  if (session.lastCriticVerdict) {
    lines.push(`• Catatan Critic Terakhir: ${session.lastCriticVerdict}`);
  }
  return lines.join('\n');
}
