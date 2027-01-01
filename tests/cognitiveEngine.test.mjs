import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  compileDynamicPromptContext,
  computeAgentEvolutionStats,
  diagnoseExecutionState,
  distillRunIntoMacroSkill,
  getProviderPromptBudgetChars,
  selectCognitiveMode,
} = require('../dist-electron/cognitiveEngine.js');
const {
  BUILTIN_KNOWLEDGE_SHARDS,
  loadExternalKnowledgeShards,
} = require('../dist-electron/megaKnowledgeBase.js');
const { analyzeDailyTaskIntent } = require('../dist-electron/dailyTaskEngine.js');

test('Cognitive Engine adapts prompt budget by provider and selects System-1 vs System-2 accurately', () => {
  assert.ok(getProviderPromptBudgetChars('gemini') > getProviderPromptBudgetChars('openai'));
  assert.ok(getProviderPromptBudgetChars('openai') > getProviderPromptBudgetChars('custom'));

  const fastMode = selectCognitiveMode({
    prompt: 'Buka Notepad',
    step: 1,
    noChangeStreak: 0,
    strategyFailureCount: 0,
  });
  assert.equal(fastMode, 'system1_fast');

  const deepExpert = selectCognitiveMode({
    prompt: 'Edit video di CapCut dan buat auto caption SRT',
    step: 1,
    noChangeStreak: 0,
    strategyFailureCount: 0,
    blueprint: analyzeDailyTaskIntent('Edit video di CapCut dan buat auto caption SRT'),
  });
  assert.equal(deepExpert, 'system2_deep');

  const deepRecovery = selectCognitiveMode({
    prompt: 'Klik tombol Save',
    step: 2,
    noChangeStreak: 1,
    strategyFailureCount: 0,
  });
  assert.equal(deepRecovery, 'system2_deep');
});

test('Failure-mode diagnostic engine detects Blade/Edit traps, Focus traps, and Strategy exhaustion', () => {
  const bladeTrap = diagnoseExecutionState({
    activeAppContext: 'CapCut Desktop',
    noChangeStreak: 1,
    strategyFailureCount: 0,
    recentSteps: [{ action: { action: 'press_key', thought: 'split' } }],
  });
  assert.equal(bladeTrap.detected, true);
  assert.equal(bladeTrap.code, 'edit_or_blade_mode_trap');
  assert.ok(bladeTrap.advice.includes('Escape'));

  const modalTrap = diagnoseExecutionState({
    activeAppContext: 'Chrome',
    noChangeStreak: 2,
    strategyFailureCount: 0,
    recentSteps: [{ action: { action: 'click', thought: 'click' } }],
  });
  assert.equal(modalTrap.code, 'focus_or_modal_trap');

  const exhausted = diagnoseExecutionState({
    activeAppContext: 'Windows',
    noChangeStreak: 2,
    strategyFailureCount: 2,
    recentSteps: [],
  });
  assert.equal(exhausted.code, 'strategy_exhausted');
});

test('External disk knowledge indexer scales to unlimited Markdown playbooks and retrieves dynamically', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fm-knowledge-'));
  try {
    const playbook = [
      '# Custom Studio SOP',
      '## Blender Cycles Render Pipeline',
      'Selalu gunakan GPU OptiX, Denoise OpenImageDenoise, dan simpan output EXR 16-bit ke folder D:\\RenderOutput.',
      '## DaVinci Resolve Export ProRes',
      'Gunakan preset Apple ProRes 422 HQ untuk master arsip studio sebelum kompresi H.264.',
    ].join('\n');
    await fs.writeFile(path.join(tmpDir, 'studio-sop.md'), playbook, 'utf8');

    const loaded = await loadExternalKnowledgeShards(tmpDir, true);
    assert.ok(loaded.shards.length >= 2);
    assert.equal(loaded.totalLines, 5);

    const compiled = compileDynamicPromptContext({
      prompt: 'Render proyek Blender pakai OptiX dan simpan EXR 16-bit',
      activeAppContext: 'Blender',
      provider: 'gemini',
      step: 1,
      noChangeStreak: 0,
      strategyFailureCount: 0,
      recentSteps: [],
      externalShards: loaded.shards,
    });
    assert.ok(compiled.selectedShards.some((s) => s.domain === 'custom_disk'));
    assert.ok(compiled.promptBlock.includes('OptiX'));
    assert.ok(compiled.promptBlock.length <= compiled.tokenBudgetChars + 350);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Autonomous macro distiller converts successful multi-step runs into reusable skills and tracks evolution', () => {
  const macro = distillRunIntoMacroSkill({
    prompt: 'Buka Canva dan rapikan layout poster',
    activeAppContext: 'Canva',
    steps: [
      { id: '1', step: 1, timestamp: 1, thought: 'a', action: { action: 'launch_app', thought: 'a' }, summary: 'launch_app(Canva)', status: 'executed', stateChanged: true },
      { id: '2', step: 2, timestamp: 2, thought: 'b', action: { action: 'press_key', thought: 'b' }, summary: 'press_key(Alt+1)', status: 'executed', stateChanged: true },
      { id: '3', step: 3, timestamp: 3, thought: 'c', action: { action: 'press_key', thought: 'c' }, summary: 'press_key(Alt+Shift+T)', status: 'executed', stateChanged: true },
    ],
  });
  assert.ok(macro);
  assert.equal(macro.appContext, 'Canva');
  assert.ok(macro.procedureSummary.includes('Alt+1'));

  const stats = computeAgentEvolutionStats({
    builtinShardsCount: BUILTIN_KNOWLEDGE_SHARDS.length,
    externalShardsCount: 10,
    externalDiskLines: 10000,
    learnedSkillsCount: 8,
    learnedFactsCount: 12,
    observedAnchorsCount: 20,
    totalRunsLearned: 15,
  });
  assert.ok(stats.evolutionLevel >= 4);
  assert.equal(stats.totalKnowledgeShards, BUILTIN_KNOWLEDGE_SHARDS.length + 10);
});
