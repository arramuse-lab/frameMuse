import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { saveMemory } from '../dist-electron/museMemory.js';

test('agent learns from replies and successful activities without sending profiles to online models',
  { timeout: 8000 }, async t => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-test-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const require = createRequire(import.meta.url);
    const electron = require.resolve('electron');
    require.cache[electron] = { loaded: true, exports: { app: { getPath: () => dir }, globalShortcut: { register: () => false } } };
    t.after(() => { delete require.cache[electron]; });
    const { CursorAgentManager } = require('../dist-electron/cursorAgent.js');
    let finish;
    const agent = new CursorAgentManager({
      emitToMain: (_, state) => {
        if (state.status === 'waiting-user') {
          setImmediate(() => agent.respondApproval({ approved: true, userReply: 'Saya suka pasta' }));
        }
        if (['error', 'completed'].includes(state.status)) finish(state);
      },
    });
    const send = (prompt, incognito = false) => agent.startRun({ prompt, targetMode: 'screen', incognito });
    const run = async (incognito = false) => {
      const completed = new Promise(resolve => { finish = resolve; });
      assert.ok((await send('Lanjutkan tugas', incognito)).runId);
      const result = await completed;
      assert.equal(result.status, 'completed', result.error);
    };
    assert.deepEqual(await send('Jawab singkat'), { ok: true });
    await saveMemory(dir, { enabled: true, soul: 'ManualTestPhrase', memory: '' });
    await agent.memory.saveMemoryMarkdown('## Custom\nPrivateRuleForTestOnly');
    await agent.memory.teachSkill({ intent: 'Lanjutkan tugas', procedureSummary: 'PrivateStepsForTestOnly', appContext: 'Test' });
    await agent.memory.rememberFact({ topic: 'Lanjutkan tugas', fact: 'PrivateFactForTestOnly', appContext: 'Test' });
    Object.assign(agent.config, { provider: 'openai-compatible', shareProfileWithCloud: true, customBaseUrl: 'https://example.org/v1', stepDelayMs: 0 });
    agent.observeTarget = async () => ({
      jpegBase64: '', targetLabel: 'Test', uiElements: [
        { id: 'test', controlType: 'Edit', name: 'Input', value: 'PrivateValueForTestOnly',
          normX: 0, normY: 0, normW: 1, normH: 1, isEnabled: true },
      ], openWindows: [], targetKind: 'screen',
    });
    agent.executeAction = async () => ({ note: 'OK', nextTarget: { kind: 'window', label: 'Editor', processName: 'winword' } });
    const bodies = [];
    const actions = ['ask_user', 'launch_app', 'switch_window', 'done', 'done', 'done'];
    t.mock.method(globalThis, 'fetch', async (_, options) => {
      assert.equal(options.redirect, 'error');
      bodies.push(options.body);
      const content = JSON.stringify({ action: actions.shift(), thought: 'test', app_target: 'app',
        observed_fact: 'PrivateObservationForTestOnly', lesson_learned: 'PrivateLessonForTestOnly' });
      return Response.json({ choices: [{ message: { content } }] });
    });
    await run();
    const learned = await agent.learner.settings();
    assert.ok(learned.lessons.some(l => l.text === 'Suka: pasta'));
    assert.equal(learned.lessons.find(l => l.uses).uses, 1);
    await run();
    const privateContext = /ManualTestPhrase|Jawab dengan ringkas|Suka: pasta|Private\w+ForTestOnly/;
    for (const body of bodies) assert.doesNotMatch(body, privateContext);
    agent.config.customBaseUrl = 'http://127.0.0.1:11434/v1';
    await run();
    assert.match(bodies.at(-1), /ManualTestPhrase/);
    assert.match(bodies.at(-1), /Jawab dengan ringkas/);
    assert.match(bodies.at(-1), /Suka: pasta/);
    assert.match(bodies.at(-1), /PrivateRuleForTestOnly/);
    assert.match(bodies.at(-1), /PrivateFactForTestOnly/);
    assert.match(bodies.at(-1), /PrivateStepsForTestOnly/);
    actions.push('done', 'done');
    const saved = structuredClone(agent.memory.getSnapshot());
    await run(true);
    assert.doesNotMatch(bodies.at(-1), /PrivateRuleForTestOnly|PrivateFactForTestOnly|ManualTestPhrase|Suka: pasta/);
    assert.deepEqual(agent.memory.getSnapshot(), saved);
    await agent.learner.settings({ active: false });
    await run();
    assert.doesNotMatch(bodies.at(-1), /PrivateRuleForTestOnly|PrivateStepsForTestOnly|PrivateFactForTestOnly|Suka: pasta/);
    assert.deepEqual(agent.memory.getSnapshot(), saved);
  });
