import { BrowserWindow, screen } from 'electron';

/** Opacity used while the cursor agent is running in the background. */
export const AGENT_FLOAT_DIM_OPACITY = 0.15;

const HOVER_POLL_MS = 120;
const HOVER_REVEAL_DELAY_MS = 220;
const AGENT_CURSOR_TOLERANCE_PX = 6;

interface Point {
  x: number;
  y: number;
}

/**
 * Controls the floating always-on-top behaviour of the standalone Agen Kursor AI window:
 * - While the agent is actively running, the window dims to 15% opacity and becomes
 *   click-through (`setIgnoreMouseEvents`) so synthetic clicks reach Windows apps underneath.
 * - Moving the real user mouse over the floating window reveals it to 100% opacity &
 *   restores interaction (e.g. to read logs or click Stop); moving away dims it back to 15%.
 * - Cursor positions left behind by the agent itself never trigger a false reveal.
 * - Right before full-screen capture, opacity drops briefly to 0 so screenshots stay clean.
 */
export class FloatingAgentController {
  private readonly getWindow: () => BrowserWindow | null;

  private running = false;
  private revealed = true;
  private inputActive = false;
  private captureHidden = false;
  private hoverSince: number | null = null;
  private agentCursorPoint: Point | null = null;
  private pollTimer: NodeJS.Timeout | null = null;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
  }

  /** Called whenever the agent run status changes. */
  setRunning(running: boolean): void {
    if (this.running === running) {
      return;
    }
    this.running = running;
    this.hoverSince = null;
    this.agentCursorPoint = null;
    if (running) {
      this.startPolling();
      this.applyDimmed();
    } else {
      this.stopPolling();
      this.inputActive = false;
      this.applyFull();
    }
  }

  /** Ensure the agent's next synthetic click/keystroke never hits the floating window. */
  beforeAgentInput(): void {
    this.inputActive = true;
    this.hoverSince = null;
    if (this.running) {
      this.applyDimmed();
    }
  }

  afterAgentInput(): void {
    this.inputActive = false;
    this.hoverSince = null;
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
    await new Promise((resolve) => setTimeout(resolve, 65));
  }

  afterScreenCapture(): void {
    if (!this.captureHidden) {
      return;
    }
    this.captureHidden = false;
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.setOpacity(this.revealed ? 1 : AGENT_FLOAT_DIM_OPACITY);
    }
  }

  dispose(): void {
    this.stopPolling();
    this.running = false;
    this.inputActive = false;
    this.captureHidden = false;
    this.hoverSince = null;
    this.agentCursorPoint = null;
  }

  private applyDimmed(): void {
    this.revealed = false;
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return;
    }
    if (!this.captureHidden) {
      win.setOpacity(AGENT_FLOAT_DIM_OPACITY);
    }
    win.setIgnoreMouseEvents(true, { forward: true });
  }

  private applyFull(): void {
    this.revealed = true;
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return;
    }
    if (!this.captureHidden) {
      win.setOpacity(1);
    }
    win.setIgnoreMouseEvents(false);
  }

  private startPolling(): void {
    if (this.pollTimer) {
      return;
    }
    this.pollTimer = setInterval(() => this.pollHover(), HOVER_POLL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private pollHover(): void {
    const win = this.getWindow();
    if (!this.running || !win || win.isDestroyed() || !win.isVisible()) {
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
    let inside = pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height;

    // A cursor resting where the agent just clicked is not a user hover.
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
      if (this.hoverSince === null) {
        this.hoverSince = now;
      }
      if (!this.revealed && now - this.hoverSince >= HOVER_REVEAL_DELAY_MS) {
        this.applyFull();
      }
    } else {
      this.hoverSince = null;
      if (this.revealed) {
        this.applyDimmed();
      }
    }
  }
}
