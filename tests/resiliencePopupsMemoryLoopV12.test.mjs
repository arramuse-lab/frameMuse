import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Provide lightweight Electron mock for unit-testing AgentMemoryEngine & CursorAgentManager
const tmpUserData = await fs.mkdtemp(path.join(os.tmpdir(), 'framemuse-v12-test-'));
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: { getPath: () => tmpUserData },
      safeStorage: { isEncryptionAvailable: () => false },
      nativeImage: {
        createFromBuffer: () => ({
          isEmpty: () => true,
          getSize: () => ({ width: 0, height: 0 }),
        }),
      },
      globalShortcut: { register: () => true, unregister: () => {} },
      shell: { openExternal: async () => {} },
      webContents: { fromId: () => null },
      screen: {
        getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
        getCursorScreenPoint: () => ({ x: 960, y: 540 }),
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const {
  AgentMemoryEngine,
  createWorkingMemory,
  evaluateLoopGuard,
  recordLoopGuardOutcome,
} = require('../dist-electron/agentMemory.js');
const {
  resolveTestTimeComputePlan,
  scoreCandidateAction,
} = require('../dist-electron/testTimeComputeEngine.js');
const {
  createMultiAgentPlan,
  critiqueProposedAction,
} = require('../dist-electron/multiAgentOrchestrator.js');
const { analyzeDailyTaskIntent } = require('../dist-electron/dailyTaskEngine.js');
const { CursorAgentManager } = require('../dist-electron/cursorAgent.js');

const DEFAULT_PARAMS = {
  schemaVersion: '2.0',
  agentArchetype: 'enterprise_office_worker',
  maxIdenticalRepeats: 2,
  maxStrategyFailures: 3,
  rollingContextSteps: 6,
  visualChangeThresholdPct: 1.2,
  dedupSimilarityThreshold: 0.9,
  skillPromotionSuccesses: 2,
  circuitBreakerFailRate: 0.25,
  decayDays: 90,
};

test('Loop Guard v12 blocks A->B->A->B ping-pong oscillation, flicker-masked dead clicks, wait-loops, and clicks behind modal popups', () => {
  const wm = createWorkingMemory('run-loop-test');

  // 1. Flicker-immune dead-click guard (even when digest changes due to blinking cursor/clock!)
  const clickA = { thought: 'Klik tombol', action: 'click', x: 420, y: 310 };
  recordLoopGuardOutcome(wm, 'digest-frame-1', 'CapCut — Project', clickA, 'Klik (420, 310)', false, 0.4);
  const flickerRetry = evaluateLoopGuard(
    wm,
    DEFAULT_PARAMS,
    'digest-frame-2-clock-tick',
    'CapCut — Project',
    { thought: 'Klik ulang sedikit geser', action: 'click', x: 432, y: 318 }
  );
  assert.equal(flickerRetry.allowed, false);
  assert.match(flickerRetry.reason, /Anti-Loop/i);

  // 2. Ping-pong oscillation A -> B -> A -> B
  const wm2 = createWorkingMemory('run-pingpong');
  const actA = { thought: 'Buka menu', action: 'press_key', key: 'Alt' };
  const actB = { thought: 'Tutup menu', action: 'press_key', key: 'Escape' };
  recordLoopGuardOutcome(wm2, 'd1', 'Word', actA, 'Tekan Alt', true, 5.2);
  recordLoopGuardOutcome(wm2, 'd2', 'Word', actB, 'Tekan Escape', true, 5.1);
  recordLoopGuardOutcome(wm2, 'd1', 'Word', actA, 'Tekan Alt', true, 5.2);
  const blockedPingPong = evaluateLoopGuard(wm2, DEFAULT_PARAMS, 'd2', 'Word', actB);
  assert.equal(blockedPingPong.allowed, false);
  assert.match(blockedPingPong.reason, /OSILASI PING-PONG/i);

  // 3. Consecutive wait-loop cap
  const wm3 = createWorkingMemory('run-wait');
  const waitAct = { thought: 'Tunggu', action: 'wait', wait_ms: 800 };
  recordLoopGuardOutcome(wm3, 'd1', 'Chrome', waitAct, 'Tunggu 800 ms', false, 0);
  assert.equal(evaluateLoopGuard(wm3, DEFAULT_PARAMS, 'd1', 'Chrome', waitAct).allowed, true);
  recordLoopGuardOutcome(wm3, 'd1', 'Chrome', waitAct, 'Tunggu 800 ms', false, 0);
  const thirdWait = evaluateLoopGuard(wm3, DEFAULT_PARAMS, 'd1', 'Chrome', waitAct);
  assert.equal(thirdWait.allowed, false);
  assert.match(thirdWait.reason, /menunggu 2x/i);

  // 4. Blocking Windows Modal Dialog guard
  const wm4 = createWorkingMemory('run-modal');
  wm4.noChangeStreak = 1;
  const modalPopups = [
    {
      hwnd: '99123',
      title: 'Notepad',
      processName: 'notepad',
      kind: 'modal_dialog',
      messageText: 'Do you want to save changes to Untitled?',
      bounds: { x: 700, y: 400, width: 420, height: 180 },
      buttons: [
        {
          id: 'popup-1',
          name: 'Save',
          controlType: 'Button',
          normX: 0.44,
          normY: 0.52,
          normW: 0.06,
          normH: 0.04,
          isEnabled: true,
        },
      ],
    },
  ];
  const clickOutside = evaluateLoopGuard(
    wm4,
    DEFAULT_PARAMS,
    'd-modal',
    'Notepad',
    { thought: 'Klik editor di pojok kiri atas', action: 'click', x: 80, y: 120 },
    modalPopups
  );
  assert.equal(clickOutside.allowed, false);
  assert.match(clickOutside.reason, /POPUP MODAL WINDOWS/i);
  assert.match(clickOutside.reason, /popup-1/);

  // Targeting popup-1 itself is ALLOWED!
  const clickPopupBtn = evaluateLoopGuard(
    wm4,
    DEFAULT_PARAMS,
    'd-modal',
    'Notepad',
    { thought: 'Klik Save pada popup', action: 'click', element_id: 'popup-1', x: 470, y: 540 },
    modalPopups
  );
  assert.equal(clickPopupBtn.allowed, true);
});

test('AgentMemoryEngine v12 reads ALL custom MEMORY.md sections, short files, and guarantees user fact & taught skill recall', async () => {
  const mem = new AgentMemoryEngine();
  await mem.init();

  // Save custom section with non-"Custom" heading!
  const customMd = `---
schema_version: "2.0"
---

## Aturan Render Studio
Selalu simpan hasil export video ke D:\\RenderFinal dengan format MP4 1080p 60fps.
`;
  await mem.saveMemoryMarkdown(customMd);
  const doctrine = mem.buildContextualDoctrine('CapCut', 'Export video');
  assert.match(doctrine, /Aturan Render Studio/);
  assert.match(doctrine, /RenderFinal/);

  // Save a short user fact & user-taught skill, then query with loosely related wording
  await mem.rememberFact({
    topic: 'Folder Kerja',
    fact: 'Semua dokumen kontrak klien berada di E:\\Klien2027',
    appContext: 'Windows',
    source: 'user',
  });
  await mem.teachSkill({
    appContext: 'Windows',
    intent: 'Arsip Harian Cepat',
    procedureSummary: 'Kompres folder kerja dengan Compress-Archive lalu pindahkan ke backup',
    strategy: 'taught_skill',
  });

  const recalled = mem.retrieveForContext({
    appContext: 'Notepad',
    intent: 'bantu saya siapkan berkas hari ini',
  });
  assert.ok(
    recalled.facts.some((f) => f.fact.includes('Klien2027')),
    'User-authored fact must always be recalled even with low lexical overlap'
  );
  assert.ok(
    recalled.skills.some((s) => s.intent === 'Arsip Harian Cepat'),
    'User-taught verified skill must be recalled via guaranteed fallback'
  );
  assert.match(recalled.promptBlock, /Klien2027/);
});

test('TTC Verifier & Critic v12 score popup-first actions highest and penalize blocked raw coordinates', () => {
  const bp = analyzeDailyTaskIntent('simpan dokumen notepad', 'Notepad');
  const session = createMultiAgentPlan('simpan dokumen notepad', bp);
  const activePopups = [
    {
      hwnd: '88811',
      title: 'Konfirmasi Simpan',
      processName: 'notepad',
      kind: 'modal_dialog',
      messageText: 'Simpan perubahan sebelum menutup?',
      bounds: { x: 700, y: 400, width: 400, height: 180 },
      buttons: [
        {
          id: 'popup-1',
          name: 'Simpan',
          controlType: 'Button',
          normX: 0.45,
          normY: 0.52,
          normW: 0.06,
          normH: 0.04,
          isEnabled: true,
        },
      ],
    },
  ];

  // Plan escalates to Best-of-3 when popup is present
  const plan = resolveTestTimeComputePlan({
    model: 'gemini-3.5-flash-lite',
    reasoningEffort: 'extra_high',
    lockConfiguredModel: true,
    cognitiveMode: 'system1_fast',
    step: 3,
    noChangeStreak: 0,
    replanCount: 0,
    hasPopup: true,
  });
  assert.equal(plan.candidateCount, 3);

  // Candidate clicking blocked raw coordinate gets heavily penalized
  const blockedRaw = scoreCandidateAction({
    spec: { id: 'c1', lens: 'precision_uia_dom', temperature: 0.2, lensInstruction: '' },
    action: { thought: 'Klik area sama', action: 'click', x: 425, y: 315 },
    uiElements: [],
    multiAgentSession: session,
    step: 2,
    noChangeStreak: 1,
    recentSteps: [],
    blockedOnCurrentScreen: ['- Klik (420, 310) (layar tidak berubah)'],
    activePopups,
  });

  // Candidate clicking [popup-1] gets strong bonus
  const popupHandled = scoreCandidateAction({
    spec: { id: 'c2', lens: 'precision_uia_dom', temperature: 0.2, lensInstruction: '' },
    action: {
      thought: 'Klik tombol Simpan pada dialog modal Windows.',
      action: 'click',
      element_id: 'popup-1',
      verification_check: 'Dialog konfirmasi tertutup',
      fallback_plan: 'Tekan Enter',
    },
    uiElements: [],
    multiAgentSession: session,
    step: 2,
    noChangeStreak: 1,
    recentSteps: [],
    blockedOnCurrentScreen: ['- Klik (420, 310) (layar tidak berubah)'],
    activePopups,
  });

  assert.ok(popupHandled.score >= 85, `Expected popup-handling score >= 85, got ${popupHandled.score}`);
  assert.ok(blockedRaw.score <= 20, `Expected blocked raw click ignoring popup <= 20, got ${blockedRaw.score}`);

  // Critic blocks clicking background UIA element while modal popup is active
  const critic = critiqueProposedAction({
    action: { thought: 'Klik background', action: 'click', element_id: 'uia-5' },
    session,
    step: 2,
    noChangeStreak: 0,
    recentSteps: [],
    activePopups,
  });
  assert.equal(critic.approved, false);
  assert.match(critic.reason, /Popup Modal Windows/i);
});

test('CursorAgentManager uses observeDesktopFast, injects live cursor & Windows popup notice into prompt, and routes popup-1 click to screen center', async () => {
  const dispatchedScreen = [];
  const capturedPrompts = [];
  let stepCall = 0;

  const mockController = {
    listWindows: async () => [
      { id: 'window:500:0', hwnd: '500', pid: 42, title: 'Untitled - Notepad', processName: 'notepad' },
    ],
    observeDesktopFast: async () => {
      stepCall += 1;
      const hasPopup = stepCall === 1;
      return {
        jpegBase64: Buffer.from(hasPopup ? 'fake-jpeg-frame-with-popup' : 'fake-jpeg-frame-after-popup').toString('base64'),
        capturedFullScreen: true,
        foreground: {
          hwnd: '500',
          pid: 42,
          title: 'Untitled - Notepad',
          processName: 'notepad',
          bounds: { x: 100, y: 100, width: 800, height: 600 },
          screenWidth: 1920,
          screenHeight: 1080,
        },
        cursor: {
          x: 640,
          y: 360,
          normX: 333,
          normY: 333,
          screenWidth: 1920,
          screenHeight: 1080,
          hoveredElement: '[popup-1] Button "Simpan"',
        },
        popups: hasPopup
          ? [
              {
                hwnd: '9901',
                title: 'Notepad Notice',
                processName: 'notepad',
                kind: 'modal_dialog',
                messageText: 'Simpan dokumen sebelum keluar?',
                bounds: { x: 600, y: 340, width: 400, height: 180 },
                buttons: [
                  {
                    id: 'popup-1',
                    name: 'Simpan',
                    controlType: 'Button',
                    normX: 0.40,
                    normY: 0.50,
                    normW: 0.10,
                    normH: 0.06,
                    isEnabled: true,
                  },
                ],
              },
            ]
          : [],
        uiElements: [],
        openWindows: [
          { id: 'window:500:0', hwnd: '500', pid: 42, title: 'Untitled - Notepad', processName: 'notepad' },
        ],
        captureMs: 42,
      };
    },
    dispatchScreenInput: async (ev) => {
      dispatchedScreen.push(ev);
      return { ok: true };
    },
    dispatchInput: async () => ({ ok: true }),
    controlWindow: async () => ({ ok: true }),
  };

  const states = [];
  const manager = new CursorAgentManager({
    getMainWindow: () => null,
    emitToMain: (ch, payload) => {
      if (ch === 'fm:agent-state') states.push(JSON.parse(JSON.stringify(payload)));
    },
    controller: mockController,
    frameServer: { getSessionInfo: () => null },
  });

  await manager.init();
  await manager.saveConfig({
    provider: 'openai-compatible',
    customBaseUrl: 'http://127.0.0.1:11434/v1',
    customModel: 'qwen2.5vl:7b',
    reasoningEffort: 'balanced',
    stepDelayMs: 10,
    maxSteps: 4,
    turboMode: true,
  });

  // Mock fetch to inspect prompt sent to LLM and return popup-1 click then done
  const origFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = async (_url, opts) => {
    fetchCount += 1;
    const body = JSON.parse(String(opts?.body ?? '{}'));
    const userContent = body.messages?.[1]?.content?.[0]?.text ?? '';
    capturedPrompts.push(userContent);
    const reply =
      fetchCount === 1
        ? {
            thought: 'Klik tombol Simpan pada dialog modal Notepad.',
            strategy: 'uia_control',
            action: 'click',
            element_id: 'popup-1',
            verification_check: 'Dialog Notepad Notice tertutup',
          }
        : {
            thought: 'Dialog sudah tertutup dan dokumen tersimpan.',
            strategy: 'uia_control',
            action: 'done',
            message: 'Popup berhasil dibaca dan tombol Simpan diklik.',
          };
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(reply) } }] }),
    };
  };

  try {
    const started = await manager.startRun({
      prompt: 'Tutup popup Notepad dan klik Simpan',
      targetMode: 'window',
      targetHwnd: '500',
    });
    assert.equal(started.ok, true);

    // Wait for run loop to finish
    for (let i = 0; i < 60; i += 1) {
      const snap = manager.getStateSnapshot();
      if (snap.status === 'completed' || snap.status === 'error') break;
      await new Promise((r) => setTimeout(r, 40));
    }

    const finalSnap = manager.getStateSnapshot();
    assert.equal(finalSnap.status, 'completed');
    assert.ok(capturedPrompts[0].includes('POSISI KURSOR LIVE: (640, 360)'));
    assert.ok(capturedPrompts[0].includes('POPUP / DIALOG / NOTIFIKASI WINDOWS TERDETEKSI'));
    assert.ok(capturedPrompts[0].includes('Simpan dokumen sebelum keluar?'));
    assert.ok(capturedPrompts[0].includes('[popup-1]'));

    // Verify popup-1 center (0.40 + 0.10/2 = 0.45, 0.50 + 0.06/2 = 0.53) was dispatched to screen!
    assert.equal(dispatchedScreen.length, 1);
    assert.equal(dispatchedScreen[0].action, 'click');
    assert.ok(Math.abs(dispatchedScreen[0].normX - 0.45) < 0.01);
    assert.ok(Math.abs(dispatchedScreen[0].normY - 0.53) < 0.01);

    // Verify telemetry was populated on state snapshots
    assert.ok(states.some((s) => s.cursorPosition?.x === 640 && s.activePopups?.length === 1));
    assert.ok(typeof finalSnap.lastCaptureMs === 'number' && finalSnap.lastCaptureMs >= 1);
    assert.ok(typeof finalSnap.activeMemorySummary === 'string' && finalSnap.activeMemorySummary.length > 0);
  } finally {
    globalThis.fetch = origFetch;
    await fs.rm(tmpUserData, { recursive: true, force: true }).catch(() => {});
  }
});
