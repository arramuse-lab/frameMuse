import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { memoryContext, readMemory, saveMemory } from '../dist-electron/museMemory.js';

test('private by default, remembers edits and rejects oversized changes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'muse-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const profile = await readMemory(dir);
  profile.memory = 'Editor favorit';
  await saveMemory(dir, profile);
  assert.equal(memoryContext(await readMemory(dir), 'Editor'), '');
  await assert.rejects(saveMemory(dir, { ...profile, soul: 'x'.repeat(500001) }));
  assert.deepEqual(await readMemory(dir), profile);
  await saveMemory(dir, { ...profile, memory: '' });
  assert.equal((await readMemory(dir)).memory, '');
});

test('includes feedback and matching facts within a bounded prompt', () => {
  const profile = {
    enabled: true,
    memory: 'Data pribadi\nEditor pilihan Kdenlive\n[Muse] Bahasa Indonesia',
    soul: 'Ringkas\n' + 'contoh panjang '.repeat(8000) + '\n[Muse] Santai'
  };
  const text = memoryContext(profile, 'Buka editor contoh');
  assert.match(text, /Kdenlive/);
  assert.match(text, /Santai/);
  assert.match(text, /Bahasa Indonesia/);
  assert.doesNotMatch(text, /Data pribadi/);
  assert.ok(text.length < 3700);
});
