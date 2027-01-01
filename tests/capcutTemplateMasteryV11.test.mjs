import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { selectRelevantWindowsSkills } = require('../dist-electron/windowsSkills.js');
const { loadAllDiskKnowledgeShards } = require('../dist-electron/megaKnowledgeBase.js');
const { compileDynamicPromptContext } = require('../dist-electron/cognitiveEngine.js');
const {
  analyzeDailyTaskIntent,
  DAILY_TASK_RECIPES,
} = require('../dist-electron/dailyTaskEngine.js');

test('CapCut Creative Template Mastery skill, knowledge shard, bundled playbook, and recipes load and match accurately', async () => {
  const prompt =
    'buat template capcut kreatif 9:16 velocity dengan beat sync, keyframe graphs smooth, optical flow, masking, dan hsl';

  // 1. Built-in Windows expert skill selection
  const { selected: skills } = selectRelevantWindowsSkills('CapCut Desktop', prompt);
  assert.ok(
    skills.some((s) => s.id === 'win-capcut-creative-template-mastery'),
    'Expected win-capcut-creative-template-mastery skill to be selected'
  );

  // 2. Daily Task Engine routes template velocity prompts to expert_capcut & provides 1-click recipes
  const bp = analyzeDailyTaskIntent(prompt, 'capcut');
  assert.equal(bp.archetype, 'expert_capcut');
  assert.ok(bp.matchedSkillIds.includes('win-capcut-creative-template-mastery'));

  // 3. Bundled SOP playbook 08-capcut-creative-template-mastery.md indexed from disk
  const disk = await loadAllDiskKnowledgeShards([path.resolve('knowledge')]);
  assert.ok(
    disk.files.some((f) => f.name === '08-capcut-creative-template-mastery.md'),
    'Expected 08-capcut-creative-template-mastery.md to be indexed'
  );

  // 4. Cognitive Engine compiles the CapCut Creative Template Mastery shard into the live prompt
  const compiled = compileDynamicPromptContext({
    prompt,
    activeAppContext: 'CapCut Desktop',
    provider: 'gemini',
    step: 1,
    noChangeStreak: 0,
    strategyFailureCount: 0,
    recentSteps: [],
    blueprint: bp,
    externalShards: disk.shards,
  });
  assert.ok(
    compiled.selectedShards.some((s) => s.id === 'capcut-creative-template-mastery'),
    'Expected capcut-creative-template-mastery shard to be compiled into live prompt'
  );
  assert.match(compiled.promptBlock, /Optical Flow/i);
  assert.match(compiled.promptBlock, /Graphs/i);

  // 5. 1-click UI recipes available
  assert.ok(
    DAILY_TASK_RECIPES.some((r) => r.id === 'recipe-media-capcut-template-velocity'),
    'Expected Velocity template 1-click recipe'
  );
  assert.ok(
    DAILY_TASK_RECIPES.some((r) => r.id === 'recipe-media-capcut-template-cinematic'),
    'Expected Cinematic template 1-click recipe'
  );
});
