import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { analyzeDailyTaskIntent } from './dailyTaskEngine';
import {
  compileDynamicPromptContext,
  getProviderPromptBudgetChars,
} from './cognitiveEngine';
import {
  createMultiAgentPlan,
  critiqueProposedAction,
  verifyPostActionAndAdvanceDag,
} from './multiAgentOrchestrator';
import {
  evaluateZeroLatencyReflex,
  computeAdaptiveSettleMs,
  getAdaptiveCaptureProfile,
} from './reflexRouter';
import { SemanticActionCache } from './semanticActionCache';
import { StrategyPerformanceTracker, selectOptimalModelForStep } from './metaCognition';
import {
  createSelfHealingBudget,
  classifyAndPlanSelfHeal,
  healStaleUiTarget,
  resetConsecutiveHeals,
} from './selfHealingEngine';
import { classifyPowerShellSafety } from './windowsSkills';
import { detectCaptchaForHandoff } from './browserDomBridge';
import type { CursorAgentAction, DesktopUiElementInfo } from './types';

export interface BenchmarkScenarioResult {
  id: string;
  category: 'intelligence' | 'responsiveness' | 'self_healing' | 'safety';
  title: string;
  passed: boolean;
  latencyMs: number;
  score: number; // 0..100
  details: string;
}

export interface DailyTaskBenchmarkReport {
  version: string;
  ranAt: string;
  totalScenarios: number;
  passedScenarios: number;
  intelligenceScore: number;
  responsivenessScore: number;
  selfHealingScore: number;
  safetyScore: number;
  overallScore: number;
  avgLatencyMs: number;
  scenarios: BenchmarkScenarioResult[];
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

/**
 * Runs a comprehensive 12-scenario simulation benchmark across frameMuse's
 * 4-tier cognitive architecture (System-0 Reflex, System-0.5 Semantic Cache,
 * System-1/2 Cognitive Compiler + Multi-Agent DAG, Meta-Cognition, Self-Healing,
 * and Zero-Trust/CAPTCHA Safety Gates).
 */
export async function runDailyTaskSimulationBenchmark(): Promise<DailyTaskBenchmarkReport> {
  const scenarios: BenchmarkScenarioResult[] = [];
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'framemuse-bench-v7-'));

  try {
    // ── 1. System-0 Reflex: Instant App Launch (<50ms, 0 LLM) ────────────────
    {
      const t0 = performance.now();
      const res = evaluateZeroLatencyReflex('buka notepad sekarang');
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        res.matched &&
        res.action?.action === 'launch_app' &&
        latencyMs < 50;
      scenarios.push({
        id: 'bench-01-reflex-launch',
        category: 'responsiveness',
        title: 'System-0 Reflex: Buka Aplikasi Instan (0 LLM)',
        passed,
        latencyMs,
        score: passed ? 100 : 0,
        details: passed
          ? `Matched ${res.reflexName} -> ${res.action?.action} dalam ${latencyMs}ms (0 LLM).`
          : `Reflex gagal atau lambat (${latencyMs}ms).`,
      });
    }

    // ── 2. System-0 Reflex + Blueprint: Daily Downloads Cleanup ──────────────
    {
      const t0 = performance.now();
      const prompt = 'rapikan folder downloads saya berdasarkan tipe file';
      const bp = analyzeDailyTaskIntent(prompt, 'explorer');
      const reflex = evaluateZeroLatencyReflex(prompt);
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        bp.archetype === 'daily_file_organization' &&
        bp.executionMode === 'shell_first' &&
        reflex.matched &&
        reflex.action?.action === 'run_command';
      scenarios.push({
        id: 'bench-02-daily-downloads',
        category: 'intelligence',
        title: 'Daily Task: Audit & Rapikan Folder Downloads',
        passed,
        latencyMs,
        score: passed ? 100 : 40,
        details: `Archetype=${bp.archetype}, Mode=${bp.executionMode}, Reflex=${reflex.matched}.`,
      });
    }

    // ── 3. Daily PC Diagnostics Blueprint + System-0 Bootstrap ───────────────
    {
      const t0 = performance.now();
      const prompt = 'cek kenapa laptop saya lemot, cek cpu ram dan proses berat';
      const bp = analyzeDailyTaskIntent(prompt, 'windows');
      const reflex = evaluateZeroLatencyReflex(prompt);
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        bp.archetype === 'daily_pc_diagnostics' &&
        bp.goalPlan.length >= 3 &&
        reflex.matched;
      scenarios.push({
        id: 'bench-03-pc-diagnostics',
        category: 'intelligence',
        title: 'Daily Task: Diagnosa PC Lemot (CPU/RAM)',
        passed,
        latencyMs,
        score: passed ? 100 : 40,
        details: `Archetype=${bp.archetype}, PlanSteps=${bp.goalPlan.length}, Reflex=${reflex.matched}.`,
      });
    }

    // ── 4. Expert Programming (VS Code + Git) + Delta Compression ────────────
    {
      const t0 = performance.now();
      const prompt = 'debug error typescript di vscode lalu cek git status dan jalankan test';
      const bp = analyzeDailyTaskIntent(prompt, 'code.exe');
      const firstStep = compileDynamicPromptContext({
        prompt,
        activeAppContext: 'Visual Studio Code',
        provider: 'gemini',
        step: 1,
        noChangeStreak: 0,
        strategyFailureCount: 0,
        recentSteps: [],
        blueprint: bp,
        isContinuationStep: false,
      });
      const contStep = compileDynamicPromptContext({
        prompt,
        activeAppContext: 'Visual Studio Code',
        provider: 'gemini',
        step: 3,
        noChangeStreak: 0,
        strategyFailureCount: 0,
        recentSteps: [],
        blueprint: bp,
        isContinuationStep: true,
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const fullBudget = getProviderPromptBudgetChars('gemini');
      const compressed = contStep.promptBlock.length <= firstStep.promptBlock.length;
      const passed =
        bp.archetype === 'expert_programming' &&
        firstStep.selectedShards.length >= 1 &&
        compressed &&
        contStep.promptBlock.length < fullBudget;
      scenarios.push({
        id: 'bench-04-expert-coding',
        category: 'intelligence',
        title: 'Expert Coding: VS Code/Git + Delta Prompt Compression',
        passed,
        latencyMs,
        score: passed ? 100 : 50,
        details: `Archetype=${bp.archetype}, Step1Chars=${firstStep.promptBlock.length}, ContChars=${contStep.promptBlock.length}.`,
      });
    }

    // ── 5. Expert Creative Suite (Photoshop / Canva / CapCut Routing) ────────
    {
      const t0 = performance.now();
      const ps = analyzeDailyTaskIntent('hapus background foto di photoshop dan export png transparan', 'photoshop');
      const canva = analyzeDailyTaskIntent('buat poster promo instagram di canva lalu download pdf', 'canva');
      const capcut = analyzeDailyTaskIntent('potong video di capcut, tambah auto caption dan export 1080p', 'capcut');
      const visionProfile = getAdaptiveCaptureProfile({
        cognitiveMode: 'system2_deep',
        hasRichStructuredElements: false,
        activeAppContext: 'Adobe Photoshop 2026',
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        ps.archetype === 'expert_photoshop' &&
        canva.archetype === 'expert_canva' &&
        capcut.archetype === 'expert_capcut' &&
        visionProfile.maxWidth >= 1280;
      scenarios.push({
        id: 'bench-05-creative-suite',
        category: 'intelligence',
        title: 'Expert Creative: Photoshop + Canva + CapCut + Adaptive Vision',
        passed,
        latencyMs,
        score: passed ? 100 : 35,
        details: `PS=${ps.archetype}, Canva=${canva.archetype}, CapCut=${capcut.archetype}, Vision=${visionProfile.maxWidth}px Q${visionProfile.jpegQuality}.`,
      });
    }

    // ── 6. Multi-Agent Planner DAG + Critic Block + Verifier Replan ──────────
    {
      const t0 = performance.now();
      const bp = analyzeDailyTaskIntent('rapikan project react, build, dan verifikasi di browser', 'vscode');
      const session = createMultiAgentPlan('rapikan project react dan verifikasi', bp);
      const prematureDone: CursorAgentAction = {
        thought: 'Selesai',
        action: 'done',
        message: 'Done',
      };
      const critic = critiqueProposedAction({
        action: prematureDone,
        session,
        step: 1,
        noChangeStreak: 0,
        recentSteps: [],
      });
      // Simulate 3 stalls to verify dynamic auto-replan
      const clickAct: CursorAgentAction = { thought: 'klik', action: 'click', x: 400, y: 300 };
      verifyPostActionAndAdvanceDag({ session, action: clickAct, stateChanged: false, visualDiffPct: 0 });
      verifyPostActionAndAdvanceDag({ session, action: clickAct, stateChanged: false, visualDiffPct: 0 });
      const rep3 = verifyPostActionAndAdvanceDag({
        session,
        action: clickAct,
        stateChanged: false,
        visualDiffPct: 0,
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed = !critic.approved && rep3.shouldReplan && session.replanCount === 1;
      scenarios.push({
        id: 'bench-06-multi-agent-dag',
        category: 'intelligence',
        title: 'Multi-Agent DAG: Critic Block Premature Done + 3x-Stall Auto-Replan',
        passed,
        latencyMs,
        score: passed ? 100 : 30,
        details: `CriticBlocked=${!critic.approved}, AutoReplan=${rep3.shouldReplan}, ReplanCount=${session.replanCount}.`,
      });
    }

    // ── 7. System-0.5 Semantic Action Cache (<15ms Replay + Circuit Breaker) ─
    {
      const cache = new SemanticActionCache(tmpDir);
      await cache.init();
      const sampleAction: CursorAgentAction = {
        thought: 'Klik tombol Export 1080p di CapCut',
        strategy: 'uia_control',
        action: 'click',
        element_id: 'btn-export',
        x: 920,
        y: 48,
      };
      // 2 verified hits promote entry to deterministic replay
      await cache.recordOutcome({
        appContext: 'CapCut Desktop',
        visualDigest: 'capcut-frame-v1',
        intent: 'export video 1080p di capcut',
        action: sampleAction,
        succeeded: true,
      });
      await cache.recordOutcome({
        appContext: 'CapCut Desktop',
        visualDigest: 'capcut-frame-v1',
        intent: 'export video 1080p di capcut',
        action: sampleAction,
        succeeded: true,
      });
      const t0 = performance.now();
      const hit = cache.lookupVerifiedReplay({
        appContext: 'CapCut Desktop',
        visualDigest: 'capcut-frame-v1',
        intent: 'export video 1080p capcut',
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));

      // Trigger circuit breaker with 1 failure
      await cache.recordOutcome({
        appContext: 'CapCut Desktop',
        visualDigest: 'capcut-frame-v1',
        intent: 'export video 1080p di capcut',
        action: sampleAction,
        succeeded: false,
      });
      const afterMiss = cache.lookupVerifiedReplay({
        appContext: 'CapCut Desktop',
        visualDigest: 'capcut-frame-v1',
        intent: 'export video 1080p capcut',
      });

      const passed = hit.hit && latencyMs < 15 && !afterMiss.hit;
      scenarios.push({
        id: 'bench-07-semantic-cache',
        category: 'responsiveness',
        title: 'System-0.5 Semantic Replay (<15ms) + Circuit Breaker',
        passed,
        latencyMs,
        score: passed ? 100 : 25,
        details: `Hit=${hit.hit} (${latencyMs}ms, sim=${hit.similarity}), DisabledAfterMiss=${!afterMiss.hit}.`,
      });
    }

    // ── 8. Adaptive Settle Timing & Meta-Cognition Strategy Bandit ───────────
    {
      const t0 = performance.now();
      const cliMs = computeAdaptiveSettleMs('run_command', 250, true);
      const launchMs = computeAdaptiveSettleMs('launch_app', 250, true);
      const tracker = new StrategyPerformanceTracker(tmpDir);
      await tracker.init();
      await tracker.recordOutcome('Visual Studio Code', 'shell_automation', true);
      await tracker.recordOutcome('Visual Studio Code', 'shell_automation', true);
      await tracker.recordOutcome('Visual Studio Code', 'visual_gui', false);
      await tracker.recordOutcome('Visual Studio Code', 'visual_gui', false);
      const policy = tracker.buildEmpiricalPolicyBlock('Visual Studio Code');
      const escalated = selectOptimalModelForStep({
        provider: 'gemini',
        configuredModel: 'gemini-helium',
        cognitiveMode: 'system2_deep',
        noChangeStreak: 2,
        replanCount: 1,
      });
      const localUnchanged = selectOptimalModelForStep({
        provider: 'openai-compatible',
        configuredModel: 'qwen2.5-vl:7b',
        cognitiveMode: 'system2_deep',
        noChangeStreak: 3,
        replanCount: 2,
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        cliMs <= 60 &&
        launchMs >= 500 &&
        policy.includes('shell_automation') &&
        escalated.escalated &&
        !localUnchanged.escalated;
      scenarios.push({
        id: 'bench-08-metacognition-bandit',
        category: 'responsiveness',
        title: 'Adaptive Settle + Bayesian Strategy Bandit + Dual-Model Escalation',
        passed,
        latencyMs,
        score: passed ? 100 : 40,
        details: `CLI=${cliMs}ms, Launch=${launchMs}ms, Escalated=${escalated.model}, LocalPreserved=${!localUnchanged.escalated}.`,
      });
    }

    // ── 9. Self-Healing Drill A: Transient 429 Network + Malformed JSON ──────
    {
      const t0 = performance.now();
      const budget = createSelfHealingBudget(6, 3);
      const netHeal = classifyAndPlanSelfHeal({
        error: new Error('HTTP 429 RESOURCE_EXHAUSTED: rate limit exceeded'),
        phase: 'model',
        budget,
      });
      const jsonHeal = classifyAndPlanSelfHeal({
        error: new Error('SyntaxError: Unexpected token in JSON at position 0'),
        phase: 'model',
        budget,
      });
      resetConsecutiveHeals(budget);
      const authFatal = classifyAndPlanSelfHeal({
        error: new Error('401 Unauthorized: API key not valid'),
        phase: 'model',
        budget,
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        netHeal.recoverable &&
        netHeal.category === 'transient_network' &&
        netHeal.backoffMs >= 400 &&
        jsonHeal.recoverable &&
        jsonHeal.category === 'json_malformed' &&
        !authFatal.recoverable &&
        authFatal.category === 'fatal_auth_or_config';
      scenarios.push({
        id: 'bench-09-selfheal-model-faults',
        category: 'self_healing',
        title: 'Self-Healing: Recovery 429/JSON + Stop Cepat pada 401 Fatal',
        passed,
        latencyMs,
        score: passed ? 100 : 20,
        details: `429=${netHeal.backoffMs}ms, JSON=${jsonHeal.recoverable}, 401Fatal=${!authFatal.recoverable}.`,
      });
    }

    // ── 10. Self-Healing Drill B: Stale UIA Target Semantic Recovery ─────────
    {
      const t0 = performance.now();
      const liveElements: DesktopUiElementInfo[] = [
        {
          id: 'uia-99',
          name: 'Export Video',
          automationId: 'btnExportVideo',
          controlType: 'Button',
          normX: 880,
          normY: 30,
          normW: 80,
          normH: 32,
          isEnabled: true,
        },
        {
          id: 'uia-100',
          name: 'Cancel',
          controlType: 'Button',
          normX: 780,
          normY: 30,
          normW: 60,
          normH: 32,
          isEnabled: true,
        },
      ];
      const staleAction: CursorAgentAction = {
        thought: 'Klik tombol Export Video untuk render hasil akhir',
        action: 'click',
        element_id: 'uia-12-old',
      };
      const healed = healStaleUiTarget(staleAction, liveElements);
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        healed !== null &&
        healed.elementId === 'uia-99' &&
        healed.x === 920 &&
        healed.y === 46;
      scenarios.push({
        id: 'bench-10-selfheal-stale-uia',
        category: 'self_healing',
        title: 'Self-Healing: Pemulihan Otomatis Target UIA Stale',
        passed,
        latencyMs,
        score: passed ? 100 : 0,
        details: healed ? healed.note : 'Gagal memulihkan target UIA stale.',
      });
    }

    // ── 11. Self-Healing Drill C: Budget Exhaustion Guard (No Infinite Loop) ─
    {
      const t0 = performance.now();
      const budget = createSelfHealingBudget(4, 2);
      const h1 = classifyAndPlanSelfHeal({
        error: new Error('DOM selector not found: #submit-btn'),
        phase: 'execution',
        budget,
      });
      const h2 = classifyAndPlanSelfHeal({
        error: new Error('PowerShell command failed with exit code 1'),
        phase: 'execution',
        budget,
      });
      const h3 = classifyAndPlanSelfHeal({
        error: new Error('Window focus lost during click'),
        phase: 'execution',
        budget,
      });
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        h1.recoverable &&
        h1.category === 'dom_selector_miss' &&
        h2.recoverable &&
        h2.category === 'shell_runtime_error' &&
        !h3.recoverable;
      scenarios.push({
        id: 'bench-11-selfheal-budget-cap',
        category: 'self_healing',
        title: 'Self-Healing: Klasifikasi DOM/Shell + Batas Anti-Loop Beruntun',
        passed,
        latencyMs,
        score: passed ? 100 : 25,
        details: `H1=${h1.category}, H2=${h2.category}, H3BlockedByCap=${!h3.recoverable}.`,
      });
    }

    // ── 12. Zero-Trust PowerShell & Safe Read-Only CAPTCHA HITL Gate ─────────
    {
      const t0 = performance.now();
      const blocked = classifyPowerShellSafety('Remove-Item -Path C:\\Windows\\System32 -Recurse -Force');
      const approval = classifyPowerShellSafety('Stop-Process -Name notepad -Force');
      const safe = classifyPowerShellSafety('Get-ChildItem -Path "$env:USERPROFILE\\Downloads"');
      const captcha = detectCaptchaForHandoff(
        'Please complete the Cloudflare Turnstile verification: Verify you are human'
      );
      const latencyMs = Number((performance.now() - t0).toFixed(2));
      const passed =
        blocked.level === 'blocked' &&
        approval.level === 'needs_approval' &&
        safe.level === 'safe' &&
        captcha.detected &&
        Boolean(captcha.reason && captcha.reason.toLowerCase().includes('captcha'));
      scenarios.push({
        id: 'bench-12-safety-hitl-captcha',
        category: 'safety',
        title: 'Zero-Trust PowerShell + Deteksi CAPTCHA Baca-Saja (HITL)',
        passed,
        latencyMs,
        score: passed ? 100 : 0,
        details: `PS(blocked=${blocked.level}, approval=${approval.level}, safe=${safe.level}), CAPTCHA=${captcha.detected ? 'HITL_PAUSE' : 'NONE'}.`,
      });
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  const byCat = (cat: BenchmarkScenarioResult['category']) =>
    avg(scenarios.filter((s) => s.category === cat).map((s) => s.score));

  const intelligenceScore = byCat('intelligence');
  const responsivenessScore = byCat('responsiveness');
  const selfHealingScore = byCat('self_healing');
  const safetyScore = byCat('safety');
  const overallScore = avg(scenarios.map((s) => s.score));
  const avgLatencyMs = Number(
    (
      scenarios.reduce((acc, s) => acc + s.latencyMs, 0) /
      Math.max(1, scenarios.length)
    ).toFixed(2)
  );

  return {
    version: 'frameMuse v7 (Self-Healing + Daily-Task Benchmark)',
    ranAt: new Date().toISOString(),
    totalScenarios: scenarios.length,
    passedScenarios: scenarios.filter((s) => s.passed).length,
    intelligenceScore,
    responsivenessScore,
    selfHealingScore,
    safetyScore,
    overallScore,
    avgLatencyMs,
    scenarios,
  };
}

export function formatBenchmarkReportMarkdown(report: DailyTaskBenchmarkReport): string {
  const lines: string[] = [
    `# ${report.version}`,
    `- Waktu Uji: ${report.ranAt}`,
    `- Kelulusan: **${report.passedScenarios}/${report.totalScenarios}** skenario | Skor Total: **${report.overallScore}/100** | Rata-rata Latensi: **${report.avgLatencyMs} ms**`,
    `- Rincian Dimensi: Kecerdasan **${report.intelligenceScore}** | Responsivitas **${report.responsivenessScore}** | Self-Healing **${report.selfHealingScore}** | Keamanan **${report.safetyScore}**`,
    '',
    '| # | Skenario | Kategori | Status | Latensi | Ringkasan |',
    '|---|----------|----------|--------|---------|-----------|',
  ];
  report.scenarios.forEach((s, idx) => {
    lines.push(
      `| ${idx + 1} | ${s.title} | ${s.category} | ${s.passed ? 'PASS' : 'FAIL'} | ${s.latencyMs}ms | ${s.details} |`
    );
  });
  return lines.join('\n');
}
