import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { CursorAgentTargetMode } from './types';

export interface ScheduledAgentTask {
  id: string;
  name: string;
  prompt: string;
  targetMode: CursorAgentTargetMode;
  intervalMinutes: number; // e.g. 60 for hourly, 1440 for daily
  enabled: boolean;
  createdAt: number;
  lastRunAt?: number;
  nextRunAt: number;
  runCount: number;
}

/**
 * Proactive Background Scheduler for FrameMuse.
 * Persists recurring autonomous Windows routines (e.g. daily Downloads organizer,
 * hourly PC health check, workspace prep) and safely triggers them only when the
 * agent is idle.
 */
export class ProactiveScheduler {
  private readonly filePath: string;
  private tasks: ScheduledAgentTask[] = [];
  private timer: NodeJS.Timeout | null = null;
  private onTrigger?: (task: ScheduledAgentTask) => Promise<boolean>;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'agent-schedules.json');
  }

  async init(onTrigger?: (task: ScheduledAgentTask) => Promise<boolean>): Promise<void> {
    this.onTrigger = onTrigger;
    await this.load();
    this.startLoop();
  }

  private async load(): Promise<void> {
    if (!existsSync(this.filePath)) {
      this.tasks = [];
      return;
    }
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as ScheduledAgentTask[];
      if (Array.isArray(parsed)) {
        this.tasks = parsed;
      }
    } catch {
      this.tasks = [];
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(this.tasks, null, 2), 'utf8');
  }

  listTasks(): ScheduledAgentTask[] {
    return [...this.tasks].sort((a, b) => a.nextRunAt - b.nextRunAt);
  }

  async addTask(input: {
    name: string;
    prompt: string;
    intervalMinutes: number;
    targetMode?: CursorAgentTargetMode;
    enabled?: boolean;
  }): Promise<ScheduledAgentTask> {
    const mins = Math.max(5, Math.min(10080, Math.round(input.intervalMinutes || 60)));
    const now = Date.now();
    const task: ScheduledAgentTask = {
      id: `sched-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim().slice(0, 80) || 'Tugas Terjadwal',
      prompt: input.prompt.trim().slice(0, 1200),
      targetMode: input.targetMode ?? 'screen',
      intervalMinutes: mins,
      enabled: input.enabled ?? true,
      createdAt: now,
      nextRunAt: now + mins * 60_000,
      runCount: 0,
    };
    this.tasks.push(task);
    await this.persist();
    return task;
  }

  async toggleTask(id: string, enabled: boolean): Promise<ScheduledAgentTask | null> {
    const found = this.tasks.find((t) => t.id === id);
    if (!found) return null;
    found.enabled = enabled;
    if (enabled && found.nextRunAt <= Date.now()) {
      found.nextRunAt = Date.now() + found.intervalMinutes * 60_000;
    }
    await this.persist();
    return found;
  }

  async deleteTask(id: string): Promise<boolean> {
    const before = this.tasks.length;
    this.tasks = this.tasks.filter((t) => t.id !== id);
    if (this.tasks.length === before) return false;
    await this.persist();
    return true;
  }

  async runTaskNow(id: string): Promise<boolean> {
    const task = this.tasks.find((t) => t.id === id);
    if (!task || !this.onTrigger) return false;
    const started = await this.onTrigger(task);
    if (started) {
      const now = Date.now();
      task.lastRunAt = now;
      task.runCount += 1;
      task.nextRunAt = now + task.intervalMinutes * 60_000;
      await this.persist();
    }
    return started;
  }

  async tick(now = Date.now()): Promise<number> {
    if (!this.onTrigger) return 0;
    let triggered = 0;
    for (const task of this.tasks) {
      if (!task.enabled || task.nextRunAt > now) continue;
      const started = await this.onTrigger(task);
      if (started) {
        task.lastRunAt = now;
        task.runCount += 1;
        task.nextRunAt = now + task.intervalMinutes * 60_000;
        triggered += 1;
        await this.persist();
        break; // Trigger at most 1 scheduled task per tick so runs never collide
      }
    }
    return triggered;
  }

  startLoop(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 30_000);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stopLoop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
