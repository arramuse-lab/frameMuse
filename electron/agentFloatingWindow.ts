import { BrowserWindow, screen } from 'electron';
import type { IslandMode, IslandStateSnapshot } from './types';

/** Opacity used while the cursor agent is running in the background. */
export const AGENT_FLOAT_DIM_OPACITY = 0.15;

const POLL_MS = 100;
const ICON_HOVER_EXPAND_MS = 160;
const IDLE_LEAVE_COLLAPSE_MS = 1200;
const RUNNING_LEAVE_COLLAPSE_MS = 500;
const AGENT_CURSOR_TOLERANCE_PX = 8;

interface Point {
  x: number;
  y: number;
}

export interface IslandBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes webcam-anchored top-center bounds on the primary display for each Dynamic Island mode.
 */
export function computeWebcamIslandBounds(mode: IslandMode): IslandBounds {
  const display = screen.getPrimaryDisplay();
  const wa = display.workArea;
  const topY = wa.y + 4;

  if (mode === 'icon') {
    const width = 96;
    const height = 60;
    return {
      x: wa.x + Math.round((wa.width - width) / 2),
      y: topY,
      width,
      height,
    };
  }

  if (mode === 'bar') {
    const width = Math.min(960, Math.max(640, wa.width - 24));
    const height = 96;
    return {
      x: wa.x + Math.round((wa.width - width) / 2),
      y: topY,
      width,
      height,
    };
  }

  const width = Math.min(960, Math.max(680, wa.width - 24));
  const height = Math.min(568, Math.max(420, wa.height - 28));
  return {
    x: wa.x + Math.round((wa.width - width) / 2),
    y: topY,
    width,
    height,
  };
}

/**
 * Controls the webcam-anchored iPhone Liquid Glass Dynamic Island floating window:
 * - Centered right below the webcam at the top of the primary monitor.
 * - Auto-hides to a compact Liquid Glass icon pill (`icon` mode) when idle/not hovered.
 * - Hovering the icon or clicking / pressing Alt+Shift+M expands horizontally (`bar` / `drawer`).
 * - While the agent is running, collapses to a 15% opacity click-through icon so the real
 *   cursor moves freely over Windows apps without obstruction; hovering reveals it cleanly.
 * - Approval / human-in-the-loop prompts automatically expand to `drawer` at 100% opacity.
 */
export class FloatingAgentController {
  private readonly getWindow: () => BrowserWindow | null;
  private readonly onStateChange?: (state: IslandStateSnapshot) => void;

  private mode: IslandMode = 'bar';
  private autoHide = true;
  private pinned = false;
  private running = false;
  private waitingForHuman = false;
  private revealed = true;
  private inputActive = false;
  private captureHidden = false;

  private hoverInsideSince: number | null = null;
  private mouseOutsideSince: number | null = null;
  private manualExpandUntil = 0;
  private agentCursorPoint: Point | null = null;
  private pollTimer: NodeJS.Timeout | null = null;

  constructor(
    getWindow: () => BrowserWindow | null,
    onStateChange?: (state: IslandStateSnapshot) => void
  ) {
    this.getWindow = getWindow;
    this.onStateChange = onStateChange;
  }

  attachWindow(): void {
    this.applyBounds(this.mode);
    this.applyVisualOpacity();
    this.startPolling();
    this.emitState();
  }

  getState(): IslandStateSnapshot {
    return {
      mode: this.mode,
      autoHide: this.autoHide,
      pinned: this.pinned,
      dimmed: !this.revealed,
    };
  }

  setState(patch: { mode?: IslandMode; autoHide?: boolean; pinned?: boolean }): IslandStateSnapshot {
    let changed = false;
    if (typeof patch.autoHide === 'boolean' && patch.autoHide !== this.autoHide) {
      this.autoHide = patch.autoHide;
      changed = true;
    }
    if (typeof patch.pinned === 'boolean' && patch.pinned !== this.pinned) {
      this.pinned = patch.pinned;
      changed = true;
    }
    if (patch.mode && patch.mode !== this.mode) {
      this.mode = patch.mode;
      this.applyBounds(this.mode);
      if (this.mode !== 'icon') {
        this.revealed = true;
        this.manualExpandUntil = Date.now() + 2600;
        this.mouseOutsideSince = null;
      }
      changed = true;
    }
    if (changed) {
      this.applyVisualOpacity();
      this.emitState();
    }
    return this.getState();
  }

  toggleFromShortcut(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    if (this.mode === 'icon') {
      this.setState({ mode: 'bar' });
      win.focus();
    } else if (!this.waitingForHuman) {
      this.setState({ mode: 'icon' });
    }
  }

  /** Called whenever the agent run status changes. */
  setAgentStatus(status: string): void {
    const isRunning = status === 'running';
    const needsHuman = status === 'waiting-approval' || status === 'waiting-user';

    if (needsHuman) {
      this.waitingForHuman = true;
      this.running = false;
      this.inputActive = false;
      this.revealed = true;
      this.mode = 'drawer';
      this.applyBounds('drawer');
      this.applyVisualOpacity();
      const win = this.getWindow();
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.show();
      }
      this.emitState();
      return;
    }

    this.waitingForHuman = false;
    this.setRunning(isRunning);
  }

  /** Backwards-compatible hook for running state transitions. */
  setRunning(running: boolean): void {
    if (this.running === running) {
      return;
    }
    this.running = running;
    this.hoverInsideSince = null;
    this.mouseOutsideSince = null;
    this.agentCursorPoint = null;
    if (running) {
      this.startPolling();
      if (!this.pinned) {
        this.mode = 'icon';
        this.applyBounds('icon');
      }
      this.applyDimmed();
      this.emitState();
    } else {
      this.inputActive = false;
      this.revealed = true;
      this.applyVisualOpacity();
      this.emitState();
    }
  }

  /** Ensure the agent's next synthetic click/keystroke never hits the floating window. */
  beforeAgentInput(): void {
    this.inputActive = true;
    this.hoverInsideSince = null;
    if (this.running) {
      this.applyDimmed();
    }
  }

  afterAgentInput(): void {
    this.inputActive = false;
    this.hoverInsideSince = null;
    try {
      this.agentCursorPoint = screen.getCursorScreenPoint();
    } catch {
      this.agentCursorPoint = null;
    }
  }

  /** Temporarily hide (opacity 0) during full-screen capture so the AI only sees desktop apps. */
  async beforeScreenCapture(): Promise<void> {
    const win = this.getWindow();
    if (!win || win.isDestroyed() || !win.isVisible()) {
      return;
    }
    this.captureHidden = true;
    win.setOpacity(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  afterScreenCapture(): void {
    if (!this.captureHidden) {
      return;
    }
    this.captureHidden = false;
    this.applyVisualOpacity();
  }

  dispose(): void {
    this.stopPolling();
    this.running = false;
    this.waitingForHuman = false;
    this.inputActive = false;
    this.captureHidden = false;
    this.hoverInsideSince = null;
    this.mouseOutsideSince = null;
    this.agentCursorPoint = null;
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }

  private applyBounds(mode: IslandMode): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return;
    }
    try {
      const target = computeWebcamIslandBounds(mode);
      win.setBounds(target, false);
    } catch {
      // Ignore bounds errors if window is closing
    }
  }

  private applyDimmed(): void {
    const prevRevealed = this.revealed;
    this.revealed = false;
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return;
    }
    if (!this.captureHidden) {
      win.setOpacity(AGENT_FLOAT_DIM_OPACITY);
    }
    win.setIgnoreMouseEvents(true, { forward: true });
    if (prevRevealed !== this.revealed) {
      this.emitState();
    }
  }

  private applyVisualOpacity(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return;
    }
    if (this.captureHidden) {
      return;
    }
    if (this.revealed) {
      win.setOpacity(1);
      win.setIgnoreMouseEvents(false);
    } else {
      win.setOpacity(AGENT_FLOAT_DIM_OPACITY);
      win.setIgnoreMouseEvents(true, { forward: true });
    }
  }

  private startPolling(): void {
    if (this.pollTimer) {
      return;
    }
    this.pollTimer = setInterval(() => this.pollHover(), POLL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private pollHover(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed() || !win.isVisible()) {
      return;
    }
    if (this.inputActive || this.captureHidden) {
      return;
    }

    let pt: Point;
    try {
      pt = screen.getCursorScreenPoint();
    } catch {
      return;
    }

    const b = win.getBounds();
    // Generous top-edge hover zone below webcam when collapsed to icon
    const padX = this.mode === 'icon' ? 14 : 6;
    const padBottom = this.mode === 'icon' ? 10 : 6;
    let inside =
      pt.x >= b.x - padX &&
      pt.x <= b.x + b.width + padX &&
      pt.y >= Math.max(0, b.y - 6) &&
      pt.y <= b.y + b.height + padBottom;

    // A cursor resting where the agent just clicked is NOT a user hover.
    if (this.agentCursorPoint) {
      const moved =
        Math.abs(pt.x - this.agentCursorPoint.x) > AGENT_CURSOR_TOLERANCE_PX ||
        Math.abs(pt.y - this.agentCursorPoint.y) > AGENT_CURSOR_TOLERANCE_PX;
      if (moved) {
        this.agentCursorPoint = null;
      } else {
        inside = false;
      }
    }

    const now = Date.now();

    if (inside) {
      this.mouseOutsideSince = null;
      if (this.hoverInsideSince === null) {
        this.hoverInsideSince = now;
      }
      if (now - this.hoverInsideSince >= ICON_HOVER_EXPAND_MS) {
        let changed = false;
        if (!this.revealed) {
          this.revealed = true;
          changed = true;
        }
        if (this.mode === 'icon') {
          this.mode = 'bar';
          this.applyBounds('bar');
          changed = true;
        }
        if (changed) {
          this.applyVisualOpacity();
          this.emitState();
        }
      }
      return;
    }

    // Mouse is outside the Dynamic Island window
    this.hoverInsideSince = null;
    if (this.mouseOutsideSince === null) {
      this.mouseOutsideSince = now;
    }

    if (this.waitingForHuman) {
      return;
    }

    if (this.running) {
      if (now - this.mouseOutsideSince >= RUNNING_LEAVE_COLLAPSE_MS) {
        let changed = false;
        if (!this.pinned && this.mode !== 'icon') {
          this.mode = 'icon';
          this.applyBounds('icon');
          changed = true;
        }
        if (this.revealed) {
          this.applyDimmed();
          changed = false; // applyDimmed already emits
        }
        if (changed) {
          this.emitState();
        }
      }
      return;
    }

    // Idle auto-hide: collapse horizontally expanded bar/drawer back to the sleek webcam icon
    if (
      this.autoHide &&
      !this.pinned &&
      this.mode !== 'icon' &&
      now >= this.manualExpandUntil &&
      !win.isFocused() &&
      now - this.mouseOutsideSince >= IDLE_LEAVE_COLLAPSE_MS
    ) {
      this.mode = 'icon';
      this.applyBounds('icon');
      this.emitState();
    }
  }
}
