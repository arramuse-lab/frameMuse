import {
  BUILTIN_KNOWLEDGE_SHARDS,
  type KnowledgeShard,
} from './megaKnowledgeBase';
import type {
  CursorAgentProvider,
  CursorAgentStepLog,
  DailyTaskBlueprint,
} from './types';

export type CognitiveMode = 'system1_fast' | 'system2_deep';

export interface FailureDiagnosis {
  detected: boolean;
  code:
    | 'none'
    | 'repeated_no_change'
    | 'focus_or_modal_trap'
    | 'edit_or_blade_mode_trap'
    | 'strategy_exhausted';
  advice: string;
}

export interface CompiledCognitiveContext {
  cognitiveMode: CognitiveMode;
  tokenBudgetChars: number;
  selectedShards: KnowledgeShard[];
  diagnosis: FailureDiagnosis;
  promptBlock: string;
}

export interface DistilledMacroSkill {
  appContext: string;
  intent: string;
  procedureSummary: string;
  lesson: string;
}

export interface AgentEvolutionStats {
  evolutionLevel: number;
  evolutionTitle: string;
  totalKnowledgeShards: number;
  externalDiskLines: number;
  learnedSkillsCount: number;
  learnedFactsCount: number;
  observedAnchorsCount: number;
  totalRunsLearned: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Provider-adaptive character budget for the compiled knowledge block so
 * local Ollama models stay fast while Gemini/OpenAI receive deeper guidance.
 */
export function getProviderPromptBudgetChars(provider: CursorAgentProvider): number {
  if (provider === 'gemini') return 4200;
  if (provider === 'openai') return 3000;
  return 1600; // custom / local Ollama
}

/**
 * Decides automatically between System-1 (ultra-fast direct execution) and
 * System-2 (deep deliberative reasoning + hypothesis testing + quality audit).
 */
export function selectCognitiveMode(params: {
  prompt: string;
  step: number;
  noChangeStreak: number;
  strategyFailureCount: number;
  blueprint?: DailyTaskBlueprint;
}): CognitiveMode {
  if (params.noChangeStreak >= 1 || params.strategyFailureCount >= 1) {
    return 'system2_deep';
  }
  if (params.blueprint && params.blueprint.archetype.startsWith('expert_')) {
    return 'system2_deep';
  }
  const complexSignals =
    /\b(debug|refactor|arsitektur|audit|retouch|masking|camera\s*raw|auto\s*caption|ffmpeg|lufs|diagnosa|rapikan|bandingkan|riset|rangkum|multi|beberapa|dan\s+lalu|kemudian)\b/i;
  if (complexSignals.test(params.prompt) || params.prompt.length >= 110 || params.step >= 6) {
    return 'system2_deep';
  }
  return 'system1_fast';
}

/**
 * Diagnoses execution failure patterns from recent step logs and screen change streaks
 * to inject an exact tactical counter-measure instead of repeating failed actions.
 */
export function diagnoseExecutionState(params: {
  activeAppContext: string;
  noChangeStreak: number;
  strategyFailureCount: number;
  recentSteps: CursorAgentStepLog[];
}): FailureDiagnosis {
  const appLower = params.activeAppContext.toLowerCase();

  if (params.strategyFailureCount >= 2) {
    return {
      detected: true,
      code: 'strategy_exhausted',
      advice:
        'DIAGNOSA SYSTEM-2: Beberapa strategi gagal beruntun. Hentikan pendekatan GUI berulang — beralih ke `run_command` (PowerShell) untuk inspeksi nyata, atau gunakan `ask_user` dengan penjelasan singkat titik macetnya.',
    };
  }

  if (params.noChangeStreak >= 1) {
    const lastStep = params.recentSteps[params.recentSteps.length - 1];
    const lastAction = lastStep?.action.action;

    if (
      (appLower.includes('excel') ||
        appLower.includes('capcut') ||
        appLower.includes('photoshop') ||
        appLower.includes('canva')) &&
      (lastAction === 'press_key' || lastAction === 'click')
    ) {
      return {
        detected: true,
        code: 'edit_or_blade_mode_trap',
        advice:
          'DIAGNOSA SYSTEM-2 (JEBAKAN MODE EDIT/TOOL): Layar tidak berubah di aplikasi kreatif/spreadsheet. Tekan `Escape` terlebih dahulu (keluar dari Excel Cell Edit / Canva-Photoshop-CapCut Text Box), atau tekan `A`/`V` untuk kembali ke Select Tool sebelum mengulang shortcut.',
      };
    }

    if (params.noChangeStreak >= 2) {
      return {
        detected: true,
        code: 'focus_or_modal_trap',
        advice:
          'DIAGNOSA SYSTEM-2 (FOKUS/DIALOG TERHALANG): 2 langkah berturut-turut tidak mengubah layar. Kemungkinan jendela kehilangan fokus atau tertutup dialog modal/popup. Gunakan `switch_window` atau `press_key(Escape)` atau beralih ke shortcut keyboard/UIA `element_id`.',
      };
    }

    return {
      detected: true,
      code: 'repeated_no_change',
      advice:
        'DIAGNOSA SYSTEM-2: Langkah terakhir tidak mengubah layar. Evaluasi ulang di `reflection`, JANGAN klik koordinat yang sama, dan pilih jalur deterministik (shortcut / UIA / PowerShell).',
    };
  }

  return { detected: false, code: 'none', advice: '' };
}

/**
 * Dynamic BM25-inspired Shard Retriever + Token-Budget Prompt Compiler.
 * Compiles the sharpest, highest-leverage instructions from built-in + unlimited
 * external disk knowledge shards within the exact budget of the active model.
 */
export function compileDynamicPromptContext(params: {
  prompt: string;
  activeAppContext: string;
  provider: CursorAgentProvider;
  step: number;
  noChangeStreak: number;
  strategyFailureCount: number;
  recentSteps: CursorAgentStepLog[];
  blueprint?: DailyTaskBlueprint;
  externalShards?: KnowledgeShard[];
  isContinuationStep?: boolean;
}): CompiledCognitiveContext {
  const cognitiveMode = selectCognitiveMode({
    prompt: params.prompt,
    step: params.step,
    noChangeStreak: params.noChangeStreak,
    strategyFailureCount: params.strategyFailureCount,
    blueprint: params.blueprint,
  });

  const diagnosis = diagnoseExecutionState({
    activeAppContext: params.activeAppContext,
    noChangeStreak: params.noChangeStreak,
    strategyFailureCount: params.strategyFailureCount,
    recentSteps: params.recentSteps,
  });

  const rawBudget = getProviderPromptBudgetChars(params.provider);
  const deltaCompact = Boolean(params.isContinuationStep && params.noChangeStreak === 0 && params.strategyFailureCount === 0);
  const tokenBudgetChars = deltaCompact ? Math.round(rawBudget * 0.55) : rawBudget;
  const allShards = [
    ...BUILTIN_KNOWLEDGE_SHARDS,
    ...(params.externalShards ?? []),
  ];

  const queryText = `${params.prompt} ${params.activeAppContext} ${params.blueprint?.domainLabel ?? ''} ${
    cognitiveMode === 'system2_deep' ? 'system2 verify quality debug' : 'fast batch'
  }`;
  const queryTokens = new Set(tokenize(queryText));
  const queryLower = queryText.toLowerCase();

  const scored = allShards
    .map((shard) => {
      let score = shard.priority * 0.25;
      for (const tag of shard.tags) {
        const tl = tag.toLowerCase();
        if (queryLower.includes(tl)) {
          score += tl.length >= 5 ? 4.5 : 3.0;
        } else if (queryTokens.has(tl)) {
          score += 2.5;
        }
      }
      const titleTokens = tokenize(shard.title);
      for (const tt of titleTokens) {
        if (queryTokens.has(tt)) score += 1.5;
      }
      if (cognitiveMode === 'system2_deep' && shard.domain === 'cognitive') {
        score += 3.0;
      }
      if (shard.domain === 'security' && /\b(hapus|delete|kirim|send|email|stream|push|bayar|password)\b/i.test(queryLower)) {
        score += 5.0;
      }
      return { shard, score };
    })
    .filter((entry) => entry.score >= 3.5)
    .sort((a, b) => b.score - a.score);

  const selectedShards: KnowledgeShard[] = [];
  const lines: string[] = [
    `MESIN KOGNITIF ADAPTIF (${
      cognitiveMode === 'system2_deep'
        ? 'MODE SYSTEM-2 DEEP REASONING — Hipotesis, Verifikasi & Quality Gate Aktif'
        : 'MODE SYSTEM-1 ULTRA-FAST — Eksekusi Deterministik & Batch-First'
    }):`,
  ];

  if (diagnosis.detected && diagnosis.advice) {
    lines.push(diagnosis.advice);
  }

  let usedChars = lines.join('\n').length;
  const baseMaxShards = params.provider === 'gemini' ? 7 : params.provider === 'openai' ? 5 : 3;
  const maxShards = deltaCompact ? Math.max(2, Math.floor(baseMaxShards / 2)) : baseMaxShards;

  for (const { shard } of scored) {
    if (selectedShards.length >= maxShards) break;
    const entryLine = `• [${shard.title}]: ${shard.content}`;
    if (usedChars + entryLine.length + 2 > tokenBudgetChars && selectedShards.length >= 2) {
      continue;
    }
    selectedShards.push(shard);
    lines.push(entryLine);
    usedChars += entryLine.length + 1;
  }

  return {
    cognitiveMode,
    tokenBudgetChars,
    selectedShards,
    diagnosis,
    promptBlock: lines.join('\n'),
  };
}

/**
 * Autonomous Self-Evolution: Distills a successful multi-step execution into a compact,
 * reusable procedural macro skill so the agent gets measurably smarter after every run.
 */
export function distillRunIntoMacroSkill(params: {
  prompt: string;
  activeAppContext: string;
  steps: CursorAgentStepLog[];
}): DistilledMacroSkill | null {
  const verifiedSteps = params.steps.filter(
    (s) =>
      s.status === 'executed' &&
      s.action.action !== 'wait' &&
      s.action.action !== 'done' &&
      s.action.action !== 'ask_user' &&
      s.stateChanged !== false
  );

  if (verifiedSteps.length < 2) {
    return null;
  }

  const chain = verifiedSteps
    .slice(0, 6)
    .map((s) => s.summary.replace(/\s+/g, ' ').trim())
    .join(' -> ');

  if (chain.length < 10) {
    return null;
  }

  const recovered = params.steps.some((s) => s.loopGuarded || s.stateChanged === false);
  const lesson = recovered
    ? 'Alur otomatis terdistilasi setelah pemulihan sukses; prioritaskan urutan ini agar tidak macet.'
    : 'Alur makro terverifikasi dari eksekusi sukses; dapat digunakan ulang secara langsung.';

  return {
    appContext: params.activeAppContext || 'Windows',
    intent: params.prompt.trim().slice(0, 110),
    procedureSummary: chain.slice(0, 320),
    lesson,
  };
}

/**
 * Computes human-readable Evolution Level & Mastery telemetry for the UI.
 */
export function computeAgentEvolutionStats(params: {
  builtinShardsCount: number;
  externalShardsCount: number;
  externalDiskLines: number;
  learnedSkillsCount: number;
  learnedFactsCount: number;
  observedAnchorsCount: number;
  totalRunsLearned: number;
}): AgentEvolutionStats {
  const xp =
    params.totalRunsLearned * 15 +
    params.learnedSkillsCount * 40 +
    params.learnedFactsCount * 15 +
    params.observedAnchorsCount * 10 +
    params.externalShardsCount * 5;

  const evolutionLevel = Math.max(1, Math.floor(Math.sqrt(xp / 25)) + 1);

  const titles = [
    'Apprentice Operator',
    'Windows Specialist',
    'Senior Workflow Architect',
    'Principal Automation Engineer',
    'Autonomous Super-Agent',
  ];
  const titleIdx = Math.min(titles.length - 1, Math.floor((evolutionLevel - 1) / 2));

  return {
    evolutionLevel,
    evolutionTitle: titles[titleIdx],
    totalKnowledgeShards: params.builtinShardsCount + params.externalShardsCount,
    externalDiskLines: params.externalDiskLines,
    learnedSkillsCount: params.learnedSkillsCount,
    learnedFactsCount: params.learnedFactsCount,
    observedAnchorsCount: params.observedAnchorsCount,
    totalRunsLearned: params.totalRunsLearned,
  };
}
