import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  SKILL_BUNDLE_SCHEMA_VERSION,
  createPortableSkillBundle,
  parseAndValidateSkillBundle,
  mergeSkillBundleIntoLists,
  scrubSensitiveTextForExport,
  sanitizePlaybookFilename,
} = require('../dist-electron/skillBundleTransfer.js');

test('Skill Bundle Export scrubs secrets/API keys and sanitizes unsafe playbook filenames', () => {
  const scrubbed = scrubSensitiveTextForExport(
    'Gunakan key AIzaSyD1234567890abcdefghijk atau sk-proj1234567890abcdef dan password=rahasia123'
  );
  assert.ok(!scrubbed.includes('AIzaSyD1234567890abcdefghijk'));
  assert.ok(!scrubbed.includes('sk-proj1234567890abcdef'));
  assert.ok(!scrubbed.includes('rahasia123'));
  assert.match(scrubbed, /\[REDACTED_API_KEY\]/);
  assert.match(scrubbed, /password=\[REDACTED\]/);

  assert.equal(sanitizePlaybookFilename('../../etc/passwd'), null);
  assert.equal(sanitizePlaybookFilename('sop-capcut-pro'), 'sop-capcut-pro.md');
  assert.equal(sanitizePlaybookFilename('sop-vscode.md'), 'sop-vscode.md');
});

test('Skill Bundle Round-Trip validates schema, rejects oversized/malformed bundles, and performs smart deduplicating merge', () => {
  const now = Date.now();
  const bundle = createPortableSkillBundle({
    skills: [
      {
        id: 'sk-1',
        appContext: 'CapCut Desktop',
        intent: 'export video 1080p dengan auto caption',
        strategy: 'deterministic_shortcut',
        procedureSummary: 'Ctrl+E -> 1080p 60fps -> Export',
        lesson: 'Selalu cek audio normalization sebelum export',
        status: 'verified',
        successCount: 5,
        failCount: 0,
        reinforcementCount: 5,
        createdAt: now,
        lastVerifiedAt: now,
      },
      {
        id: 'sk-2',
        appContext: 'Visual Studio Code',
        intent: 'jalankan typecheck dan unit test',
        strategy: 'shell_automation',
        procedureSummary: 'npm run typecheck && node --test',
        lesson: 'Gunakan PowerShell langsung agar bebas error klik',
        status: 'verified',
        successCount: 3,
        failCount: 0,
        reinforcementCount: 3,
        createdAt: now,
        lastVerifiedAt: now,
      },
    ],
    facts: [
      {
        id: 'ft-1',
        topic: 'Folder Render',
        fact: 'Hasil video selalu disimpan di D:\\Render\\CapCut',
        appContext: 'CapCut Desktop',
        source: 'user',
        confidence: 0.95,
        reinforcementCount: 2,
        createdAt: now,
        lastVerifiedAt: now,
      },
    ],
    customPlaybooks: [
      {
        filename: 'sop-studio-render.md',
        content: '# SOP Studio\nSelalu render 1080p 60fps.',
      },
    ],
  });

  assert.equal(bundle.schemaVersion, SKILL_BUNDLE_SCHEMA_VERSION);
  const validated = parseAndValidateSkillBundle(JSON.stringify(bundle));
  assert.equal(validated.ok, true);
  assert.equal(validated.bundle.skills.length, 2);
  assert.equal(validated.bundle.customPlaybooks.length, 1);

  // Merge into target PC that already has sk-1 as a lower-confidence candidate
  const merged = mergeSkillBundleIntoLists({
    existingSkills: [
      {
        id: 'local-1',
        appContext: 'CapCut Desktop',
        intent: 'export video 1080p dengan auto caption',
        strategy: 'visual_gui',
        procedureSummary: 'Klik Export manual',
        lesson: '',
        status: 'candidate',
        successCount: 1,
        failCount: 0,
        reinforcementCount: 1,
        createdAt: now - 10000,
        lastVerifiedAt: now - 10000,
      },
    ],
    existingFacts: [],
    bundle: validated.bundle,
  });

  assert.equal(merged.upgradedSkills, 1);
  assert.equal(merged.importedSkills, 1);
  assert.equal(merged.importedFacts, 1);
  assert.equal(merged.skills.length, 2);
  assert.equal(merged.skills[0].status, 'verified');
  assert.equal(merged.skills[0].successCount, 5);

  // Reject wrong schema & oversized payload
  const badSchema = parseAndValidateSkillBundle(JSON.stringify({ schemaVersion: 'wrong-v0' }));
  assert.equal(badSchema.ok, false);
  const huge = parseAndValidateSkillBundle('x'.repeat(2 * 1024 * 1024 + 50));
  assert.equal(huge.ok, false);
});
