import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function loadCursorAgentWithMockElectron(userDataDir) {
  const electronPath = require.resolve('electron');
  require.cache[electronPath] = {
    loaded: true,
    exports: {
      app: { getPath: () => userDataDir },
      globalShortcut: { register: () => true, unregister: () => {} },
      safeStorage: { isEncryptionAvailable: () => false },
      shell: { openExternal: async () => {} },
      webContents: { getAllWebContents: () => [] },
    },
  };
  delete require.cache[require.resolve('../dist-electron/cursorAgent.js')];
  return require('../dist-electron/cursorAgent.js');
}

function createFakeHost(executedCommands) {
  return {
    getMainWindow: () => null,
    emitToMain: () => {},
    controller: {
      listWindows: async () => [],
      getForegroundWindow: async () => null,
      runPowerShellCommand: async (command, timeoutMs) => {
        executedCommands.push({ command, timeoutMs });
        return { ok: true, exitCode: 0, stdout: 'OK: ' + command, stderr: '' };
      },
      getClipboardText: async () => '',
      setClipboardText: async () => ({ ok: true }),
      controlWindow: async () => ({ ok: true }),
      launchAppSmart: async () => ({ ok: true }),
      dispatchInput: async () => ({ ok: true }),
      dispatchScreenInput: async () => ({ ok: true }),
    },
    frameServer: {},
  };
}

test('Turbo Mode & Auto-Approve settings persist cleanly and enforce mutual exclusion with requireApproval', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'fm-turbo-cfg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const { CursorAgentManager } = loadCursorAgentWithMockElectron(dir);
  const agent = new CursorAgentManager(createFakeHost([]));
  await agent.init();

  // Defaults are safe (off)
  const initial = agent.getPublicConfig();
  assert.equal(initial.turboMode, false);
  assert.equal(initial.autoApprovePowerShell, false);
  assert.equal(initial.autoApproveConfirmations, false);

  // Enabling turboMode auto-enables auto-approve flags and disables requireApproval
  const turboRes = await agent.saveConfig({ turboMode: true, maxSteps: 120, stepDelayMs: 0 });
  assert.equal(turboRes.ok, true);
  assert.equal(turboRes.config.turboMode, true);
  assert.equal(turboRes.config.autoApprovePowerShell, true);
  assert.equal(turboRes.config.autoApproveConfirmations, true);
  assert.equal(turboRes.config.requireApproval, false);
  assert.equal(turboRes.config.maxSteps, 120);
  assert.equal(turboRes.config.stepDelayMs, 0);

  // Reloading from disk preserves Turbo settings and 0ms/120-step bounds
  const agent2 = new CursorAgentManager(createFakeHost([]));
  await agent2.init();
  const reloaded = agent2.getPublicConfig();
  assert.equal(reloaded.turboMode, true);
  assert.equal(reloaded.autoApprovePowerShell, true);
  assert.equal(reloaded.autoApproveConfirmations, true);
  assert.equal(reloaded.maxSteps, 120);
  assert.equal(reloaded.stepDelayMs, 0);

  // Enabling requireApproval turns off turboMode automatically
  const manualRes = await agent2.saveConfig({ requireApproval: true });
  assert.equal(manualRes.ok, true);
  assert.equal(manualRes.config.requireApproval, true);
  assert.equal(manualRes.config.turboMode, false);
});

test('Auto-Approve PowerShell executes needs_approval commands automatically while still blocking catastrophic commands', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'fm-turbo-ps-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const executedCommands = [];
  const { CursorAgentManager } = loadCursorAgentWithMockElectron(dir);
  const agent = new CursorAgentManager(createFakeHost(executedCommands));
  await agent.init();

  const statuses = [];
  let finishRun;
  agent.host.emitToMain = (_ch, state) => {
    statuses.push(state.status);
    if (state.status === 'waiting-approval') {
      queueMicrotask(() => agent.respondApproval({ approved: true }));
    }
    if (['completed', 'error', 'stopped'].includes(state.status)) {
      finishRun?.(state);
    }
  };

  await agent.saveConfig({
    provider: 'openai-compatible',
    customBaseUrl: 'http://127.0.0.1:11434/v1',
    stepDelayMs: 0,
    autoApprovePowerShell: false,
    turboMode: false,
  });

  agent.observeTarget = async () => ({
    jpegBase64: '',
    thumbnailDataUrl: '',
    targetLabel: 'Windows',
    targetKind: 'screen',
    activeAppContext: 'Windows',
    uiElements: [],
    openWindows: [],
  });

  const makeMockQueue = (actions) => {
    t.mock.method(globalThis, 'fetch', async () => {
      const next = actions.shift();
      return Response.json({ choices: [{ message: { content: JSON.stringify(next) } }] });
    });
  };

  // 1) Default (autoApprovePowerShell = false): MUST pause at waiting-approval for Move-Item
  makeMockQueue([
    { action: 'run_command', thought: 'Pindahkan file', command: 'Move-Item a.txt b.txt' },
    { action: 'done', thought: 'Selesai', message: 'Berhasil dipindahkan.' },
  ]);
  let donePromise = new Promise((r) => { finishRun = r; });
  let started = await agent.startRun({ prompt: 'Pindahkan file a.txt', targetMode: 'screen' });
  assert.equal(started.ok, true, started.error);
  let finalState = await donePromise;
  assert.equal(finalState.status, 'completed', finalState.error);
  assert.ok(statuses.includes('waiting-approval'), 'Should pause for approval when autoApprovePowerShell is false');
  assert.equal(executedCommands.length, 1);

  // 2) With autoApprovePowerShell = true: MUST NOT pause at waiting-approval
  statuses.length = 0;
  executedCommands.length = 0;
  await agent.saveConfig({ autoApprovePowerShell: true, turboMode: false });
  makeMockQueue([
    { action: 'run_command', thought: 'Pindahkan file otomatis', command: 'Move-Item c.txt d.txt' },
    { action: 'done', thought: 'Selesai', message: 'Berhasil otomatis.' },
  ]);
  donePromise = new Promise((r) => { finishRun = r; });
  started = await agent.startRun({ prompt: 'Pindahkan file c.txt', targetMode: 'screen' });
  assert.equal(started.ok, true, started.error);
  finalState = await donePromise;
  assert.equal(finalState.status, 'completed', finalState.error);
  assert.equal(statuses.includes('waiting-approval'), false, 'Should NOT pause when autoApprovePowerShell is true');
  assert.equal(executedCommands.length, 1);
  assert.equal(executedCommands[0].timeoutMs, 12000);
  assert.match(finalState.steps[0].resultNote ?? '', /\[Auto-Approve PS\]/);

  // 3) Even in full Turbo Mode, catastrophic blocked commands MUST still be blocked!
  statuses.length = 0;
  executedCommands.length = 0;
  await agent.saveConfig({ turboMode: true, autoApprovePowerShell: true });
  makeMockQueue([
    { action: 'run_command', thought: 'Hapus paksa', command: 'Remove-Item C:\\temp\\* -Recurse -Force' },
  ]);
  donePromise = new Promise((r) => { finishRun = r; });
  started = await agent.startRun({ prompt: 'Bersihkan folder', targetMode: 'screen' });
  assert.equal(started.ok, true, started.error);
  finalState = await donePromise;
  assert.equal(finalState.status, 'error');
  assert.match(finalState.error ?? '', /diblokir Zero-Trust/i);
  assert.equal(executedCommands.length, 0, 'Blocked command must never execute');
});

test('Turbo Mode auto-approves routine ask_user prompts but still pauses for sensitive human checks', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'fm-turbo-ask-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const { CursorAgentManager, isSensitiveHumanPrompt } = loadCursorAgentWithMockElectron(dir);

  assert.equal(isSensitiveHumanPrompt('Silakan selesaikan reCAPTCHA di browser'), true);
  assert.equal(isSensitiveHumanPrompt('Masukkan password dan kode 2FA akun Anda'), true);
  assert.equal(isSensitiveHumanPrompt('Konfirmasi pembayaran Rp 250.000 sekarang?'), true);
  assert.equal(isSensitiveHumanPrompt('Boleh saya hapus permanen folder ini?'), true);
  assert.equal(isSensitiveHumanPrompt('Boleh saya pindahkan 5 file ke subfolder Dokumen?'), false);

  const agent = new CursorAgentManager(createFakeHost([]));
  await agent.init();

  let waitingUserCount = 0;
  let finishRun;
  agent.host.emitToMain = (_ch, state) => {
    if (state.status === 'waiting-user') {
      waitingUserCount += 1;
      queueMicrotask(() => agent.respondApproval({ approved: true, userReply: 'Sudah login' }));
    }
    if (['completed', 'error', 'stopped'].includes(state.status)) {
      finishRun?.(state);
    }
  };

  await agent.saveConfig({
    provider: 'openai-compatible',
    customBaseUrl: 'http://127.0.0.1:11434/v1',
    stepDelayMs: 0,
    turboMode: true,
  });

  agent.observeTarget = async () => ({
    jpegBase64: '',
    thumbnailDataUrl: '',
    targetLabel: 'Windows',
    targetKind: 'screen',
    activeAppContext: 'Windows',
    uiElements: [],
    openWindows: [],
  });

  // Routine confirmation should auto-continue without hitting waiting-user
  const actions1 = [
    { action: 'ask_user', thought: 'Minta izin memindahkan file', message: 'Boleh saya pindahkan file ke subfolder Gambar?' },
    { action: 'run_command', thought: 'Pindahkan', command: 'Move-Item img.png Gambar/' },
    { action: 'done', thought: 'Selesai', message: 'File rapi.' },
  ];
  t.mock.method(globalThis, 'fetch', async () => {
    const next = actions1.shift();
    return Response.json({ choices: [{ message: { content: JSON.stringify(next) } }] });
  });
  let donePromise = new Promise((r) => { finishRun = r; });
  await agent.startRun({ prompt: 'Rapikan file gambar', targetMode: 'screen' });
  let finalState = await donePromise;
  assert.equal(finalState.status, 'completed');
  assert.equal(waitingUserCount, 0, 'Routine ask_user should auto-continue in Turbo Mode');

  // Sensitive prompt (login / 2FA) MUST still pause at waiting-user even in Turbo Mode
  const actions2 = [
    { action: 'ask_user', thought: 'Butuh login', message: 'Halaman meminta login dan kode 2FA Anda.' },
    { action: 'done', thought: 'Selesai', message: 'Login selesai dan lanjut.' },
  ];
  t.mock.method(globalThis, 'fetch', async () => {
    const next = actions2.shift();
    return Response.json({ choices: [{ message: { content: JSON.stringify(next) } }] });
  });
  donePromise = new Promise((r) => { finishRun = r; });
  await agent.startRun({ prompt: 'Buka akun kerja', targetMode: 'screen' });
  finalState = await donePromise;
  assert.equal(finalState.status, 'completed');
  assert.equal(waitingUserCount, 1, 'Sensitive login/2FA ask_user must still pause for human');
});
