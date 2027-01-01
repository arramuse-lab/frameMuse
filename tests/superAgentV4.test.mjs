import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  buildMultiAgentPromptBlock,
  createMultiAgentPlan,
  critiqueProposedAction,
  verifyPostActionAndAdvanceDag,
} = require('../dist-electron/multiAgentOrchestrator.js');
const {
  buildSetOfMarkIndex,
  resolveSetOfMarkTarget,
} = require('../dist-electron/setOfMark.js');
const { detectCaptchaForHandoff } = require('../dist-electron/browserDomBridge.js');
const {
  loadAllDiskKnowledgeShards,
  saveCustomKnowledgePlaybook,
} = require('../dist-electron/megaKnowledgeBase.js');
const { ProactiveScheduler } = require('../dist-electron/proactiveScheduler.js');
const { analyzeDailyTaskIntent } = require('../dist-electron/dailyTaskEngine.js');

test('Multi-Agent Orchestrator builds DAG, blocks premature done via Critic, and auto-replans on 3x stall', () => {
  const bp = analyzeDailyTaskIntent('Edit video di CapCut dan buat auto caption SRT');
  const session = createMultiAgentPlan('Edit video di CapCut dan buat auto caption SRT', bp);
  assert.ok(session.nodes.length >= 3);
  assert.equal(session.nodes[0].status, 'active');

  // Critic blocks premature done on step 1
  const verdict = critiqueProposedAction({
    action: { action: 'done', thought: 'selesai', message: 'ok' },
    session,
    step: 1,
    noChangeStreak: 0,
    recentSteps: [],
  });
  assert.equal(verdict.approved, false);
  assert.equal(verdict.severity, 'block');

  // Verifier advances DAG on verified change
  const rep1 = verifyPostActionAndAdvanceDag({
    session,
    action: { action: 'launch_app', thought: 'open', app_target: 'capcut' },
    stateChanged: true,
    visualDiffPct: 12.5,
  });
  assert.equal(rep1.nodeCompleted, true);
  assert.equal(session.activeNodeIndex, 1);

  // Verifier triggers auto-replan after 3 stalled attempts on same node
  verifyPostActionAndAdvanceDag({ session, action: { action: 'click', thought: 'c1' }, stateChanged: false, visualDiffPct: 0 });
  verifyPostActionAndAdvanceDag({ session, action: { action: 'click', thought: 'c2' }, stateChanged: false, visualDiffPct: 0 });
  const rep3 = verifyPostActionAndAdvanceDag({ session, action: { action: 'click', thought: 'c3' }, stateChanged: false, visualDiffPct: 0 });
  assert.equal(rep3.shouldReplan, true);
  assert.equal(session.replanCount, 1);
  assert.ok(buildMultiAgentPromptBlock(session).includes('ORKESTRASI MULTI-AGEN'));
});

test('Set-of-Mark builds prioritized M1..Mn index and resolves by markId, uiaId, or label', () => {
  const som = buildSetOfMarkIndex([
    { id: 'uia-1', name: 'Export', controlType: 'Button', normX: 0.8, normY: 0.05, normW: 0.1, normH: 0.05, isEnabled: true },
    { id: 'uia-2', name: 'Search Box', controlType: 'Edit', normX: 0.1, normY: 0.05, normW: 0.3, normH: 0.04, isEnabled: true, hasKeyboardFocus: true },
  ]);
  assert.equal(som.marks.length, 2);
  // Focused element should rank first as M1
  assert.equal(som.marks[0].markId, 'M1');
  assert.equal(som.marks[0].name, 'Search Box');

  const resolvedByMark = resolveSetOfMarkTarget(som.marks, 'M2');
  assert.equal(resolvedByMark?.name, 'Export');

  const resolvedByUia = resolveSetOfMarkTarget(som.marks, 'uia-1');
  assert.equal(resolvedByUia?.name, 'Export');
});

test('Bundled knowledge/ directory loads all 7 SOP playbooks and supports saving custom playbooks', async () => {
  const bundledDir = path.resolve('knowledge');
  const tmpUserDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fm-user-k-'));
  try {
    const saveRes = await saveCustomKnowledgePlaybook(
      tmpUserDir,
      'custom-workflow',
      '## Custom Workflow\nSelalu simpan hasil render ke folder D:\\Studio\\Final.'
    );
    assert.equal(saveRes.ok, true);

    const loaded = await loadAllDiskKnowledgeShards([bundledDir, tmpUserDir], true);
    assert.ok(loaded.files.length >= 8, `Expected >=8 knowledge files, got ${loaded.files.length}`);
    assert.ok(loaded.shards.length >= 15);
    assert.ok(loaded.totalLines >= 100);
  } finally {
    await fs.rm(tmpUserDir, { recursive: true, force: true });
  }
});

test('ProactiveScheduler persists, toggles, and triggers due tasks without collision', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fm-sched-'));
  try {
    const triggeredNames = [];
    const sched = new ProactiveScheduler(tmpDir);
    await sched.init(async (task) => {
      triggeredNames.push(task.name);
      return true;
    });
    sched.stopLoop();

    const task = await sched.addTask({
      name: 'Cek PC Pagi',
      prompt: 'Cek RAM dan kapasitas disk C:',
      intervalMinutes: 60,
    });
    assert.equal(sched.listTasks().length, 1);

    // Trigger when due (simulate 61 minutes later)
    const count = await sched.tick(Date.now() + 61 * 60_000);
    assert.equal(count, 1);
    assert.deepEqual(triggeredNames, ['Cek PC Pagi']);

    await sched.toggleTask(task.id, false);
    assert.equal(sched.listTasks()[0].enabled, false);
    await sched.deleteTask(task.id);
    assert.equal(sched.listTasks().length, 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('CAPTCHA detector identifies challenges cleanly for safe HITL handoff', () => {
  assert.equal(detectCaptchaForHandoff('Please complete the reCAPTCHA security check').detected, true);
  assert.equal(detectCaptchaForHandoff('Verifikasi manusia - Cloudflare Turnstile').detected, true);
  assert.equal(detectCaptchaForHandoff('Dashboard Proyek FrameMuse').detected, false);
});
