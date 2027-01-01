import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('Windows skill library selects context-appropriate Windows & app skills', () => {
  const {
    BUILTIN_WINDOWS_SKILLS,
    selectRelevantWindowsSkills,
  } = require('../dist-electron/windowsSkills.js');

  assert.ok(BUILTIN_WINDOWS_SKILLS.length >= 14);

  const excelRes = selectRelevantWindowsSkills('EXCEL.EXE — Laporan.xlsx', 'Edit sel B5 dan cek rumus');
  assert.ok(excelRes.selected.some((s) => s.id === 'win-excel'));
  assert.match(excelRes.promptBlock, /Microsoft Excel/);

  const calcRes = selectRelevantWindowsSkills('CalculatorApp — Calculator', 'Hitung 125 dikali 8');
  assert.ok(calcRes.selected.some((s) => s.id === 'win-calculator'));
  assert.match(calcRes.promptBlock, /batch_actions/);

  const psRes = selectRelevantWindowsSkills('Layar Penuh Windows', 'Cek daftar file di folder Desktop');
  assert.ok(psRes.selected.some((s) => s.id === 'win-shell-automation' || s.id === 'win-file-explorer'));
});

test('Zero-Trust PowerShell classifier enforces safe, needs_approval, and blocked tiers', () => {
  const { classifyPowerShellSafety } = require('../dist-electron/windowsSkills.js');

  assert.equal(classifyPowerShellSafety('Get-ChildItem "$env:USERPROFILE\\Desktop"').level, 'safe');
  assert.equal(classifyPowerShellSafety('Get-Process | Select-Object -First 10 Name,CPU').level, 'safe');
  assert.equal(classifyPowerShellSafety('New-Item -ItemType Directory -Path C:\\Temp\\demo').level, 'needs_approval');
  assert.equal(classifyPowerShellSafety('Remove-Item C:\\Users\\test\\* -Recurse -Force').level, 'blocked');
  assert.equal(classifyPowerShellSafety('Format-Volume -DriveLetter C').level, 'blocked');
  assert.equal(classifyPowerShellSafety('shutdown /s /t 0').level, 'blocked');
});

test('Chat parsers recognize direct skill teaching and fact remembering', () => {
  const {
    parseTeachSkillMessage,
    parseRememberFactMessage,
  } = require('../dist-electron/windowsSkills.js');

  const taught = parseTeachSkillMessage(
    'Pelajari skill: Export PDF di Word adalah tekan Ctrl+P lalu pilih Microsoft Print to PDF dan tekan Enter'
  );
  assert.equal(taught.isTeach, true);
  assert.equal(taught.appContext?.toLowerCase(), 'word');
  assert.match(taught.skillName ?? '', /Export PDF di Word/i);
  assert.match(taught.procedure ?? '', /Ctrl\+P/i);

  const rem = parseRememberFactMessage('Ingat bahwa folder laporan bulanan ada di D:\\Kerja\\Laporan');
  assert.equal(rem.isRemember, true);
  assert.match(rem.fact ?? '', /D:\\Kerja\\Laporan/);

  assert.equal(parseTeachSkillMessage('Buka Notepad lalu ketik Halo').isTeach, false);
  assert.equal(parseRememberFactMessage('Buka Chrome dan cari berita').isRemember, false);
});

test('AgentMemoryEngine learns from continuous observation, teaches skills, stores Tier 4 facts, and scrubs secrets', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'win-skill-mem-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const electron = require.resolve('electron');
  require.cache[electron] = {
    loaded: true,
    exports: { app: { getPath: () => dir } },
  };
  t.after(() => {
    delete require.cache[electron];
  });

  // Fresh load agentMemory with mocked electron
  delete require.cache[require.resolve('../dist-electron/agentMemory.js')];
  const { AgentMemoryEngine } = require('../dist-electron/agentMemory.js');
  const engine = new AgentMemoryEngine();
  await engine.init();

  await engine.teachSkill({
    appContext: 'Excel',
    intent: 'Export laporan ke PDF',
    procedureSummary: 'Tekan F12 -> pilih format PDF -> Enter',
    lesson: 'Jauh lebih cepat daripada klik menu File -> Export',
  });

  await engine.rememberFact({
    topic: 'Folder Laporan',
    fact: 'Folder laporan bulanan tersimpan di D:\\Kerja\\Laporan',
    appContext: 'File Explorer',
    source: 'user',
  });

  // Secret must be scrubbed and not persisted
  await engine.rememberFact({
    topic: 'Rahasia',
    fact: 'api_key=sk-' + 'x'.repeat(22),
    appContext: 'Windows',
    source: 'observation',
  });

  await engine.recordObservation({
    appContext: 'EXCEL.EXE — Laporan.xlsx',
    action: { thought: 'Klik tombol Save', action: 'click', element_id: 'uia-2', x: 120, y: 40 },
    matchedElement: {
      id: 'uia-2',
      name: 'Save',
      controlType: 'Button',
      automationId: 'FileSave',
      normX: 0.1,
      normY: 0.03,
      normW: 0.04,
      normH: 0.03,
      isEnabled: true,
    },
    stateChanged: true,
    diffPct: 4.5,
  });

  const snap = engine.getSnapshot();
  assert.equal(snap.skills.length, 1);
  assert.equal(snap.skills[0].status, 'verified');
  assert.equal(snap.facts?.length, 1);
  assert.match(snap.facts[0].fact, /D:\\Kerja\\Laporan/);
  assert.equal(snap.anchors?.length, 1);
  assert.equal(snap.anchors[0].automationId, 'FileSave');

  const retrieved = engine.retrieveForContext({
    appContext: 'EXCEL.EXE — Laporan.xlsx',
    intent: 'Export laporan bulanan ke PDF di folder laporan',
  });
  assert.ok(retrieved.skills.length >= 1);
  assert.ok(retrieved.facts.length >= 1);
  assert.ok(retrieved.anchors.length >= 1);
  assert.match(retrieved.promptBlock, /MEMORI SEMANTIK/);
  assert.match(retrieved.promptBlock, /JANGKAR UIA TERPELAJARI/);
});

test('parseAgentActionJson validates batch_actions, run_command, window_control, plan, and observed_fact', () => {
  const electron = require.resolve('electron');
  require.cache[electron] = {
    loaded: true,
    exports: { app: { getPath: () => tmpdir() }, globalShortcut: { register: () => false } },
  };
  delete require.cache[require.resolve('../dist-electron/cursorAgent.js')];
  const { parseAgentActionJson, formatActionSummary } = require('../dist-electron/cursorAgent.js');

  const parsed = parseAgentActionJson(
    JSON.stringify({
      thought: 'Ketik URL dan tekan Enter dalam satu batch',
      plan: ['Fokus address bar', 'Ketik URL', 'Verifikasi halaman termuat'],
      strategy: 'batch_macro',
      action: 'batch_actions',
      observed_fact: 'Browser Chrome aktif di profil Kerja',
      actions: [
        { action: 'press_key', key: 'l', ctrl: true },
        { action: 'type_text', text: 'https://example.com' },
        { action: 'press_key', key: 'Enter' },
      ],
    })
  );

  assert.equal(parsed.action, 'batch_actions');
  assert.equal(parsed.strategy, 'batch_macro');
  assert.equal(parsed.plan?.length, 3);
  assert.equal(parsed.actions?.length, 3);
  assert.equal(parsed.observed_fact, 'Browser Chrome aktif di profil Kerja');
  assert.match(formatActionSummary(parsed), /Batch \(3 aksi\)/);
});

test('only complete inspection commands run automatically, and profile files are protected', () => {
  const { classifyPowerShellSafety } = require('../dist-electron/windowsSkills.js');
  for (const command of ['Get-Date; Get-Service', 'Get-Process | Out-String', 'Get-Content notes.txt', 'Get-Clipboard']) {
    assert.equal(classifyPowerShellSafety(command).level, 'needs_approval');
  }
  for (const path of ['muse-learning.json', 'SOUL.md', 'agent-memory-store.json', 'cursor-agent-config.json']) {
    assert.equal(classifyPowerShellSafety('Get-Content ' + path).level, 'blocked');
  }
});

test('invalid batches never execute partially and commands are not silently truncated', () => {
  const { parseAgentActionJson } = require('../dist-electron/cursorAgent.js');
  const batch = actions => parseAgentActionJson(JSON.stringify({ action: 'batch_actions', actions }));
  assert.throws(() => batch([]), /Batch/);
  assert.throws(() => batch([{ action: 'click' }, { action: 'run_command' }]), /Batch/);
  assert.throws(() => batch(Array(5).fill({ action: 'wait' })), /Batch/);
  assert.throws(() => parseAgentActionJson(JSON.stringify({ action: 'run_command', command: 'a'.repeat(601) })), /panjang/);
});
