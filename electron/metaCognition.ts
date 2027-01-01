import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { CursorAgentProvider, CursorAgentStrategy } from './types';

export interface StrategyStatRecord {
  appKey: string;
  strategy: CursorAgentStrategy;
  successes: number;
  failures: number;
  lastUpdatedAt: number;
}

export interface ModelRoutingDecision {
  model: string;
  escalated: boolean;
  reason: string;
}

/**
 * Empirical Strategy Bandit & Policy Learner (Meta-Cognition):
 * Learns per-application win rates of each execution strategy (shell_automation,
 * deterministic_shortcut, uia_control, batch_macro, visual_gui) using Laplace-smoothed
 * Bayesian estimates, and feeds empirical policy directives back into the prompt.
 */
export class StrategyPerformanceTracker {
  private readonly filePath: string;
  private stats: StrategyStatRecord[] = [];
  private loaded = false;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'agent-strategy-stats.json');
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!existsSync(this.filePath)) {
      this.stats = [];
      return;
    }
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as StrategyStatRecord[];
      if (Array.isArray(parsed)) {
        this.stats = parsed;
      }
    } catch {
      this.stats = [];
    }
  }

  private normalizeAppKey(appContext: string): string {
    const clean = appContext.toLowerCase().trim();
    const known = [
      'capcut', 'photoshop', 'canva', 'figma', 'excel', 'word', 'powerpoint',
      'vscode', 'vs code', 'cursor', 'chrome', 'edge', 'firefox', 'explorer',
      'notepad', 'outlook', 'whatsapp', 'premiere', 'resolve', 'obs', 'vmix',
    ];
    for (const k of known) {
      if (clean.includes(k)) return k;
    }
    return clean.split(/[\s:|-]+/)[0]?.slice(0, 32) || 'windows';
  }

  async recordOutcome(
    appContext: string,
    strategy: CursorAgentStrategy | undefined,
    succeeded: boolean
  ): Promise<void> {
    if (!strategy) return;
    const appKey = this.normalizeAppKey(appContext);
    let rec = this.stats.find((s) => s.appKey === appKey && s.strategy === strategy);
    if (!rec) {
      rec = { appKey, strategy, successes: 0, failures: 0, lastUpdatedAt: Date.now() };
      this.stats.push(rec);
    }
    if (succeeded) rec.successes += 1;
    else rec.failures += 1;
    rec.lastUpdatedAt = Date.now();

    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(this.stats.slice(-300), null, 2), 'utf8');
  }

  /**
   * Computes Laplace-smoothed win rate: (successes + 1) / (successes + failures + 2)
   */
  getRankedStrategies(appContext: string): Array<StrategyStatRecord & { winRatePct: number }> {
    const appKey = this.normalizeAppKey(appContext);
    return this.stats
      .filter((s) => s.appKey === appKey && s.successes + s.failures >= 2)
      .map((s) => ({
        ...s,
        winRatePct: Math.round(((s.successes + 1) / (s.successes + s.failures + 2)) * 100),
      }))
      .sort((a, b) => b.winRatePct - a.winRatePct);
  }

  /**
   * Generates a crisp empirical policy directive for the LLM based on real observed win-rates.
   */
  buildEmpiricalPolicyBlock(appContext: string): string {
    const ranked = this.getRankedStrategies(appContext);
    if (ranked.length === 0) return '';

    const best = ranked[0];
    const worst = ranked[ranked.length - 1];
    const lines = [
      `KEBIJAKAN STRATEGI EMPIRIS (${best.appKey.toUpperCase()} — Hasil Pembelajaran Nyata):`,
      `• Strategi Paling Efektif: \`${best.strategy}\` (${best.winRatePct}% sukses dari ${best.successes + best.failures} percobaan) — PRIORITASKAN!`,
    ];
    if (worst && worst.strategy !== best.strategy && worst.winRatePct < 55) {
      lines.push(
        `• Strategi Rentan Gagal: \`${worst.strategy}\` (${worst.winRatePct}% sukses) — HINDARI kecuali tidak ada alternatif.`
      );
    }
    return lines.join('\n');
  }

  getGlobalWinRatePct(): number {
    let ok = 0;
    let total = 0;
    for (const s of this.stats) {
      ok += s.successes;
      total += s.successes + s.failures;
    }
    if (total === 0) return 85;
    return Math.round((ok / total) * 100);
  }
}

/**
 * Dual-Model Tiered Routing:
 * Uses the fast configured model on smooth System-1 steps, and automatically escalates
 * to a stronger reasoning model on hard System-2 recovery/replan steps for Gemini & OpenAI
 * (never overrides custom/local Ollama endpoints).
 */
export function selectOptimalModelForStep(params: {
  provider: CursorAgentProvider;
  configuredModel: string;
  cognitiveMode: 'system1_fast' | 'system2_deep';
  noChangeStreak: number;
  replanCount: number;
  lockConfiguredModel?: boolean;
}): ModelRoutingDecision {
  const needsEscalation =
    params.cognitiveMode === 'system2_deep' &&
    (params.noChangeStreak >= 2 || params.replanCount >= 1);

  if (params.lockConfiguredModel) {
    return {
      model: params.configuredModel,
      escalated: false,
      reason: 'Model dikunci pada API terpilih — menggunakan Extra-High Test-Time Compute.',
    };
  }

  if (!needsEscalation || (params.provider !== 'gemini' && params.provider !== 'openai')) {
    return {
      model: params.configuredModel,
      escalated: false,
      reason: 'Model utama optimal untuk langkah ini.',
    };
  }

  if (params.provider === 'gemini') {
    const lowTier = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
    if (lowTier.has(params.configuredModel)) {
      return {
        model: 'gemini-4-neon',
        escalated: true,
        reason: 'Eskalasi otomatis System-2 Recovery ke gemini-4-neon untuk penalaran lebih dalam.',
      };
    }
  }

  if (params.provider === 'openai') {
    const lowTier = new Set(['gpt-4o-mini', 'gpt-4.1-mini']);
    if (lowTier.has(params.configuredModel)) {
      return {
        model: 'gpt-4o',
        escalated: true,
        reason: 'Eskalasi otomatis System-2 Recovery ke gpt-4o untuk presisi visi lebih tinggi.',
      };
    }
  }

  return {
    model: params.configuredModel,
    escalated: false,
    reason: 'Model aktif sudah berada pada tier penalaran tinggi.',
  };
}
