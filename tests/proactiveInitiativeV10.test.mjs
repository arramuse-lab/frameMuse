import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  DEFAULT_AUTOMATION_RULES,
  evaluateProactiveInitiatives,
  ProactiveInitiativeManager,
} = require('../dist-electron/proactiveInitiativeEngine.js');

test('evaluateProactiveInitiatives triggers event-driven rules, prioritizes high urgency, and respects cooldown', () => {
  const now = Date.now();
  const suggestions = evaluateProactiveInitiatives(DEFAULT_AUTOMATION_RULES, {
    openWindows: [
      { id: 'w1', hwnd: '1', pid: 100, title: 'app.tsx - Visual Studio Code', processName: 'Code.exe' },
      { id: 'w2', hwnd: '2', pid: 200, title: 'Build Failed - Error Dialog', processName: 'node.exe' },
    ],
    ramUsedPct: 91,
    downloadsFileCount: 42,
    learnedSkills: [
      {
        id: 'sk-fav',
        appContext: 'CapCut Desktop',
        intent: 'export video 1080p dengan auto caption',
        strategy: 'deterministic_shortcut',
        procedureSummary: 'Ctrl+E -> 1080p',
        lesson: 'Normalisasi audio',
        status: 'verified',
        successCount: 4,
        failCount: 0,
        reinforcementCount: 4,
        createdAt: now - 50000,
        lastVerifiedAt: now - 1000,
      },
    ],
    lastArchetype: 'expert_programming',
    now,
  });

  assert.ok(suggestions.length >= 4);
  // High-priority RAM/Error alerts must rank ahead of medium/low suggestions
  assert.equal(suggestions[0].priority, 'high');
  assert.ok(suggestions.some((s) => s.ruleId === 'auto-ram-guard'));
  assert.ok(suggestions.some((s) => s.ruleId === 'auto-error-dialog-rescue'));
  assert.ok(suggestions.some((s) => s.ruleId === 'auto-downloads-hygiene'));

  // All default rules enforce Zero-Trust suggest_first (canAutoRun === false)
  assert.ok(suggestions.every((s) => s.canAutoRun === false));

  // Cooldown enforcement: a rule triggered 5 mins ago with 60m cooldown must not fire again
  const cooledRules = DEFAULT_AUTOMATION_RULES.map((r) =>
    r.id === 'auto-ram-guard' ? { ...r, lastTriggeredAt: now - 5 * 60_000 } : r
  );
  const afterCooldownCheck = evaluateProactiveInitiatives(cooledRules, {
    openWindows: [],
    ramUsedPct: 95,
    downloadsFileCount: 0,
    learnedSkills: [],
    now,
  });
  assert.equal(afterCooldownCheck.some((s) => s.ruleId === 'auto-ram-guard'), false);
});

test('ProactiveInitiativeManager persists built-in & custom rules across restarts and supports auto_safe_only mode', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'framemuse-init-v10-'));
  try {
    const mgr = new ProactiveInitiativeManager(tmpDir);
    await mgr.init();
    assert.equal(mgr.listRules().length, 5);

    const added = await mgr.addRule({
      name: 'Siapkan Figma Workspace',
      triggerType: 'app_opened',
      triggerValue: 'figma',
      actionPrompt: 'Rapikan jendela Figma dan buka panel Assets.',
      autonomyMode: 'auto_safe_only',
      cooldownMinutes: 30,
    });
    assert.equal(added.isBuiltin, false);
    assert.equal(added.autonomyMode, 'auto_safe_only');

    // Reload from disk in a fresh manager instance
    const mgr2 = new ProactiveInitiativeManager(tmpDir);
    await mgr2.init();
    assert.equal(mgr2.listRules().length, 6);

    const found = mgr2.evaluate({
      openWindows: [
        { id: 'w9', hwnd: '9', pid: 900, title: 'Landing Page — Figma', processName: 'Figma.exe' },
      ],
      ramUsedPct: 45,
      downloadsFileCount: 3,
      learnedSkills: [],
    });
    const figmaInit = found.find((s) => s.ruleId === added.id);
    assert.ok(figmaInit);
    assert.equal(figmaInit.canAutoRun, true);

    await mgr2.toggleRule(added.id, false);
    const afterPause = mgr2.evaluate({
      openWindows: [
        { id: 'w9', hwnd: '9', pid: 900, title: 'Landing Page — Figma', processName: 'Figma.exe' },
      ],
      ramUsedPct: 45,
      downloadsFileCount: 3,
      learnedSkills: [],
    });
    assert.equal(afterPause.some((s) => s.ruleId === added.id), false);

    const deleted = await mgr2.deleteRule(added.id);
    assert.equal(deleted, true);
    assert.equal(mgr2.listRules().length, 5);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
