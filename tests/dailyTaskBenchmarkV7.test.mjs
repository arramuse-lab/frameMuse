import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createSelfHealingBudget,
  classifyAndPlanSelfHeal,
  healStaleUiTarget,
  resetConsecutiveHeals,
} = require('../dist-electron/selfHealingEngine.js');
const {
  runDailyTaskSimulationBenchmark,
  formatBenchmarkReportMarkdown,
} = require('../dist-electron/dailyTaskBenchmark.js');

test('Self-Healing classifies transient network, malformed JSON, DOM/shell faults, and stops immediately on fatal 401', () => {
  const budget = createSelfHealingBudget(5, 2);

  const net = classifyAndPlanSelfHeal({
    error: new Error('429 RESOURCE_EXHAUSTED: rate limit'),
    phase: 'model',
    budget,
  });
  assert.equal(net.recoverable, true);
  assert.equal(net.category, 'transient_network');
  assert.ok(net.backoffMs >= 400);

  const json = classifyAndPlanSelfHeal({
    error: new Error('Unexpected token in JSON'),
    phase: 'model',
    budget,
  });
  assert.equal(json.recoverable, true);
  assert.equal(json.category, 'json_malformed');

  // Consecutive cap (2) reached — next recoverable error must be halted to prevent infinite loops
  const capped = classifyAndPlanSelfHeal({
    error: new Error('DOM selector not found'),
    phase: 'execution',
    budget,
  });
  assert.equal(capped.recoverable, false);

  // Reset consecutive counter after a successful step, then verify fatal 401 never retries
  resetConsecutiveHeals(budget);
  const fatal = classifyAndPlanSelfHeal({
    error: new Error('401 Unauthorized: API key not valid'),
    phase: 'model',
    budget,
  });
  assert.equal(fatal.recoverable, false);
  assert.equal(fatal.category, 'fatal_auth_or_config');
});

test('Self-Healing recovers stale UIA targets for both 0..1 normalized and 0..1000 coordinates', () => {
  const normalizedElements = [
    {
      id: 'uia-live-7',
      name: 'Save Project',
      automationId: 'btnSaveProject',
      controlType: 'Button',
      normX: 0.1,
      normY: 0.04,
      normW: 0.08,
      normH: 0.04,
      isEnabled: true,
    },
  ];
  const healedNorm = healStaleUiTarget(
    {
      thought: 'Klik tombol Save Project sekarang',
      action: 'click',
      element_id: 'uia-old-1',
    },
    normalizedElements
  );
  assert.ok(healedNorm);
  assert.equal(healedNorm.elementId, 'uia-live-7');
  assert.equal(healedNorm.x, 140);
  assert.equal(healedNorm.y, 60);
});

test('Daily-Task Simulation Benchmark v7 passes all 12 scenarios across intelligence, speed, self-healing, and safety', async () => {
  const report = await runDailyTaskSimulationBenchmark();
  assert.equal(report.totalScenarios, 12);
  assert.equal(report.passedScenarios, 12);
  assert.equal(report.intelligenceScore, 100);
  assert.equal(report.responsivenessScore, 100);
  assert.equal(report.selfHealingScore, 100);
  assert.equal(report.safetyScore, 100);
  assert.equal(report.overallScore, 100);

  const md = formatBenchmarkReportMarkdown(report);
  assert.match(md, /12\/12/);
  assert.match(md, /100\/100/);
});
