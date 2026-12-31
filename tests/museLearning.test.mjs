import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeMessage, learnedContext, localModel, MuseLearner } from '../dist-electron/museLearning.js';

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'learn-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { dir, learner: new MuseLearner(() => dir) };
}

test('learns natural statements without consuming task prompts', () => {
  const note = analyzeMessage('Saya suka desain minimalis. Tolong jawab singkat dan santai.');
  assert.equal(note.standalone, true);
  assert.deepEqual(note.lessons.map(l => l.field), ['memory', 'soul', 'soul']);
  const mixed = analyzeMessage('Saya biasa pakai Editor. Buka dokumen baru.');
  assert.equal(mixed.standalone, false);
  assert.equal(mixed.lessons.length, 1);
  assert.equal(analyzeMessage('Jawab singkat apa isi file ini?').standalone, false);
  assert.equal(analyzeMessage('Jawab singkat tentang bisnis ini').standalone, false);
  assert.equal(analyzeMessage('Jawabanmu terlalu singkat').lessons[0].text, 'Berikan jawaban terperinci.');
  for (const s of ['Saya tidak suka kopi', 'Saya suka kopi. Jangan simpan',
    'Saya pakai password abc', 'Saya suka https://contoh.id', 'Saya pakai token xyz',
    'Saya suka contoh. OTP 316289', 'Saya suka a@b.co', 'Saya suka kirim panggilan']) {
    assert.deepEqual(analyzeMessage(s).lessons, []);
  }
});

test('serializes concurrent changes, corrects, forgets and pauses across restarts', async t => {
  const { learner, dir } = await setup(t);
  const submit = msg => learner.learn(analyzeMessage(msg).lessons);
  await Promise.all([submit('Jawab singkat'), submit('Saya suka pasta'), submit('Saya suka pasta'),
    submit('Jawab lebih rinci'), learner.activity('WINWORD.EXE'), learner.activity('winword'),
    learner.activity('unknown something private.txt')]);
  const restarted = new MuseLearner(() => dir);
  const state = await restarted.settings();
  assert.equal(state.lessons.length, 3);
  assert.equal(state.lessons.find(l => l.uses).uses, 2);
  assert.match(learnedContext(state), /Word/);
  assert.doesNotMatch(learnedContext(state), /ringkas/);
  const disk = await readFile(join(dir, 'muse-learning.json'), 'utf8');
  assert.doesNotMatch(disk, /private|WINWORD|Saya suka/);
  await restarted.settings({ forget: 'length' });
  await restarted.settings({ active: false });
  await learner.activity('notepad');
  const paused = await submit('Saya suka kopi');
  assert.equal(paused.lessons.length, 2);
  assert.equal(learnedContext(paused), '');
  await learner.settings({ clear: true });
  assert.deepEqual(await restarted.settings(), { active: false, lessons: [] });
});

test('bounds persisted data, excludes external destinations', async t => {
  const { learner } = await setup(t);
  await learner.learn(Array.from({ length: 50 }, (_, i) => analyzeMessage('Saya suka produk ' + i).lessons[0]));
  const state = await learner.settings();
  assert.equal(state.lessons.length, 40);
  assert.ok(learnedContext(state).length < 1000);
  const local = url => localModel('openai-compatible', url);
  assert.ok(local('http://127.0.0.1:11434/v1'));
  assert.ok(local('http://[::1]:9999'));
  assert.equal(localModel('gemini', 'http://127.0.0.1'), false);
  assert.equal(localModel('openai', 'http://127.0.0.1'), false);
  for (const url of ['https://github.com', 'http://127.0.0.1@other.host', 'http://127.0.0.1.example.org', 'file:///a', '']) {
    assert.equal(local(url), false);
  }
});
