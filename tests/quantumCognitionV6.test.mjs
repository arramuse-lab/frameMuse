import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { SemanticActionCache } = require('../dist-electron/semanticActionCache.js');
const {
  StrategyPerformanceTracker,
  selectOptimalModelForStep,
} = require('../dist-electron/metaCognition.js');

test('SemanticActionCache learns verified visual-intent actions, replays at >=2 hits, and trips circuit breaker on miss', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fm-cache-'));
  try {
    const cache = new SemanticActionCache(tmpDir);
    await cache.init();

    const action = {
      thought: 'Buka panel Layers di Canva',
      action: 'press_key',
      key: '1',
      alt: true,
      strategy: 'deterministic_shortcut',
    };

    // 1st verified hit -> stored, not yet replay-ready (requires >= 2 hits)
    await cache.recordOutcome({
      appContext: 'Canva',
      visualDigest: 'abc12345678901',
      intent: 'Buka panel layers di Canva untuk rapikan poster',
      action,
      succeeded: true,
    });
    const check1 = cache.lookupVerifiedReplay({
      appContext: 'Canva',
      visualDigest: 'abc12345678901',
      intent: 'Buka panel layers di Canva untuk rapikan poster',
    });
    assert.equal(check1.hit, false);

    // 2nd verified hit -> now replay-ready in <15ms (0 LLM calls)!
    await cache.recordOutcome({
      appContext: 'Canva',
      visualDigest: 'abc12345678901',
      intent: 'Buka panel layers di Canva untuk rapikan poster',
      action,
      succeeded: true,
    });
    const check2 = cache.lookupVerifiedReplay({
      appContext: 'Canva',
      visualDigest: 'abc12345678901',
      intent: 'Buka panel layers di Canva untuk rapikan poster',
    });
    assert.equal(check2.hit, true);
    assert.equal(check2.entry.action.key, '1');

    // Circuit breaker: a single miss immediately disables zero-LLM replay!
    await cache.recordOutcome({
      appContext: 'Canva',
      visualDigest: 'abc12345678901',
      intent: 'Buka panel layers di Canva untuk rapikan poster',
      action,
      succeeded: false,
    });
    const check3 = cache.lookupVerifiedReplay({
      appContext: 'Canva',
      visualDigest: 'abc12345678901',
      intent: 'Buka panel layers di Canva untuk rapikan poster',
    });
    assert.equal(check3.hit, false);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('StrategyPerformanceTracker learns empirical per-app win rates and Dual-Model Escalation triggers only on hard recovery', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fm-meta-'));
  try {
    const tracker = new StrategyPerformanceTracker(tmpDir);
    await tracker.init();

    // CapCut: shortcuts succeed 4/4, visual_gui fails 3/4
    for (let i = 0; i < 4; i++) {
      await tracker.recordOutcome('CapCut Desktop', 'deterministic_shortcut', true);
    }
    await tracker.recordOutcome('CapCut Desktop', 'visual_gui', true);
    await tracker.recordOutcome('CapCut Desktop', 'visual_gui', false);
    await tracker.recordOutcome('CapCut Desktop', 'visual_gui', false);
    await tracker.recordOutcome('CapCut Desktop', 'visual_gui', false);

    const block = tracker.buildEmpiricalPolicyBlock('CapCut Desktop');
    assert.ok(block.includes('deterministic_shortcut'));
    assert.ok(block.includes('PRIORITASKAN'));
    assert.ok(block.includes('visual_gui'));
    assert.ok(block.includes('HINDARI'));

    // Dual-Model Routing tests
    const normal = selectOptimalModelForStep({
      provider: 'gemini',
      configuredModel: 'gemini-helium',
      cognitiveMode: 'system1_fast',
      noChangeStreak: 0,
      replanCount: 0,
    });
    assert.equal(normal.escalated, false);
    assert.equal(normal.model, 'gemini-helium');

    const escalated = selectOptimalModelForStep({
      provider: 'gemini',
      configuredModel: 'gemini-helium',
      cognitiveMode: 'system2_deep',
      noChangeStreak: 2,
      replanCount: 0,
    });
    assert.equal(escalated.escalated, true);
    assert.equal(escalated.model, 'gemini-4-neon');

    const customUntouched = selectOptimalModelForStep({
      provider: 'custom',
      configuredModel: 'qwen2.5vl:7b',
      cognitiveMode: 'system2_deep',
      noChangeStreak: 3,
      replanCount: 2,
    });
    assert.equal(customUntouched.escalated, false);
    assert.equal(customUntouched.model, 'qwen2.5vl:7b');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
