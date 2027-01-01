import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentMemorySkill,
  AutomationRule,
  AutomationTriggerType,
  CursorAgentTargetMode,
  DesktopWindowInfo,
  ProactiveSuggestion,
} from './types';

export interface SystemContextSnapshot {
  openWindows: DesktopWindowInfo[];
  ramUsedPct: number;
  downloadsFileCount: number;
  learnedSkills: AgentMemorySkill[];
  lastCompletedPrompt?: string;
  lastArchetype?: string;
  now?: number;
}

export const DEFAULT_AUTOMATION_RULES: AutomationRule[] = [
  {
    id: 'auto-downloads-hygiene',
    name: 'Rapikan Downloads Saat Menumpuk',
    triggerType: 'downloads_clutter',
    triggerValue: '25',
    actionPrompt:
      'Inspeksi folder Downloads saya, kelompokkan file berdasarkan tipe (Dokumen, Gambar, Video, Arsip, Installer), dan rapikan secara aman tanpa menghapus file apa pun.',
    targetMode: 'screen',
    autonomyMode: 'suggest_first',
    cooldownMinutes: 180,
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
  {
    id: 'auto-ram-guard',
    name: 'Penjaga Performa RAM Tinggi',
    triggerType: 'high_memory_pressure',
    triggerValue: '85',
    actionPrompt:
      'Cek kenapa RAM tinggi saat ini: tampilkan Top 8 proses pemakai RAM terbesar dan beri rekomendasi aman aplikasi mana yang bisa ditutup.',
    targetMode: 'screen',
    autonomyMode: 'suggest_first',
    cooldownMinutes: 60,
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
  {
    id: 'auto-vscode-dev-ready',
    name: 'Asisten Coding Saat VS Code Aktif',
    triggerType: 'app_opened',
    triggerValue: 'code',
    actionPrompt:
      'Periksa status git terbaru dan cek apakah ada error TypeScript atau tes yang gagal di proyek VS Code yang sedang dibuka.',
    targetMode: 'window',
    autonomyMode: 'suggest_first',
    cooldownMinutes: 120,
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
  {
    id: 'auto-capcut-export-checklist',
    name: 'Checklist Pro Saat CapCut Aktif',
    triggerType: 'app_opened',
    triggerValue: 'capcut',
    actionPrompt:
      'Siapkan checklist editing CapCut Desktop: cek timeline, pastikan auto-caption rapi, audio ternormalisasi, dan siap export 1080p/4K.',
    targetMode: 'window',
    autonomyMode: 'suggest_first',
    cooldownMinutes: 120,
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
  {
    id: 'auto-error-dialog-rescue',
    name: 'Deteksi Cepat Error / Crash Aplikasi',
    triggerType: 'error_pattern_detected',
    triggerValue: 'error|crash|not responding|failed',
    actionPrompt:
      'Analisis jendela error atau aplikasi yang bermasalah di layar saat ini, jelaskan penyebabnya, dan berikan langkah perbaikan aman.',
    targetMode: 'screen',
    autonomyMode: 'suggest_first',
    cooldownMinutes: 30,
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
];

/**
 * Pure, deterministic context scanner that evaluates event-driven rules,
 * repeated-skill macro opportunities, and post-task next-step initiatives (0 LLM calls).
 */
export function evaluateProactiveInitiatives(
  rules: AutomationRule[],
  ctx: SystemContextSnapshot
): ProactiveSuggestion[] {
  const now = ctx.now ?? Date.now();
  const suggestions: ProactiveSuggestion[] = [];
  const seenIds = new Set<string>();

  const windowBlob = ctx.openWindows
    .map((w) => `${w.processName} ${w.title}`.toLowerCase())
    .join(' | ');

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (
      rule.lastTriggeredAt &&
      now - rule.lastTriggeredAt < Math.max(1, rule.cooldownMinutes) * 60_000
    ) {
      continue;
    }

    let matched = false;
    let reason = '';
    let priority: ProactiveSuggestion['priority'] = 'medium';

    if (rule.triggerType === 'downloads_clutter') {
      const threshold = Math.max(5, Number(rule.triggerValue) || 25);
      if (ctx.downloadsFileCount >= threshold) {
        matched = true;
        reason = `Folder Downloads berisi ${ctx.downloadsFileCount} file (ambang batas ${threshold}).`;
        priority = ctx.downloadsFileCount >= threshold * 2 ? 'high' : 'medium';
      }
    } else if (rule.triggerType === 'high_memory_pressure') {
      const thresholdPct = Math.max(50, Math.min(98, Number(rule.triggerValue) || 85));
      if (ctx.ramUsedPct >= thresholdPct) {
        matched = true;
        reason = `Penggunaan RAM mencapai ${ctx.ramUsedPct}% (ambang batas ${thresholdPct}%).`;
        priority = 'high';
      }
    } else if (rule.triggerType === 'app_opened') {
      const needle = rule.triggerValue.trim().toLowerCase();
      if (needle && windowBlob.includes(needle)) {
        matched = true;
        reason = `Aplikasi "${rule.triggerValue}" terdeteksi sedang aktif di Windows.`;
        priority = 'medium';
      }
    } else if (rule.triggerType === 'error_pattern_detected') {
      const tokens = rule.triggerValue
        .split('|')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const hit = tokens.find((tok) => windowBlob.includes(tok));
      if (hit) {
        matched = true;
        reason = `Pola gangguan ("${hit}") terdeteksi pada jendela aktif.`;
        priority = 'high';
      }
    } else if (rule.triggerType === 'repeated_workflow_detected') {
      const minHits = Math.max(2, Number(rule.triggerValue) || 3);
      const hotSkill = ctx.learnedSkills.find(
        (s) => s.status === 'verified' && s.successCount >= minHits
      );
      if (hotSkill) {
        matched = true;
        reason = `Pola "${hotSkill.intent}" sudah sukses ${hotSkill.successCount}x — siap diotomatisasi rutin.`;
        priority = 'low';
      }
    }

    if (matched && !seenIds.has(rule.id)) {
      seenIds.add(rule.id);
      suggestions.push({
        id: `init-${rule.id}`,
        ruleId: rule.id,
        title: rule.name,
        reason,
        prompt: rule.actionPrompt,
        targetMode: rule.targetMode,
        priority,
        badge: rule.autonomyMode === 'auto_safe_only' ? 'Otomatis Aman' : 'Inisiatif AI',
        canAutoRun: rule.autonomyMode === 'auto_safe_only',
      });
    }
  }

  // Proactive Initiative 2: Detect frequently repeated verified skills and propose 1-click reuse
  const topSkill = [...ctx.learnedSkills]
    .filter((s) => s.status === 'verified' && s.successCount >= 2)
    .sort((a, b) => b.successCount - a.successCount)[0];
  if (topSkill && !seenIds.has(`skill-${topSkill.id}`)) {
    seenIds.add(`skill-${topSkill.id}`);
    suggestions.push({
      id: `init-skill-${topSkill.id}`,
      title: `Jalankan Makro Favorit: ${topSkill.intent.slice(0, 42)}`,
      reason: `Anda sering berhasil menjalankan alur ini di ${topSkill.appContext} (${topSkill.successCount}x terverifikasi).`,
      prompt: topSkill.intent,
      targetMode: 'auto',
      priority: 'low',
      badge: 'Makro Cepat',
      canAutoRun: false,
    });
  }

  // Proactive Initiative 3: Post-task intelligent next-step suggestion
  if (ctx.lastArchetype) {
    const followUpMap: Record<
      string,
      { title: string; reason: string; prompt: string; targetMode: CursorAgentTargetMode }
    > = {
      expert_programming: {
        title: 'Verifikasi Git Status & Unit Test',
        reason: 'Setelah sesi pemrograman, audit cepat git diff & test mencegah regresi.',
        prompt: 'Cek git status dan jalankan unit test proyek aktif lalu laporkan ringkasannya.',
        targetMode: 'window',
      },
      daily_file_organization: {
        title: 'Cek Ruang Disk & File Duplikat Terbesar',
        reason: 'Melanjutkan perapihan file dengan audit file berukuran besar di drive C:.',
        prompt: 'Cek kapasitas ruang disk drive C: dan tampilkan 10 file terbesar di folder Downloads/Documents secara read-only.',
        targetMode: 'screen',
      },
      expert_capcut: {
        title: 'Cek Folder Render & Bitrate Video Hasil',
        reason: 'Memastikan file ekspor CapCut memiliki resolusi dan audio bersih via ffprobe.',
        prompt: 'Periksa file video terbaru di folder Videos/Downloads dan tampilkan resolusi, FPS, serta durasinya.',
        targetMode: 'screen',
      },
      expert_photoshop: {
        title: 'Audit Aset Ekspor PNG/WebP Terbaru',
        reason: 'Memastikan ukuran file aset desain optimal sebelum diunggah.',
        prompt: 'Cek daftar gambar terbaru yang baru diekspor beserta dimensi dan ukuran filenya secara read-only.',
        targetMode: 'screen',
      },
    };
    const nextStep = followUpMap[ctx.lastArchetype];
    if (nextStep) {
      suggestions.push({
        id: `init-next-${ctx.lastArchetype}`,
        title: nextStep.title,
        reason: nextStep.reason,
        prompt: nextStep.prompt,
        targetMode: nextStep.targetMode,
        priority: 'medium',
        badge: 'Langkah Lanjutan',
        canAutoRun: false,
      });
    }
  }

  const order = { high: 0, medium: 1, low: 2 };
  return suggestions.sort((a, b) => order[a.priority] - order[b.priority]).slice(0, 5);
}

/**
 * Collects live lightweight Windows telemetry (RAM %, Downloads file count) safely in <15ms.
 */
export async function collectLiveSystemTelemetry(): Promise<{
  ramUsedPct: number;
  downloadsFileCount: number;
}> {
  const total = os.totalmem();
  const free = os.freemem();
  const ramUsedPct = total > 0 ? Math.round(((total - free) / total) * 100) : 0;

  let downloadsFileCount = 0;
  try {
    const dlDir = path.join(os.homedir(), 'Downloads');
    if (existsSync(dlDir)) {
      const entries = await fs.readdir(dlDir, { withFileTypes: true });
      downloadsFileCount = entries.filter((e) => e.isFile()).length;
    }
  } catch {
    downloadsFileCount = 0;
  }

  return { ramUsedPct, downloadsFileCount };
}

/**
 * Persisted Event-Driven Automation Rule Manager.
 */
export class ProactiveInitiativeManager {
  private readonly filePath: string;
  private rules: AutomationRule[] = [];
  private loaded = false;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'agent-automations.json');
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!existsSync(this.filePath)) {
      this.rules = DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
      await this.persist();
      return;
    }
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as AutomationRule[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.rules = parsed;
      } else {
        this.rules = DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
      }
    } catch {
      this.rules = DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(this.rules, null, 2), 'utf8');
  }

  listRules(): AutomationRule[] {
    return this.rules.map((r) => ({ ...r }));
  }

  async addRule(input: {
    name: string;
    triggerType: AutomationTriggerType;
    triggerValue: string;
    actionPrompt: string;
    targetMode?: CursorAgentTargetMode;
    autonomyMode?: 'suggest_first' | 'auto_safe_only';
    cooldownMinutes?: number;
  }): Promise<AutomationRule> {
    await this.init();
    const rule: AutomationRule = {
      id: `auto-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim().slice(0, 80) || 'Aturan Automasi Baru',
      triggerType: input.triggerType,
      triggerValue: input.triggerValue.trim().slice(0, 120),
      actionPrompt: input.actionPrompt.trim().slice(0, 1000),
      targetMode: input.targetMode ?? 'screen',
      autonomyMode: input.autonomyMode ?? 'suggest_first',
      cooldownMinutes: Math.max(5, Math.min(1440, Math.round(input.cooldownMinutes || 60))),
      enabled: true,
      triggerCount: 0,
      isBuiltin: false,
    };
    this.rules.push(rule);
    await this.persist();
    return rule;
  }

  async toggleRule(id: string, enabled: boolean): Promise<AutomationRule | null> {
    await this.init();
    const found = this.rules.find((r) => r.id === id);
    if (!found) return null;
    found.enabled = enabled;
    await this.persist();
    return { ...found };
  }

  async deleteRule(id: string): Promise<boolean> {
    await this.init();
    const before = this.rules.length;
    this.rules = this.rules.filter((r) => r.id !== id);
    if (this.rules.length === before) return false;
    await this.persist();
    return true;
  }

  async markRuleTriggered(id: string, now = Date.now()): Promise<void> {
    await this.init();
    const found = this.rules.find((r) => r.id === id);
    if (!found) return;
    found.lastTriggeredAt = now;
    found.triggerCount += 1;
    await this.persist();
  }

  evaluate(ctx: SystemContextSnapshot): ProactiveSuggestion[] {
    return evaluateProactiveInitiatives(this.rules, ctx);
  }
}
