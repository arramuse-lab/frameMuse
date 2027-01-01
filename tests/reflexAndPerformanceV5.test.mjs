import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  computeAdaptiveSettleMs,
  evaluateZeroLatencyReflex,
  getAdaptiveCaptureProfile,
} = require('../dist-electron/reflexRouter.js');
const { compileDynamicPromptContext } = require('../dist-electron/cognitiveEngine.js');

test('Zero-Latency Reflex Router intercepts pure launches, URLs, PC diagnostics, and Downloads audits in 0 LLM calls', () => {
  const r1 = evaluateZeroLatencyReflex('Buka CapCut');
  assert.equal(r1.matched, true);
  assert.equal(r1.kind, 'direct_done');
  assert.equal(r1.action.action, 'launch_app');
  assert.equal(r1.action.app_target, 'capcut');

  const r2 = evaluateZeroLatencyReflex('Buka Notepad lalu ketik laporan rapat hari ini');
  assert.equal(r2.matched, true);
  assert.equal(r2.kind, 'bootstrap_step');
  assert.equal(r2.action.app_target, 'notepad');

  const r3 = evaluateZeroLatencyReflex('Buka https://github.com/arramuse-lab/frameMuse');
  assert.equal(r3.matched, true);
  assert.equal(r3.kind, 'direct_done');
  assert.equal(r3.action.action, 'open_url');

  const r4 = evaluateZeroLatencyReflex('Cek kesehatan PC dan RAM saya');
  assert.equal(r4.matched, true);
  assert.equal(r4.kind, 'bootstrap_step');
  assert.equal(r4.action.action, 'run_command');

  const r5 = evaluateZeroLatencyReflex('Rapikan folder Downloads saya');
  assert.equal(r5.matched, true);
  assert.equal(r5.action.action, 'run_command');

  const r6 = evaluateZeroLatencyReflex('Tolong analisis kode TypeScript pada modul auth ini');
  assert.equal(r6.matched, false);
});

test('Adaptive Settle Timing and Vision Bandwidth optimize latency without sacrificing creative visual detail', () => {
  assert.equal(computeAdaptiveSettleMs('run_command', 250, true), 35);
  assert.ok(computeAdaptiveSettleMs('press_key', 250, true) < computeAdaptiveSettleMs('launch_app', 250, true));

  const fastProfile = getAdaptiveCaptureProfile({
    cognitiveMode: 'system1_fast',
    hasRichStructuredElements: true,
    activeAppContext: 'Notepad',
  });
  assert.equal(fastProfile.mode, 'compact_fast');
  assert.equal(fastProfile.maxWidth, 960);

  const creativeProfile = getAdaptiveCaptureProfile({
    cognitiveMode: 'system1_fast',
    hasRichStructuredElements: true,
    activeAppContext: 'Adobe Photoshop',
  });
  assert.equal(creativeProfile.mode, 'high_detail');
  assert.equal(creativeProfile.maxWidth, 1280);
});

test('Delta-Aware Context Compression shrinks prompt budget on smooth continuation steps', () => {
  const step1 = compileDynamicPromptContext({
    prompt: 'Debug error TypeScript di VS Code',
    activeAppContext: 'VS Code',
    provider: 'gemini',
    step: 1,
    noChangeStreak: 0,
    strategyFailureCount: 0,
    recentSteps: [],
    isContinuationStep: false,
  });

  const step2 = compileDynamicPromptContext({
    prompt: 'Debug error TypeScript di VS Code',
    activeAppContext: 'VS Code',
    provider: 'gemini',
    step: 2,
    noChangeStreak: 0,
    strategyFailureCount: 0,
    recentSteps: [],
    isContinuationStep: true,
  });

  assert.ok(step2.tokenBudgetChars < step1.tokenBudgetChars);
  assert.ok(step2.selectedShards.length <= step1.selectedShards.length);
});
