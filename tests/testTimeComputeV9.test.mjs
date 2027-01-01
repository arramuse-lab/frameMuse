import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  isLightweightModel,
  resolveTestTimeComputePlan,
  buildExtraHighDeliberationBlock,
  scoreCandidateAction,
  selectBestCandidateFromTournament,
  buildVerifierRefinementPrompt,
} = require('../dist-electron/testTimeComputeEngine.js');
const { selectOptimalModelForStep } = require('../dist-electron/metaCognition.js');
const { analyzeDailyTaskIntent } = require('../dist-electron/dailyTaskEngine.js');
const { createMultiAgentPlan } = require('../dist-electron/multiAgentOrchestrator.js');

test('gemini-3.5-flash-lite in extra_high mode activates Best-of-3 + Deep Deliberation + Refinement while staying locked on Flash-Lite API', () => {
  assert.equal(isLightweightModel('gemini-3.5-flash-lite'), true);
  assert.equal(isLightweightModel('gemini-4-carbon'), false);

  const plan = resolveTestTimeComputePlan({
    model: 'gemini-3.5-flash-lite',
    reasoningEffort: 'extra_high',
    lockConfiguredModel: true,
    cognitiveMode: 'system2_deep',
    step: 1,
    noChangeStreak: 2,
    replanCount: 1,
  });

  assert.equal(plan.enabled, true);
  assert.equal(plan.candidateCount, 3);
  assert.equal(plan.enableDeepDeliberation, true);
  assert.equal(plan.enableRefinementPass, true);
  assert.equal(plan.lockModel, true);

  // Verify model router honors lockConfiguredModel and stays strictly on gemini-3.5-flash-lite
  const route = selectOptimalModelForStep({
    provider: 'gemini',
    configuredModel: 'gemini-3.5-flash-lite',
    cognitiveMode: 'system2_deep',
    noChangeStreak: 3,
    replanCount: 2,
    lockConfiguredModel: plan.lockModel,
  });
  assert.equal(route.model, 'gemini-3.5-flash-lite');
  assert.equal(route.escalated, false);

  const block = buildExtraHighDeliberationBlock(plan.candidates[0].lensInstruction);
  assert.match(block, /EXTRA-HIGH EFFORT/);
  assert.match(block, /Pre-Mortem/i);
});

test('Best-of-3 Verifier Tournament eliminates hallucinated UIA clicks and premature done, rewarding deterministic grounded consensus', () => {
  const bp = analyzeDailyTaskIntent('debug error typescript di vscode lalu jalankan unit test', 'vscode');
  const session = createMultiAgentPlan('debug error typescript di vscode', bp);
  const uiElements = [
    {
      id: 'uia-10',
      name: 'Run Terminal',
      controlType: 'Button',
      normX: 0.1,
      normY: 0.9,
      normW: 0.1,
      normH: 0.05,
      isEnabled: true,
    },
  ];

  // Candidate 1 (weak/impulsive Flash-Lite roll): hallucinated element_id
  const c1 = scoreCandidateAction({
    spec: { id: 'c1', lens: 'precision_uia_dom', temperature: 0.22, lensInstruction: '' },
    action: {
      thought: 'Klik tombol random',
      strategy: 'uia_control',
      action: 'click',
      element_id: 'uia-999-nonexistent',
    },
    uiElements,
    multiAgentSession: session,
    step: 1,
    noChangeStreak: 0,
    recentSteps: [],
    blockedOnCurrentScreen: [],
    topEmpiricalStrategy: 'shell_automation',
  });

  // Candidate 2 (strong deterministic CLI roll): aligned with DAG + empirical winner
  const c2 = scoreCandidateAction({
    spec: { id: 'c2', lens: 'deterministic_cli', temperature: 0.12, lensInstruction: '' },
    action: {
      thought: 'Jalankan npm run typecheck via PowerShell untuk melihat error TypeScript pasti.',
      strategy: 'shell_automation',
      action: 'run_command',
      command: 'npm run typecheck',
      verification_check: 'Output compiler menunjukkan daftar error atau 0 error.',
      fallback_plan: 'Buka terminal VS Code dengan Ctrl+`',
    },
    uiElements,
    multiAgentSession: session,
    step: 1,
    noChangeStreak: 0,
    recentSteps: [],
    blockedOnCurrentScreen: [],
    topEmpiricalStrategy: 'shell_automation',
  });

  // Candidate 3 (consensus roll agreeing on npm run typecheck)
  const c3 = scoreCandidateAction({
    spec: { id: 'c3', lens: 'lateral_recovery', temperature: 0.34, lensInstruction: '' },
    action: {
      thought: 'Cek error TypeScript langsung lewat CLI agar deterministik.',
      strategy: 'shell_automation',
      action: 'run_command',
      command: 'npm run typecheck',
      verification_check: 'Lihat exit code dan baris error.',
      fallback_plan: 'Inspeksi tsconfig.json',
    },
    uiElements,
    multiAgentSession: session,
    step: 1,
    noChangeStreak: 0,
    recentSteps: [],
    blockedOnCurrentScreen: [],
    topEmpiricalStrategy: 'shell_automation',
  });

  const tournament = selectBestCandidateFromTournament([c1, c2, c3], 68);
  assert.equal(tournament.winner.action.action, 'run_command');
  assert.equal(tournament.consensusCount, 2);
  assert.equal(tournament.needsRefinement, false);
  assert.ok(tournament.winner.score >= 90);
  assert.ok(c1.score < 50);

  // Verify low-scoring solo candidate triggers Refinement prompt
  const weakTournament = selectBestCandidateFromTournament([c1], 68);
  assert.equal(weakTournament.needsRefinement, true);
  const refinePrompt = buildVerifierRefinementPrompt(weakTournament.winner);
  assert.match(refinePrompt, /SELF-CRITIQUE REFINEMENT/);
});
