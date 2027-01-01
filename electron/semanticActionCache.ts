import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { CursorAgentAction } from './types';

export interface CachedVisualAction {
  id: string;
  appContext: string;
  visualDigest: string;
  intentTokens: string[];
  action: CursorAgentAction;
  hits: number;
  misses: number;
  lastUsedAt: number;
}

const REPLAYABLE_ACTIONS = new Set([
  'click',
  'double_click',
  'press_key',
  'window_control',
  'switch_window',
  'launch_app',
  'dom_action',
  'batch_actions',
]);

const SENSITIVE_RE =
  /\b(password|passwd|otp|pin|secret|token|api[_-]?key|cvv|kartu|rekening|hapus|delete|remove|format)\b/i;

function tokenizeIntent(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  return Array.from(new Set(words)).slice(0, 24);
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  let inter = 0;
  for (const x of b) {
    if (setA.has(x)) inter += 1;
  }
  const union = setA.size + b.length - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Perceptual-Semantic Action Cache (System-0.5):
 * Learns verified `(appContext, visualDigest, intent) -> action` mappings across runs.
 * When the agent encounters an identical visual state + matching intent that previously
 * succeeded >= 2 times with 0 misses, it replays deterministically in <15ms (0 LLM calls)
 * with an automatic circuit breaker on any miss.
 */
export class SemanticActionCache {
  private readonly filePath: string;
  private entries: CachedVisualAction[] = [];
  private loaded = false;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'agent-action-cache.json');
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!existsSync(this.filePath)) {
      this.entries = [];
      return;
    }
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as CachedVisualAction[];
      if (Array.isArray(parsed)) {
        this.entries = parsed.slice(0, 400);
      }
    } catch {
      this.entries = [];
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    // Prune lowest-value entries if > 400
    if (this.entries.length > 400) {
      this.entries.sort((a, b) => b.hits * 10 - b.misses * 20 - (a.hits * 10 - a.misses * 20));
      this.entries = this.entries.slice(0, 400);
    }
    await fs.writeFile(this.filePath, JSON.stringify(this.entries, null, 2), 'utf8');
  }

  /**
   * Looks up a verified zero-LLM replay action for the exact screen digest + app + intent.
   */
  lookupVerifiedReplay(params: {
    appContext: string;
    visualDigest: string;
    intent: string;
    minHits?: number;
    minSimilarity?: number;
  }): { hit: boolean; entry?: CachedVisualAction; similarity: number } {
    const minHits = params.minHits ?? 2;
    const minSim = params.minSimilarity ?? 0.72;
    const normApp = params.appContext.trim().toLowerCase();
    const tokens = tokenizeIntent(params.intent);

    let best: CachedVisualAction | undefined;
    let bestSim = 0;

    for (const entry of this.entries) {
      if (entry.visualDigest !== params.visualDigest) continue;
      if (entry.appContext.toLowerCase() !== normApp) continue;
      if (entry.hits < minHits || entry.misses > 0) continue;

      const sim = jaccardSimilarity(tokens, entry.intentTokens);
      if (sim >= minSim && sim > bestSim) {
        bestSim = sim;
        best = entry;
      }
    }

    return best ? { hit: true, entry: best, similarity: Number(bestSim.toFixed(2)) } : { hit: false, similarity: 0 };
  }

  /**
   * Records a verified post-action outcome into the perceptual-semantic cache.
   * Rejects sensitive/destructive actions to uphold Zero-Trust security.
   */
  async recordOutcome(params: {
    appContext: string;
    visualDigest: string;
    intent: string;
    action: CursorAgentAction;
    succeeded: boolean;
  }): Promise<void> {
    if (!REPLAYABLE_ACTIONS.has(params.action.action)) return;
    const rawPayload = `${params.intent} ${params.action.text ?? ''} ${params.action.command ?? ''}`;
    if (SENSITIVE_RE.test(rawPayload)) return;

    const normApp = params.appContext.trim().toLowerCase();
    const tokens = tokenizeIntent(params.intent);
    const now = Date.now();

    const existing = this.entries.find(
      (e) =>
        e.visualDigest === params.visualDigest &&
        e.appContext.toLowerCase() === normApp &&
        e.action.action === params.action.action &&
        jaccardSimilarity(e.intentTokens, tokens) >= 0.75
    );

    if (existing) {
      if (params.succeeded) {
        existing.hits += 1;
        existing.action = { ...params.action };
      } else {
        existing.misses += 1;
      }
      existing.lastUsedAt = now;
    } else if (params.succeeded) {
      this.entries.push({
        id: `cache-${now}-${Math.random().toString(36).slice(2, 6)}`,
        appContext: params.appContext.trim().slice(0, 80),
        visualDigest: params.visualDigest,
        intentTokens: tokens,
        action: { ...params.action },
        hits: 1,
        misses: 0,
        lastUsedAt: now,
      });
    } else {
      return;
    }

    await this.persist();
  }

  getStats(): { totalEntries: number; replayReadyCount: number } {
    return {
      totalEntries: this.entries.length,
      replayReadyCount: this.entries.filter((e) => e.hits >= 2 && e.misses === 0).length,
    };
  }
}
