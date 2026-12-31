import { BrowserWindow, desktopCapturer } from 'electron';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { DesktopController, extractHwndFromSourceId } from './desktopController';
import type {
  DesktopAppInputEvent,
  DesktopAppLaunchConfig,
  DesktopAppSessionInfo,
  DesktopAppViewMode,
  DesktopWindowAction,
  DesktopWindowInfo,
  WindowBounds,
} from './types';

interface DesktopSessionState {
  sessionId: string;
  name: string;
  executablePath?: string;
  args?: string;
  workingDir?: string;
  windowTitleHint?: string;
  hwnd?: string;
  pid?: number;
  sourceId?: string;
  windowTitle?: string;
  processName?: string;
  status: DesktopAppSessionInfo['status'];
  mode: DesktopAppViewMode;
  error?: string;
  autoLaunch: boolean;
}

interface DesktopFrameServerHost {
  getMainWindow: () => BrowserWindow | null;
  emitToMain: <T>(channel: string, payload: T) => void;
  controller: DesktopController;
}

function normalizeForMatch(value?: string): string {
  return (value ?? '').trim().toLowerCase().replace(/^"(.*)"$/, '$1');
}

function getExecutableStem(executablePath?: string): string {
  if (!executablePath) {
    return '';
  }
  const clean = executablePath.trim().replace(/^"(.*)"$/, '$1');
  const file = path.win32.basename(clean);
  const ext = path.win32.extname(file);
  return (ext ? file.slice(0, -ext.length) : file).toLowerCase();
}

function scoreWindowMatch(
  win: DesktopWindowInfo,
  criteria: { hwnd?: string; pid?: number; executablePath?: string; windowTitleHint?: string; name?: string }
): number {
  if (criteria.hwnd && win.hwnd === criteria.hwnd) {
    return 1000;
  }
  if (criteria.pid && win.pid > 0 && win.pid === criteria.pid) {
    return 800;
  }
  const targetExe = normalizeForMatch(criteria.executablePath);
  const winExe = normalizeForMatch(win.executablePath);
  if (targetExe && winExe && targetExe === winExe) {
    return 700;
  }

  const exeStem = getExecutableStem(criteria.executablePath);
  const procLower = normalizeForMatch(win.processName);
  const titleLower = normalizeForMatch(win.title);
  const hintLower = normalizeForMatch(criteria.windowTitleHint);
  const nameLower = normalizeForMatch(criteria.name);

  if (exeStem && procLower && (procLower === exeStem || procLower.includes(exeStem) || exeStem.includes(procLower))) {
    return 550;
  }
  if (hintLower && titleLower.includes(hintLower)) {
    return 450;
  }
  if (exeStem && titleLower.includes(exeStem.replace(/64$|32$/, ''))) {
    return 400;
  }
  if (nameLower && nameLower.length >= 2 && (titleLower.includes(nameLower) || procLower.includes(nameLower))) {
    return 320;
  }
  return 0;
}

export class DesktopFrameServer {
  private readonly host: DesktopFrameServerHost;
  private readonly token = crypto.randomBytes(24).toString('hex');
  private readonly sessions = new Map<string, DesktopSessionState>();
  private readonly webContentsToSession = new Map<number, string>();
  private server: http.Server | null = null;
  private port = 0;

  constructor(host: DesktopFrameServerHost) {
    this.host = host;
  }

  async start(): Promise<void> {
    if (this.server) {
      return;
    }
    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });
    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        resolve();
      });
    });
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
    this.port = 0;
  }

  getOrigin(): string | null {
    return this.port > 0 ? `http://127.0.0.1:${this.port}` : null;
  }

  isLocalFrameUrl(rawUrl: string): boolean {
    const origin = this.getOrigin();
    if (!origin) {
      return false;
    }
    return rawUrl.startsWith(`${origin}/`);
  }

  getSessionIdFromUrl(rawUrl: string): string | null {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.origin !== this.getOrigin()) {
        return null;
      }
      return parsed.searchParams.get('session');
    } catch {
      return null;
    }
  }

  bindWebContentsToSession(webContentsId: number, sessionId: string): void {
    this.webContentsToSession.set(webContentsId, sessionId);
  }

  unbindWebContents(webContentsId: number): void {
    this.webContentsToSession.delete(webContentsId);
  }

  async resolveDisplayMediaSourceForUrl(
    rawUrl: string
  ): Promise<Electron.DesktopCapturerSource | null> {
    const sessionId = this.getSessionIdFromUrl(rawUrl);
    if (!sessionId) {
      return null;
    }
    return this.resolveDisplayMediaSourceForSession(sessionId);
  }

  async resolveDisplayMediaSourceForWebContents(
    webContentsId: number
  ): Promise<Electron.DesktopCapturerSource | null> {
    const sessionId = this.webContentsToSession.get(webContentsId);
    if (!sessionId) {
      return null;
    }
    return this.resolveDisplayMediaSourceForSession(sessionId);
  }

  private async resolveDisplayMediaSourceForSession(
    sessionId: string
  ): Promise<Electron.DesktopCapturerSource | null> {
    const sess = this.sessions.get(sessionId);
    if (!sess) {
      return null;
    }
    const sources = await desktopCapturer
      .getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
      .catch(() => []);

    if (sess.sourceId) {
      const exact = sources.find((s) => s.id === sess.sourceId);
      if (exact) {
        return exact;
      }
    }
    if (sess.hwnd) {
      const byHwnd = sources.find((s) => extractHwndFromSourceId(s.id) === sess.hwnd);
      if (byHwnd) {
        sess.sourceId = byHwnd.id;
        return byHwnd;
      }
    }
    if (sess.windowTitle) {
      const lower = sess.windowTitle.toLowerCase();
      const byTitle = sources.find((s) => s.name.toLowerCase().includes(lower));
      if (byTitle) {
        sess.sourceId = byTitle.id;
        return byTitle;
      }
    }
    return null;
  }

  private toPublicInfo(state: DesktopSessionState): DesktopAppSessionInfo {
    const frameUrl = `${this.getOrigin()}/frame?session=${encodeURIComponent(
      state.sessionId
    )}&token=${encodeURIComponent(this.token)}`;
    return {
      sessionId: state.sessionId,
      frameUrl,
      name: state.name,
      executablePath: state.executablePath,
      args: state.args,
      windowTitleHint: state.windowTitleHint,
      hwnd: state.hwnd,
      pid: state.pid,
      sourceId: state.sourceId,
      windowTitle: state.windowTitle,
      processName: state.processName,
      status: state.status,
      mode: state.mode,
      error: state.error,
    };
  }

  private emitSessionUpdate(state: DesktopSessionState): void {
    this.host.emitToMain<DesktopAppSessionInfo>(
      'fm:desktop-session-updated',
      this.toPublicInfo(state)
    );
  }

  async createOrUpdateSession(config: DesktopAppLaunchConfig): Promise<DesktopAppSessionInfo> {
    await this.start();
    const sessionId =
      config.sessionId?.trim() ||
      `desk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    const existing = this.sessions.get(sessionId);
    const derivedName =
      config.name?.trim() ||
      config.windowTitleHint?.trim() ||
      (config.executablePath ? getExecutableStem(config.executablePath) : 'Aplikasi Desktop');

    const state: DesktopSessionState = existing
      ? {
          ...existing,
          name: config.name?.trim() || existing.name,
          executablePath: config.executablePath ?? existing.executablePath,
          args: config.args ?? existing.args,
          workingDir: config.workingDir ?? existing.workingDir,
          windowTitleHint: config.windowTitleHint ?? existing.windowTitleHint,
          hwnd: config.hwnd ?? existing.hwnd,
          sourceId: config.sourceId ?? existing.sourceId,
          mode: config.mode ?? existing.mode,
          autoLaunch: config.autoLaunch ?? existing.autoLaunch,
        }
      : {
          sessionId,
          name: derivedName,
          executablePath: config.executablePath?.trim() || undefined,
          args: config.args?.trim() || undefined,
          workingDir: config.workingDir?.trim() || undefined,
          windowTitleHint: config.windowTitleHint?.trim() || undefined,
          hwnd: config.hwnd?.trim() || undefined,
          sourceId: config.sourceId?.trim() || undefined,
          status: 'idle',
          mode: config.mode ?? 'interactive',
          autoLaunch: config.autoLaunch !== false,
        };

    this.sessions.set(sessionId, state);

    // Attempt to match an already open window first.
    const matched = await this.findAndAttachMatchingWindow(state);
    if (!matched && state.executablePath && state.autoLaunch) {
      void this.launchAndAttach(sessionId);
    }

    return this.toPublicInfo(state);
  }

  getSessionInfo(sessionId: string): DesktopAppSessionInfo | null {
    const state = this.sessions.get(sessionId);
    return state ? this.toPublicInfo(state) : null;
  }

  private async findAndAttachMatchingWindow(state: DesktopSessionState): Promise<boolean> {
    const windows = await this.host.controller.listWindows({ includeThumbnails: false });
    let best: DesktopWindowInfo | null = null;
    let bestScore = 0;

    for (const win of windows) {
      const score = scoreWindowMatch(win, {
        hwnd: state.hwnd,
        pid: state.pid,
        executablePath: state.executablePath,
        windowTitleHint: state.windowTitleHint,
        name: state.name,
      });
      if (score > bestScore) {
        bestScore = score;
        best = win;
      }
    }

    if (best && bestScore >= 300) {
      if (best.isMinimized && best.hwnd) {
        void this.host.controller.controlWindow(best.hwnd, 'restore-silent', best.title).catch(() => undefined);
      }
      state.hwnd = best.hwnd;
      state.pid = best.pid || state.pid;
      state.sourceId = best.sourceId ?? best.id;
      state.windowTitle = best.title;
      state.processName = best.processName;
      if (!state.executablePath && best.executablePath) {
        state.executablePath = best.executablePath;
      }
      state.status = 'attached';
      state.error = undefined;
      this.emitSessionUpdate(state);
      return true;
    }
    return false;
  }

  async launchAndAttach(
    sessionId: string,
    override?: Partial<DesktopAppLaunchConfig>
  ): Promise<DesktopAppSessionInfo> {
    const state = this.sessions.get(sessionId);
    if (!state) {
      throw new Error('Sesi aplikasi desktop tidak ditemukan.');
    }
    if (override?.executablePath) state.executablePath = override.executablePath.trim();
    if (override?.args !== undefined) state.args = override.args.trim();
    if (override?.windowTitleHint !== undefined) state.windowTitleHint = override.windowTitleHint.trim();

    if (!state.executablePath) {
      const matched = await this.findAndAttachMatchingWindow(state);
      if (!matched) {
        state.status = 'not-found';
        state.error = 'Path aplikasi belum diisi. Pilih berkas aplikasi atau kaitkan jendela yang sedang terbuka.';
        this.emitSessionUpdate(state);
      }
      return this.toPublicInfo(state);
    }

    state.status = 'launching';
    state.error = undefined;
    this.emitSessionUpdate(state);

    const launched = await this.host.controller.launchExecutable({
      executablePath: state.executablePath,
      args: state.args,
      workingDir: state.workingDir,
    });

    if (!launched.ok) {
      state.status = 'error';
      state.error = launched.error ?? 'Gagal menjalankan aplikasi.';
      this.emitSessionUpdate(state);
      return this.toPublicInfo(state);
    }

    if (launched.pid) {
      state.pid = launched.pid;
    }

    // Poll briefly for the window to appear (handles splash screens & single-instance apps).
    for (let attempt = 0; attempt < 24; attempt += 1) {
      await new Promise((r) => setTimeout(r, 500));
      if (!this.sessions.has(sessionId)) {
        break;
      }
      const found = await this.findAndAttachMatchingWindow(state);
      if (found) {
        return this.toPublicInfo(state);
      }
    }

    if (state.status === 'launching') {
      state.status = 'not-found';
      state.error =
        'Aplikasi sudah dijalankan, tetapi jendelanya belum terdeteksi otomatis. Klik "Pilih Jendela" untuk menautkannya secara manual.';
      this.emitSessionUpdate(state);
    }
    return this.toPublicInfo(state);
  }

  async attachWindow(
    sessionId: string,
    target: { hwnd?: string; sourceId?: string; windowTitle?: string }
  ): Promise<DesktopAppSessionInfo> {
    const state = this.sessions.get(sessionId);
    if (!state) {
      throw new Error('Sesi aplikasi desktop tidak ditemukan.');
    }
    const windows = await this.host.controller.listWindows({ includeThumbnails: false });
    const match = windows.find(
      (w) =>
        (target.hwnd && w.hwnd === target.hwnd) ||
        (target.sourceId && (w.sourceId === target.sourceId || w.id === target.sourceId)) ||
        (target.windowTitle && w.title.toLowerCase() === target.windowTitle.toLowerCase())
    );
    if (!match) {
      state.status = 'not-found';
      state.error = 'Jendela yang dipilih sudah tidak tersedia.';
      this.emitSessionUpdate(state);
      return this.toPublicInfo(state);
    }

    if (state.hwnd && state.hwnd !== match.hwnd && state.mode === 'native-dock') {
      await this.host.controller.undockWindow(state.hwnd);
    }
    if (match.isMinimized && match.hwnd) {
      void this.host.controller.controlWindow(match.hwnd, 'restore-silent', match.title).catch(() => undefined);
    }

    state.hwnd = match.hwnd;
    state.pid = match.pid || state.pid;
    state.sourceId = match.sourceId ?? match.id;
    state.windowTitle = match.title;
    state.processName = match.processName;
    if (!state.executablePath && match.executablePath) {
      state.executablePath = match.executablePath;
    }
    state.status = 'attached';
    state.error = undefined;
    this.emitSessionUpdate(state);
    return this.toPublicInfo(state);
  }

  async controlSessionWindow(
    sessionId: string,
    action: DesktopWindowAction
  ): Promise<{ ok: boolean; error?: string }> {
    const state = this.sessions.get(sessionId);
    if (!state || !state.hwnd) {
      return { ok: false, error: 'Belum ada jendela aplikasi yang tertaut.' };
    }
    const res = await this.host.controller.controlWindow(state.hwnd, action, state.windowTitle);
    if (res.ok && (action === 'close' || action === 'kill')) {
      state.status = 'exited';
      state.hwnd = undefined;
      state.sourceId = undefined;
      this.emitSessionUpdate(state);
    }
    return res;
  }

  async dockSession(
    sessionId: string,
    bounds: WindowBounds | null
  ): Promise<{ ok: boolean; error?: string }> {
    const state = this.sessions.get(sessionId);
    if (!state) {
      return { ok: false, error: 'Sesi tidak ditemukan.' };
    }
    if (!bounds) {
      state.mode = 'interactive';
      if (state.hwnd) {
        await this.host.controller.undockWindow(state.hwnd);
      }
      this.emitSessionUpdate(state);
      return { ok: true };
    }
    if (!state.hwnd) {
      return { ok: false, error: 'Tautkan atau jalankan aplikasi terlebih dahulu.' };
    }
    state.mode = 'native-dock';
    const res = await this.host.controller.dockWindow(state.hwnd, bounds);
    if (!res.ok) {
      state.mode = 'interactive';
    }
    this.emitSessionUpdate(state);
    return res;
  }

  async undockAll(): Promise<void> {
    await this.host.controller.undockAll();
    for (const state of this.sessions.values()) {
      if (state.mode === 'native-dock') {
        state.mode = 'interactive';
        this.emitSessionUpdate(state);
      }
    }
  }

  async disposeSession(sessionId: string): Promise<void> {
    const state = this.sessions.get(sessionId);
    if (state?.hwnd) {
      await this.host.controller.undockWindow(state.hwnd);
    }
    this.sessions.delete(sessionId);
  }

  private async readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const text = Buffer.concat(chunks).toString('utf8').trim();
    if (!text) {
      return {};
    }
    return JSON.parse(text) as Record<string, unknown>;
  }

  private writeJson(res: http.ServerResponse, status: number, payload: unknown): void {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const parsedUrl = new URL(req.url ?? '/', `http://127.0.0.1:${this.port}`);
    const reqToken =
      parsedUrl.searchParams.get('token') ?? String(req.headers['x-framemuse-token'] ?? '');

    if (reqToken !== this.token) {
      this.writeJson(res, 403, { ok: false, error: 'Unauthorized loopback token.' });
      return;
    }

    const pathname = parsedUrl.pathname;

    try {
      if (req.method === 'GET' && pathname === '/frame') {
        const sessionId = parsedUrl.searchParams.get('session') ?? '';
        const session = this.sessions.get(sessionId);
        if (!session) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<html><body style="font-family:sans-serif;padding:24px;">Sesi aplikasi desktop tidak ditemukan.</body></html>');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(renderDesktopFrameHtml(this.toPublicInfo(session), this.token));
        return;
      }

      if (req.method === 'GET' && pathname === '/api/session') {
        const sessionId = parsedUrl.searchParams.get('session') ?? '';
        const state = this.sessions.get(sessionId);
        if (!state) {
          this.writeJson(res, 404, { ok: false, error: 'Sesi tidak ditemukan.' });
          return;
        }
        // Re-verify attached window or auto-discover if still idle/not-found.
        if (state.status !== 'launching') {
          const windows = await this.host.controller.listWindows({ includeThumbnails: false });
          if (state.hwnd) {
            const live = windows.find((w) => w.hwnd === state.hwnd);
            if (live) {
              state.windowTitle = live.title;
              state.sourceId = live.sourceId ?? state.sourceId;
              state.status = 'attached';
            } else {
              state.hwnd = undefined;
              state.sourceId = undefined;
              state.status = 'exited';
              await this.findAndAttachMatchingWindow(state);
            }
          } else {
            await this.findAndAttachMatchingWindow(state);
          }
        }
        this.writeJson(res, 200, { ok: true, session: this.toPublicInfo(state) });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/windows') {
        const includeThumbnails = parsedUrl.searchParams.get('thumbs') === '1';
        const windows = await this.host.controller.listWindows({ includeThumbnails });
        this.writeJson(res, 200, { ok: true, windows });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/snapshot') {
        const sessionId = parsedUrl.searchParams.get('session') ?? '';
        const state = this.sessions.get(sessionId);
        if (!state || !state.hwnd) {
          this.writeJson(res, 404, { ok: false, error: 'Belum ada jendela tertaut.' });
          return;
        }
        const b64 = await this.host.controller.captureWindowPngBase64(state.hwnd, 1360);
        if (!b64) {
          this.writeJson(res, 204, { ok: false });
          return;
        }
        const buf = Buffer.from(b64, 'base64');
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'no-store',
        });
        res.end(buf);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/launch') {
        const body = await this.readJsonBody(req);
        const sessionId = String(body.sessionId ?? '');
        const info = await this.launchAndAttach(sessionId, {
          executablePath: typeof body.executablePath === 'string' ? body.executablePath : undefined,
          args: typeof body.args === 'string' ? body.args : undefined,
        });
        this.writeJson(res, 200, { ok: true, session: info });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/attach') {
        const body = await this.readJsonBody(req);
        const sessionId = String(body.sessionId ?? '');
        const info = await this.attachWindow(sessionId, {
          hwnd: typeof body.hwnd === 'string' ? body.hwnd : undefined,
          sourceId: typeof body.sourceId === 'string' ? body.sourceId : undefined,
          windowTitle: typeof body.windowTitle === 'string' ? body.windowTitle : undefined,
        });
        this.writeJson(res, 200, { ok: true, session: info });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/window-action') {
        const body = await this.readJsonBody(req);
        const sessionId = String(body.sessionId ?? '');
        const action = String(body.action ?? '') as DesktopWindowAction;
        const result = await this.controlSessionWindow(sessionId, action);
        this.writeJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/input') {
        const body = await this.readJsonBody(req);
        const sessionId = String(body.sessionId ?? '');
        const state = this.sessions.get(sessionId);
        if (!state || !state.hwnd) {
          this.writeJson(res, 400, { ok: false, error: 'Jendela belum tertaut.' });
          return;
        }
        const input = body.input as DesktopAppInputEvent;
        const keepHostVisible = body.keepHostVisible !== false;
        const result = await this.host.controller.dispatchInput(state.hwnd, input, keepHostVisible);
        this.writeJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/dock') {
        const body = await this.readJsonBody(req);
        const sessionId = String(body.sessionId ?? '');
        const mainWindow = this.host.getMainWindow();
        if (body.dock === false) {
          const resDock = await this.dockSession(sessionId, null);
          this.writeJson(res, 200, resDock);
          return;
        }
        const viewportRect = body.viewportRect as WindowBounds | undefined;
        if (!viewportRect || !mainWindow || mainWindow.isDestroyed()) {
          this.writeJson(res, 400, { ok: false, error: 'Koordinat viewport tidak tersedia.' });
          return;
        }
        const screenBounds: WindowBounds = {
          x: Math.round(viewportRect.x),
          y: Math.round(viewportRect.y),
          width: Math.round(viewportRect.width),
          height: Math.round(viewportRect.height),
        };
        const resDock = await this.dockSession(sessionId, screenBounds);
        this.writeJson(res, 200, resDock);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/ui-elements') {
        const sessionId = parsedUrl.searchParams.get('session') ?? '';
        const state = this.sessions.get(sessionId);
        if (!state || !state.hwnd) {
          this.writeJson(res, 200, { ok: true, elements: [] });
          return;
        }
        const maxNodesRaw = Number.parseInt(parsedUrl.searchParams.get('max') ?? '110', 10);
        const maxNodes = Number.isInteger(maxNodesRaw) ? Math.max(10, Math.min(200, maxNodesRaw)) : 110;
        const elements = await this.host.controller.inspectUiElements(state.hwnd, maxNodes);
        this.writeJson(res, 200, { ok: true, elements });
        return;
      }

      this.writeJson(res, 404, { ok: false, error: 'Endpoint tidak ditemukan.' });
    } catch (error) {
      this.writeJson(res, 500, {
        ok: false,
        error: error instanceof Error ? error.message : 'Kesalahan server frame lokal.',
      });
    }
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders the self-contained interactive Desktop App Frame web page served on
 * `http://127.0.0.1:<port>/frame`. Because it runs inside a real `<webview>` on http://,
 * both the user AND Chrome extensions (such as Muse from Meta) can view the live desktop
 * app viewport and dispatch mouse/keyboard controls cleanly.
 */
function renderDesktopFrameHtml(session: DesktopAppSessionInfo, token: string): string {
  const safeName = escapeHtml(session.name || 'Aplikasi Desktop');
  const initialJson = JSON.stringify({ session, token }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeName} — Aplikasi Desktop</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #111317;
      --surface: #1b1f26;
      --elevated: #222730;
      --border: rgba(242, 244, 247, 0.12);
      --border-strong: rgba(242, 244, 247, 0.22);
      --fg: #f2f4f7;
      --fg-muted: #9aa3b2;
      --accent: #3b82f6;
      --accent-soft: rgba(59, 130, 246, 0.16);
      --success: #4ade80;
      --warning: #fbbf24;
      --danger: #f87171;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--bg);
      color: var(--fg);
      font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
      font-size: 12px;
    }
    .shell {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 12px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .group {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: var(--fg-muted);
      flex-shrink: 0;
    }
    .dot.attached { background: var(--success); }
    .dot.launching { background: var(--warning); }
    .dot.error { background: var(--danger); }
    .app-title {
      font-weight: 600;
      font-size: 13px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 240px;
    }
    .status-pill {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--elevated);
      border: 1px solid var(--border);
      color: var(--fg-muted);
      white-space: nowrap;
    }
    button, select, input {
      font: inherit;
      color: inherit;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 9px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--elevated);
      color: var(--fg);
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .btn:hover { background: #2a303c; border-color: var(--border-strong); }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn.primary {
      background: var(--accent);
      border-color: transparent;
      color: #fff;
      font-weight: 500;
    }
    .btn.primary:hover { background: #2563eb; }
    .btn.active {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: #93c5fd;
    }
    .btn.danger:hover {
      background: rgba(248, 113, 113, 0.16);
      border-color: rgba(248, 113, 113, 0.45);
      color: var(--danger);
    }
    .select {
      padding: 5px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--elevated);
      max-width: 210px;
    }
    .subbar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      background: #16191f;
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .subbar.hidden { display: none; }
    .text-input {
      flex: 1;
      min-width: 160px;
      padding: 5px 9px;
      border-radius: 6px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--fg);
    }
    .stage {
      position: relative;
      flex: 1;
      min-height: 0;
      width: 100%;
      background: #0b0d10;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      outline: none;
      user-select: none;
    }
    .stage.interactive-on { cursor: crosshair; }
    .media {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: none;
      background: #0b0d10;
    }
    .media.visible { display: block; }
    .empty-card {
      max-width: 480px;
      margin: 24px;
      padding: 22px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .empty-card h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .empty-card p {
      margin: 0;
      color: var(--fg-muted);
      line-height: 1.5;
    }
    .path-box {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      padding: 8px 10px;
      border-radius: 6px;
      background: var(--bg);
      border: 1px solid var(--border);
      word-break: break-all;
      color: #cbd5e1;
    }
    .win-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 220px;
      overflow-y: auto;
    }
    .win-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      cursor: pointer;
      text-align: left;
    }
    .win-item:hover { border-color: var(--accent); background: #182030; }
    .win-item-title {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .win-item-proc {
      font-family: ui-monospace, monospace;
      font-size: 10px;
      color: var(--fg-muted);
    }
    .ripple {
      position: absolute;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      border: 2px solid #60a5fa;
      background: rgba(96, 165, 250, 0.25);
      pointer-events: none;
      transform: translate(-50%, -50%) scale(0.4);
      animation: fmRipple 380ms ease-out forwards;
    }
    @keyframes fmRipple {
      to { transform: translate(-50%, -50%) scale(1.8); opacity: 0; }
    }
    .drag-line {
      position: absolute;
      height: 2px;
      background: #60a5fa;
      transform-origin: 0 50%;
      pointer-events: none;
      opacity: 0.9;
    }
    .dock-notice {
      position: absolute;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 10px;
      background: rgba(17, 19, 23, 0.92);
      text-align: center;
      padding: 20px;
    }
    .dock-notice.visible { display: flex; }
    .workspace {
      display: flex;
      flex: 1;
      min-height: 0;
      width: 100%;
      overflow: hidden;
    }
    .cdp-ime-sink {
      position: fixed;
      top: 0;
      left: 0;
      width: 2px;
      height: 2px;
      opacity: 0;
      pointer-events: none;
      border: 0;
      padding: 0;
      margin: 0;
      resize: none;
    }
    .ui-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .ui-overlay.hidden { display: none; }
    .ui-hotspot {
      position: absolute;
      pointer-events: auto;
      background: rgba(59, 130, 246, 0.08);
      border: 1px solid rgba(96, 165, 250, 0.55);
      border-radius: 3px;
      padding: 0;
      margin: 0;
      cursor: pointer;
      color: transparent;
      font-size: 1px;
      overflow: hidden;
      transition: background-color 120ms ease, border-color 120ms ease;
    }
    .ui-hotspot:hover,
    .ui-hotspot:focus-visible {
      background: rgba(59, 130, 246, 0.24);
      border-color: #93c5fd;
      outline: none;
    }
    .ui-inspector {
      width: 304px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: var(--surface);
      border-left: 1px solid var(--border);
      overflow: hidden;
    }
    .ui-inspector.hidden { display: none; }
    .ui-head {
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .ui-head-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .ui-title {
      font-weight: 600;
      font-size: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .ui-controls {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .ui-search {
      width: 100%;
      padding: 5px 8px;
      border-radius: 6px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      font-size: 11px;
    }
    .ui-list {
      flex: 1;
      overflow-y: auto;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .ui-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 7px 9px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      cursor: pointer;
      text-align: left;
      transition: border-color 120ms ease, background-color 120ms ease;
    }
    .ui-item:hover { border-color: var(--accent); background: #182030; }
    .ui-item:disabled { opacity: 0.45; cursor: not-allowed; }
    .ui-item-main {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .ui-item-name {
      font-weight: 500;
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ui-item-sub {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: var(--fg-muted);
    }
    .ui-badge {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 5px;
      background: var(--elevated);
      border: 1px solid var(--border);
      color: #cbd5e1;
      flex-shrink: 0;
    }
    .ui-empty {
      padding: 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg-muted);
      line-height: 1.5;
      font-size: 11px;
    }
    .ui-foot {
      padding: 8px 12px;
      border-top: 1px solid var(--border);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: var(--fg-muted);
      min-height: 30px;
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="toolbar" aria-label="Kontrol Aplikasi Desktop">
      <div class="group title-wrap">
        <span id="status-dot" class="dot"></span>
        <span id="app-title" class="app-title">${safeName}</span>
        <span id="status-pill" class="status-pill">Menghubungkan...</span>
      </div>

      <div class="group">
        <button id="btn-launch" type="button" class="btn primary" title="Jalankan atau mulai ulang aplikasi">Jalankan</button>
        <select id="window-picker" class="select" aria-label="Pilih jendela desktop aktif">
          <option value="">Pilih jendela aktif...</option>
        </select>
        <button id="btn-refresh-wins" type="button" class="btn" title="Segarkan daftar jendela desktop">Segarkan</button>
        <button id="btn-control" type="button" class="btn active" title="Aktifkan kontrol klik, geser (drag), dan keyboard langsung dari tab">Kontrol: Aktif</button>
        <select id="click-mode" class="select" aria-label="Mode klik kontrol" style="max-width:138px;">
          <option value="return">Klik: Fokus & Kembali</option>
          <option value="background">Klik: Latar Belakang</option>
          <option value="focus">Klik: Fokus ke App</option>
        </select>
        <button id="btn-keyboard-bar" type="button" class="btn" title="Tampilkan bilah kirim teks & pintasan">Teks & Tombol</button>
        <button id="btn-ui-inspector" type="button" class="btn" title="Pindai elemen UI aplikasi (Windows UI Automation) agar Muse dan pengguna dapat mengklik tombol secara presisi">Elemen UI</button>
        <button id="btn-dock" type="button" class="btn" title="Sematkan jendela OS langsung di area tab">Dock Native</button>
        <button id="btn-focus" type="button" class="btn" title="Tampilkan jendela aplikasi ke depan">Fokus</button>
        <button id="btn-max" type="button" class="btn" title="Maksimalkan jendela aplikasi">Max</button>
        <button id="btn-min" type="button" class="btn" title="Kecilkan jendela aplikasi">Min</button>
        <button id="btn-close" type="button" class="btn danger" title="Tutup aplikasi desktop">Tutup App</button>
      </div>
    </header>

    <div id="keyboard-bar" class="subbar hidden">
      <input id="remote-text-input" class="text-input" type="text" placeholder="Ketik teks lalu tekan Enter untuk dikirim ke aplikasi desktop..." />
      <button id="btn-send-text" type="button" class="btn primary">Kirim Teks</button>
      <button type="button" class="btn" data-hotkey="Enter">Enter</button>
      <button type="button" class="btn" data-hotkey="Escape">Esc</button>
      <button type="button" class="btn" data-hotkey="Tab">Tab</button>
      <button type="button" class="btn" data-hotkey="Space">Spasi</button>
      <button type="button" class="btn" data-hotkey="Backspace">Bksp</button>
      <button type="button" class="btn" data-hotkey="Ctrl+C">Ctrl+C</button>
      <button type="button" class="btn" data-hotkey="Ctrl+V">Ctrl+V</button>
      <button type="button" class="btn" data-hotkey="Ctrl+S">Ctrl+S</button>
      <button type="button" class="btn" data-hotkey="Ctrl+Z">Ctrl+Z</button>
    </div>

    <div class="workspace">
      <div id="stage" class="stage interactive-on" tabindex="0" aria-label="Kanvas interaktif aplikasi desktop (klik, klik kanan, drag, scroll, dan ketik)">
        <textarea id="cdp-ime-sink" class="cdp-ime-sink" aria-hidden="true" tabindex="-1" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></textarea>
        <video id="live-video" class="media" autoplay playsinline muted></video>
        <img id="live-snapshot" class="media" alt="Tampilan langsung aplikasi desktop" draggable="false" />
        <div id="ui-overlay" class="ui-overlay hidden" aria-label="Overlay tombol elemen UI aplikasi"></div>

        <div id="dock-notice" class="dock-notice">
          <strong>Mode Dock Native Aktif</strong>
          <p style="color:var(--fg-muted);max-width:400px;margin:0;">Jendela aplikasi desktop diselaraskan di atas area tab ini. Klik tombol di bawah untuk kembali ke Mode Frame Interaktif.</p>
          <button id="btn-undock-inline" type="button" class="btn primary">Kembali ke Frame Interaktif</button>
        </div>

        <div id="empty-card" class="empty-card">
          <h2 id="empty-heading">${safeName}</h2>
          <p id="empty-desc">Menghubungkan ke aplikasi desktop lokal...</p>
          <div id="path-box" class="path-box" style="display:none;"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="btn-empty-launch" type="button" class="btn primary">Jalankan Aplikasi</button>
            <button id="btn-empty-refresh" type="button" class="btn">Pindai Jendela Terbuka</button>
          </div>
          <div id="empty-win-list" class="win-list"></div>
        </div>
      </div>

      <aside id="ui-inspector" class="ui-inspector hidden" aria-label="Inspektor Elemen UI Aplikasi Desktop">
        <div class="ui-head">
          <div class="ui-head-row">
            <span class="ui-title">Elemen UI Aplikasi</span>
            <span id="ui-count-pill" class="status-pill">0 elemen</span>
          </div>
          <div class="ui-controls">
            <button id="btn-ui-scan" type="button" class="btn primary" style="flex:1;justify-content:center;">Pindai Elemen</button>
            <button id="btn-ui-overlay" type="button" class="btn active" title="Tampilkan hotspot transparan di atas layar aplikasi">Overlay: Aktif</button>
          </div>
          <input id="ui-search" class="ui-search" type="search" placeholder="Cari tombol, tab, menu, atau kolom..." aria-label="Cari elemen UI aplikasi" />
        </div>

        <div id="ui-list" class="ui-list">
          <div class="ui-empty">Klik <strong>Pindai Elemen</strong> untuk membaca tombol, menu, tab, slider, dan kotak input asli dari aplikasi desktop yang sedang terbuka melalui Windows UI Automation.</div>
        </div>

        <div id="ui-foot" class="ui-foot" role="status" aria-live="polite">Siap memindai elemen UI aplikasi.</div>
      </aside>
    </div>
  </div>

  <script>
    (() => {
      const BOOT = ${initialJson};
      const TOKEN = BOOT.token;
      let session = BOOT.session;
      let interactiveEnabled = true;
      let streamActive = false;
      let snapshotTimer = null;
      let mediaStream = null;
      let isDocked = false;
      let dockSyncTimer = null;
      let uiInspectorOpen = false;
      let uiOverlayEnabled = true;
      let uiElements = [];
      let uiScanInFlight = false;
      let dragStart = null;
      let dragLineEl = null;
      let suppressClickUntil = 0;

      const statusDot = document.getElementById('status-dot');
      const appTitle = document.getElementById('app-title');
      const statusPill = document.getElementById('status-pill');
      const btnLaunch = document.getElementById('btn-launch');
      const windowPicker = document.getElementById('window-picker');
      const btnRefreshWins = document.getElementById('btn-refresh-wins');
      const btnControl = document.getElementById('btn-control');
      const clickModeSelect = document.getElementById('click-mode');
      const btnKeyboardBar = document.getElementById('btn-keyboard-bar');
      const btnUiInspector = document.getElementById('btn-ui-inspector');
      const keyboardBar = document.getElementById('keyboard-bar');
      const remoteTextInput = document.getElementById('remote-text-input');
      const btnSendText = document.getElementById('btn-send-text');
      const btnDock = document.getElementById('btn-dock');
      const btnUndockInline = document.getElementById('btn-undock-inline');
      const dockNotice = document.getElementById('dock-notice');
      const btnFocus = document.getElementById('btn-focus');
      const btnMax = document.getElementById('btn-max');
      const btnMin = document.getElementById('btn-min');
      const btnClose = document.getElementById('btn-close');
      const stage = document.getElementById('stage');
      const cdpImeSink = document.getElementById('cdp-ime-sink');
      const videoEl = document.getElementById('live-video');
      const snapshotEl = document.getElementById('live-snapshot');
      const uiOverlay = document.getElementById('ui-overlay');
      const emptyCard = document.getElementById('empty-card');
      const emptyHeading = document.getElementById('empty-heading');
      const emptyDesc = document.getElementById('empty-desc');
      const pathBox = document.getElementById('path-box');
      const btnEmptyLaunch = document.getElementById('btn-empty-launch');
      const btnEmptyRefresh = document.getElementById('btn-empty-refresh');
      const emptyWinList = document.getElementById('empty-win-list');

      const uiInspector = document.getElementById('ui-inspector');
      const uiCountPill = document.getElementById('ui-count-pill');
      const btnUiScan = document.getElementById('btn-ui-scan');
      const btnUiOverlay = document.getElementById('btn-ui-overlay');
      const uiSearch = document.getElementById('ui-search');
      const uiList = document.getElementById('ui-list');
      const uiFoot = document.getElementById('ui-foot');

      async function apiGet(path) {
        const sep = path.includes('?') ? '&' : '?';
        const res = await fetch(path + sep + 'token=' + encodeURIComponent(TOKEN));
        return res.json();
      }

      async function apiPost(path, body) {
        const res = await fetch(path + '?token=' + encodeURIComponent(TOKEN), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-FrameMuse-Token': TOKEN },
          body: JSON.stringify(body),
        });
        return res.json();
      }

      function focusCaptureTarget() {
        try {
          cdpImeSink.focus({ preventScroll: true });
        } catch {
          stage.focus();
        }
      }

      function updateUi() {
        const label = session.windowTitle || session.name || 'Aplikasi Desktop';
        appTitle.textContent = label;
        document.title = label + ' — frameMuse';

        statusDot.className = 'dot ' + (session.status || '');
        const statusText = {
          attached: session.processName ? 'Aktif · ' + session.processName : 'Tertaut & Aktif',
          launching: 'Menjalankan aplikasi...',
          'not-found': 'Jendela belum tertaut',
          exited: 'Aplikasi ditutup',
          error: 'Gagal menjalankan',
          idle: 'Siap',
        }[session.status] || session.status;
        statusPill.textContent = statusText;

        const hasExe = Boolean(session.executablePath);
        btnLaunch.style.display = hasExe ? 'inline-flex' : 'none';
        btnEmptyLaunch.style.display = hasExe ? 'inline-flex' : 'none';
        btnLaunch.textContent = session.status === 'attached' ? 'Mulai Baru' : 'Jalankan';

        const attached = session.status === 'attached' && Boolean(session.hwnd);
        btnFocus.disabled = !attached;
        btnMax.disabled = !attached;
        btnMin.disabled = !attached;
        btnClose.disabled = !attached;
        btnDock.disabled = !attached;
        btnUiScan.disabled = !attached;

        if (session.executablePath) {
          pathBox.style.display = 'block';
          pathBox.textContent = session.executablePath + (session.args ? ' ' + session.args : '');
        } else {
          pathBox.style.display = 'none';
        }

        if (attached) {
          emptyCard.style.display = 'none';
          ensureStream();
        } else {
          stopStream();
          uiElements = [];
          renderUiInspector();
          emptyCard.style.display = 'flex';
          emptyHeading.textContent = session.name || 'Aplikasi Desktop Lokal';
          emptyDesc.textContent =
            session.error ||
            (session.status === 'launching'
              ? 'Sedang membuka aplikasi dan mendeteksi jendela utamanya...'
              : 'Klik "Jalankan Aplikasi" atau pilih salah satu jendela desktop yang sedang terbuka di bawah ini.');
        }

        isDocked = session.mode === 'native-dock';
        btnDock.classList.toggle('active', isDocked);
        btnDock.textContent = isDocked ? 'Lepas Dock' : 'Dock Native';
        dockNotice.classList.toggle('visible', isDocked && attached);
        renderUiOverlay();
      }

      function stopStream() {
        streamActive = false;
        if (snapshotTimer) {
          clearInterval(snapshotTimer);
          snapshotTimer = null;
        }
        if (mediaStream) {
          mediaStream.getTracks().forEach((t) => t.stop());
          mediaStream = null;
        }
        videoEl.srcObject = null;
        videoEl.classList.remove('visible');
        snapshotEl.classList.remove('visible');
      }

      function startSnapshotFallback() {
        if (snapshotTimer) return;
        videoEl.classList.remove('visible');
        snapshotEl.classList.add('visible');
        let inFlight = false;
        const tick = async () => {
          if (inFlight || session.status !== 'attached' || isDocked) return;
          inFlight = true;
          try {
            const url =
              '/api/snapshot?session=' +
              encodeURIComponent(session.sessionId) +
              '&token=' +
              encodeURIComponent(TOKEN) +
              '&t=' +
              Date.now();
            const res = await fetch(url);
            if (res.ok && res.status === 200) {
              const blob = await res.blob();
              const objUrl = URL.createObjectURL(blob);
              const prev = snapshotEl.dataset.objUrl;
              snapshotEl.src = objUrl;
              snapshotEl.dataset.objUrl = objUrl;
              if (prev) URL.revokeObjectURL(prev);
            }
          } catch {}
          inFlight = false;
        };
        void tick();
        snapshotTimer = setInterval(tick, 180);
      }

      async function ensureStream() {
        if (streamActive || isDocked) return;
        streamActive = true;
        try {
          if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
            const stream = await navigator.mediaDevices.getDisplayMedia({
              video: { frameRate: { ideal: 30, max: 60 } },
              audio: false,
            });
            if (!streamActive) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            mediaStream = stream;
            videoEl.srcObject = stream;
            snapshotEl.classList.remove('visible');
            videoEl.classList.add('visible');
            const [track] = stream.getVideoTracks();
            if (track) {
              track.onended = () => {
                streamActive = false;
                if (session.status === 'attached') {
                  startSnapshotFallback();
                }
              };
            }
            return;
          }
        } catch {
          // Gracefully fall back to Win32 PrintWindow snapshot stream.
        }
        startSnapshotFallback();
      }

      function getMediaContentRect() {
        const activeMedia = videoEl.classList.contains('visible') ? videoEl : snapshotEl;
        const rect = activeMedia.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        const natW = activeMedia === videoEl ? videoEl.videoWidth : snapshotEl.naturalWidth;
        const natH = activeMedia === videoEl ? videoEl.videoHeight : snapshotEl.naturalHeight;
        let contentX = rect.left;
        let contentY = rect.top;
        let contentW = rect.width;
        let contentH = rect.height;

        if (natW > 0 && natH > 0) {
          const elemRatio = rect.width / rect.height;
          const mediaRatio = natW / natH;
          if (mediaRatio > elemRatio) {
            contentW = rect.width;
            contentH = rect.width / mediaRatio;
            contentY = rect.top + (rect.height - contentH) / 2;
          } else {
            contentH = rect.height;
            contentW = rect.height * mediaRatio;
            contentX = rect.left + (rect.width - contentW) / 2;
          }
        }
        return { contentX, contentY, contentW, contentH };
      }

      function computeNormalizedCoords(clientX, clientY, clamp = false) {
        const content = getMediaContentRect();
        if (!content) return null;
        let normX = (clientX - content.contentX) / content.contentW;
        let normY = (clientY - content.contentY) / content.contentH;
        if (clamp) {
          normX = Math.max(0, Math.min(1, normX));
          normY = Math.max(0, Math.min(1, normY));
          return { normX, normY };
        }
        if (normX < 0 || normX > 1 || normY < 0 || normY > 1) return null;
        return { normX, normY };
      }

      function spawnRipple(clientX, clientY) {
        const stageRect = stage.getBoundingClientRect();
        const el = document.createElement('span');
        el.className = 'ripple';
        el.style.left = (clientX - stageRect.left) + 'px';
        el.style.top = (clientY - stageRect.top) + 'px';
        stage.appendChild(el);
        setTimeout(() => el.remove(), 400);
      }

      function spawnNormalizedRipple(normX, normY) {
        const content = getMediaContentRect();
        if (!content) return;
        spawnRipple(content.contentX + normX * content.contentW, content.contentY + normY * content.contentH);
      }

      function updateDragVisual(x1, y1, x2, y2) {
        const stageRect = stage.getBoundingClientRect();
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 8) {
          if (dragLineEl) {
            dragLineEl.remove();
            dragLineEl = null;
          }
          return;
        }
        if (!dragLineEl) {
          dragLineEl = document.createElement('div');
          dragLineEl.className = 'drag-line';
          stage.appendChild(dragLineEl);
        }
        dragLineEl.style.left = (x1 - stageRect.left) + 'px';
        dragLineEl.style.top = (y1 - stageRect.top) + 'px';
        dragLineEl.style.width = len + 'px';
        dragLineEl.style.transform = 'rotate(' + (Math.atan2(dy, dx) * 180 / Math.PI) + 'deg)';
      }

      function clearDragVisual() {
        if (dragLineEl) {
          dragLineEl.remove();
          dragLineEl = null;
        }
      }

      function isRealFormInput(el) {
        if (!el || el === cdpImeSink) return false;
        const tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
      }

      function isStageTarget(target) {
        return target === videoEl || target === snapshotEl || target === stage;
      }

      async function sendInput(input) {
        if (!interactiveEnabled || session.status !== 'attached' || isDocked) return { ok: false };
        const mode = clickModeSelect.value;
        const backgroundMode = mode === 'background';
        const keepHostVisible = mode === 'return';
        return apiPost('/api/input', {
          sessionId: session.sessionId,
          input: { ...input, backgroundMode },
          keepHostVisible,
        }).catch(() => ({ ok: false }));
      }

      // ── Universal Windows UI Automation Inspector & Hotspot Overlay ──────

      function getFilteredUiElements() {
        const q = (uiSearch.value || '').trim().toLowerCase();
        if (!q) return uiElements;
        return uiElements.filter(
          (el) =>
            (el.name || '').toLowerCase().includes(q) ||
            (el.controlType || '').toLowerCase().includes(q) ||
            (el.automationId || '').toLowerCase().includes(q)
        );
      }

      async function clickUiElement(el) {
        const cx = Math.max(0.002, Math.min(0.998, el.normX + el.normW / 2));
        const cy = Math.max(0.002, Math.min(0.998, el.normY + el.normH / 2));
        focusCaptureTarget();
        spawnNormalizedRipple(cx, cy);
        uiFoot.textContent = 'Klik: [' + el.controlType + '] ' + el.name;
        return sendInput({ kind: 'mouse', action: 'click', button: 'left', normX: cx, normY: cy });
      }

      function renderUiOverlay() {
        const showOverlay =
          uiInspectorOpen &&
          uiOverlayEnabled &&
          interactiveEnabled &&
          !isDocked &&
          session.status === 'attached' &&
          uiElements.length > 0;

        uiOverlay.classList.toggle('hidden', !showOverlay);
        if (!showOverlay) {
          uiOverlay.innerHTML = '';
          return;
        }

        const content = getMediaContentRect();
        const stageRect = stage.getBoundingClientRect();
        if (!content || stageRect.width <= 0) {
          uiOverlay.innerHTML = '';
          return;
        }

        const offsetX = content.contentX - stageRect.left;
        const offsetY = content.contentY - stageRect.top;
        const items = getFilteredUiElements();

        uiOverlay.innerHTML = '';
        for (const el of items) {
          if (!el.isEnabled) continue;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ui-hotspot';
          btn.style.left = (offsetX + el.normX * content.contentW) + 'px';
          btn.style.top = (offsetY + el.normY * content.contentH) + 'px';
          btn.style.width = Math.max(10, el.normW * content.contentW) + 'px';
          btn.style.height = Math.max(10, el.normH * content.contentH) + 'px';
          btn.title = el.controlType + ': ' + el.name;
          btn.setAttribute('aria-label', el.controlType + ': ' + el.name);
          btn.textContent = el.name;
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            void clickUiElement(el);
          });
          uiOverlay.appendChild(btn);
        }
      }

      function renderUiInspector() {
        const items = getFilteredUiElements();
        uiCountPill.textContent = items.length + ' elemen';
        uiList.innerHTML = '';

        if (items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'ui-empty';
          empty.textContent = uiElements.length > 0
            ? 'Tidak ada elemen UI yang cocok dengan filter pencarian.'
            : 'Belum ada elemen UI terdeteksi. Klik "Pindai Elemen" saat aplikasi aktif, atau langsung klik/drag pada layar aplikasi di sebelah kiri.';
          uiList.appendChild(empty);
          renderUiOverlay();
          return;
        }

        for (const el of items) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ui-item';
          btn.disabled = !el.isEnabled;
          btn.setAttribute('aria-label', 'Klik ' + el.controlType + ': ' + el.name);

          const main = document.createElement('div');
          main.className = 'ui-item-main';

          const name = document.createElement('span');
          name.className = 'ui-item-name';
          name.textContent = el.name;
          name.title = el.name;

          const sub = document.createElement('span');
          sub.className = 'ui-item-sub';
          const px = Math.round((el.normX + el.normW / 2) * 100);
          const py = Math.round((el.normY + el.normH / 2) * 100);
          sub.textContent = 'x:' + px + '% · y:' + py + '%';

          const badge = document.createElement('span');
          badge.className = 'ui-badge';
          badge.textContent = el.controlType;

          main.appendChild(name);
          main.appendChild(sub);
          btn.appendChild(main);
          btn.appendChild(badge);
          btn.addEventListener('click', () => void clickUiElement(el));
          uiList.appendChild(btn);
        }

        renderUiOverlay();
      }

      async function scanUiElements() {
        if (uiScanInFlight || session.status !== 'attached' || !session.hwnd) return uiElements;
        uiScanInFlight = true;
        uiFoot.textContent = 'Memindai elemen UI aplikasi...';
        try {
          const res = await apiGet('/api/ui-elements?session=' + encodeURIComponent(session.sessionId));
          if (res && res.ok && Array.isArray(res.elements)) {
            uiElements = res.elements;
            renderUiInspector();
            uiFoot.textContent = uiElements.length > 0
              ? 'Terdeteksi ' + uiElements.length + ' elemen UI interaktif.'
              : 'Aplikasi ini menggambar UI kustom (tanpa pohon UIA); gunakan kontrol klik/drag visual.';
          }
        } catch {
          uiFoot.textContent = 'Gagal memindai elemen UI.';
        } finally {
          uiScanInFlight = false;
        }
        return uiElements;
      }

      function setUiInspectorOpen(open) {
        uiInspectorOpen = Boolean(open);
        uiInspector.classList.toggle('hidden', !uiInspectorOpen);
        btnUiInspector.classList.toggle('active', uiInspectorOpen);
        if (uiInspectorOpen && session.status === 'attached') {
          void scanUiElements();
        } else {
          renderUiOverlay();
        }
      }

      async function refreshWindows() {
        const res = await apiGet('/api/windows').catch(() => ({ ok: false, windows: [] }));
        const list = res.windows || [];
        windowPicker.innerHTML = '<option value="">Pilih jendela aktif (' + list.length + ')...</option>';
        emptyWinList.innerHTML = '';

        for (const w of list) {
          const opt = document.createElement('option');
          opt.value = w.hwnd;
          opt.textContent = (w.processName ? '[' + w.processName + '] ' : '') + w.title;
          if (session.hwnd && w.hwnd === session.hwnd) opt.selected = true;
          windowPicker.appendChild(opt);

          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'win-item';
          item.innerHTML =
            '<span class="win-item-title"></span><span class="win-item-proc"></span>';
          item.querySelector('.win-item-title').textContent = w.title;
          item.querySelector('.win-item-proc').textContent = w.processName || 'Window';
          item.addEventListener('click', () => attachByHwnd(w.hwnd, w.sourceId, w.title));
          emptyWinList.appendChild(item);
        }
      }

      async function attachByHwnd(hwnd, sourceId, windowTitle) {
        stopStream();
        const res = await apiPost('/api/attach', {
          sessionId: session.sessionId,
          hwnd,
          sourceId,
          windowTitle,
        });
        if (res.ok && res.session) {
          session = res.session;
          uiElements = [];
          updateUi();
          if (uiInspectorOpen) void scanUiElements();
        }
      }

      async function launchNow() {
        statusPill.textContent = 'Menjalankan...';
        const res = await apiPost('/api/launch', { sessionId: session.sessionId });
        if (res.ok && res.session) {
          session = res.session;
          updateUi();
          void refreshWindows();
          if (uiInspectorOpen && session.status === 'attached') void scanUiElements();
        }
      }

      async function syncDockBounds() {
        if (!isDocked || session.status !== 'attached') return;
        const rect = stage.getBoundingClientRect();
        const screenLeft = window.screenX + rect.left;
        const screenTop = window.screenY + rect.top;
        await apiPost('/api/dock', {
          sessionId: session.sessionId,
          dock: true,
          viewportRect: {
            x: screenLeft,
            y: screenTop,
            width: rect.width,
            height: rect.height,
          },
        }).catch(() => undefined);
      }

      async function toggleDock(forceState) {
        const next = typeof forceState === 'boolean' ? forceState : !isDocked;
        if (!next) {
          if (dockSyncTimer) { clearInterval(dockSyncTimer); dockSyncTimer = null; }
          await apiPost('/api/dock', { sessionId: session.sessionId, dock: false }).catch(() => undefined);
          session.mode = 'interactive';
          updateUi();
          return;
        }
        const rect = stage.getBoundingClientRect();
        const res = await apiPost('/api/dock', {
          sessionId: session.sessionId,
          dock: true,
          viewportRect: {
            x: window.screenX + rect.left,
            y: window.screenY + rect.top,
            width: rect.width,
            height: rect.height,
          },
        }).catch(() => ({ ok: false }));
        if (res.ok) {
          session.mode = 'native-dock';
          stopStream();
          updateUi();
          if (!dockSyncTimer) {
            dockSyncTimer = setInterval(syncDockBounds, 750);
          }
        } else if (res.error) {
          statusPill.textContent = res.error;
        }
      }

      // Wire interactive mouse (click, drag, dblclick, rightclick, wheel) & universal keyboard/CDP text capture
      stage.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !isStageTarget(e.target)) return;
        if (!interactiveEnabled || session.status !== 'attached' || isDocked) return;
        const coords = computeNormalizedCoords(e.clientX, e.clientY);
        if (!coords) return;
        focusCaptureTarget();
        dragStart = {
          clientX: e.clientX,
          clientY: e.clientY,
          normX: coords.normX,
          normY: coords.normY,
        };
      });

      window.addEventListener('mousemove', (e) => {
        if (!dragStart) return;
        updateDragVisual(dragStart.clientX, dragStart.clientY, e.clientX, e.clientY);
      });

      window.addEventListener('mouseup', (e) => {
        if (!dragStart || e.button !== 0) return;
        const start = dragStart;
        dragStart = null;
        clearDragVisual();

        const dist = Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY);
        if (dist >= 8) {
          const endCoords = computeNormalizedCoords(e.clientX, e.clientY, true);
          if (endCoords) {
            suppressClickUntil = Date.now() + 260;
            spawnRipple(start.clientX, start.clientY);
            spawnRipple(e.clientX, e.clientY);
            const steps = Math.min(24, Math.max(6, Math.round(dist / 16)));
            void sendInput({
              kind: 'mouse',
              action: 'drag',
              button: 'left',
              normX: start.normX,
              normY: start.normY,
              toNormX: endCoords.normX,
              toNormY: endCoords.normY,
              steps,
            });
          }
        }
      });

      stage.addEventListener('click', (e) => {
        if (!isStageTarget(e.target)) return;
        if (Date.now() < suppressClickUntil || e.detail >= 2) return;
        focusCaptureTarget();
        const coords = computeNormalizedCoords(e.clientX, e.clientY);
        if (!coords) return;
        spawnRipple(e.clientX, e.clientY);
        void sendInput({ kind: 'mouse', action: 'click', button: 'left', ...coords });
      });

      stage.addEventListener('dblclick', (e) => {
        if (!isStageTarget(e.target)) return;
        focusCaptureTarget();
        const coords = computeNormalizedCoords(e.clientX, e.clientY);
        if (!coords) return;
        spawnRipple(e.clientX, e.clientY);
        void sendInput({ kind: 'mouse', action: 'dblclick', button: 'left', ...coords });
      });

      stage.addEventListener('contextmenu', (e) => {
        if (!isStageTarget(e.target)) return;
        e.preventDefault();
        focusCaptureTarget();
        const coords = computeNormalizedCoords(e.clientX, e.clientY);
        if (!coords) return;
        spawnRipple(e.clientX, e.clientY);
        void sendInput({ kind: 'mouse', action: 'rightclick', button: 'right', ...coords });
      });

      stage.addEventListener('wheel', (e) => {
        if (!isStageTarget(e.target)) return;
        const coords = computeNormalizedCoords(e.clientX, e.clientY);
        if (!coords) return;
        e.preventDefault();
        void sendInput({ kind: 'wheel', deltaY: e.deltaY, ...coords });
      }, { passive: false });

      // CDP Input.insertText & IME text capture via hidden textarea focused on stage interaction
      cdpImeSink.addEventListener('input', () => {
        const text = cdpImeSink.value;
        cdpImeSink.value = '';
        if (!text || !interactiveEnabled || session.status !== 'attached' || isDocked) return;
        void sendInput({ kind: 'text', text });
      });

      window.addEventListener('keydown', (e) => {
        if (!interactiveEnabled || session.status !== 'attached' || isDocked) return;
        if (isRealFormInput(document.activeElement)) return;
        if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'c') return;

        // When cdpImeSink is focused, let single printable characters flow through its 'input' event once (no double typing).
        const isPlainPrintable = !e.ctrlKey && !e.altKey && !e.metaKey && e.key.length === 1;
        if (document.activeElement === cdpImeSink && isPlainPrintable) {
          return;
        }

        e.preventDefault();
        void sendInput({
          kind: 'key',
          key: e.key,
          code: e.code,
          ctrl: e.ctrlKey,
          alt: e.altKey,
          shift: e.shiftKey,
          meta: e.metaKey,
        });
      });

      window.addEventListener('paste', (e) => {
        if (!interactiveEnabled || session.status !== 'attached' || isDocked) return;
        if (isRealFormInput(document.activeElement)) return;
        const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        if (!text) return;
        e.preventDefault();
        cdpImeSink.value = '';
        void sendInput({ kind: 'text', text });
      });

      btnLaunch.addEventListener('click', launchNow);
      btnEmptyLaunch.addEventListener('click', launchNow);
      btnRefreshWins.addEventListener('click', refreshWindows);
      btnEmptyRefresh.addEventListener('click', refreshWindows);

      windowPicker.addEventListener('change', () => {
        if (windowPicker.value) {
          void attachByHwnd(windowPicker.value);
        }
      });

      btnControl.addEventListener('click', () => {
        interactiveEnabled = !interactiveEnabled;
        btnControl.classList.toggle('active', interactiveEnabled);
        btnControl.textContent = interactiveEnabled ? 'Kontrol: Aktif' : 'Kontrol: Lihat Saja';
        stage.classList.toggle('interactive-on', interactiveEnabled);
        renderUiOverlay();
      });

      btnKeyboardBar.addEventListener('click', () => {
        keyboardBar.classList.toggle('hidden');
        btnKeyboardBar.classList.toggle('active', !keyboardBar.classList.contains('hidden'));
        if (!keyboardBar.classList.contains('hidden')) {
          remoteTextInput.focus();
        }
      });

      btnUiInspector.addEventListener('click', () => {
        setUiInspectorOpen(!uiInspectorOpen);
      });

      btnUiScan.addEventListener('click', () => {
        void scanUiElements();
      });

      btnUiOverlay.addEventListener('click', () => {
        uiOverlayEnabled = !uiOverlayEnabled;
        btnUiOverlay.classList.toggle('active', uiOverlayEnabled);
        btnUiOverlay.textContent = uiOverlayEnabled ? 'Overlay: Aktif' : 'Overlay: Mati';
        renderUiOverlay();
      });

      uiSearch.addEventListener('input', () => {
        renderUiInspector();
      });

      async function sendTypedText() {
        const val = remoteTextInput.value;
        if (!val) return;
        remoteTextInput.value = '';
        await sendInput({ kind: 'text', text: val });
      }
      btnSendText.addEventListener('click', sendTypedText);
      remoteTextInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void sendTypedText();
        }
      });

      keyboardBar.querySelectorAll('[data-hotkey]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const combo = btn.getAttribute('data-hotkey') || '';
          if (combo.startsWith('Ctrl+')) {
            const letter = combo.slice(5).toLowerCase();
            void sendInput({ kind: 'key', key: letter, code: 'Key' + letter.toUpperCase(), ctrl: true });
          } else {
            void sendInput({ kind: 'key', key: combo === 'Space' ? ' ' : combo, code: combo });
          }
        });
      });

      btnDock.addEventListener('click', () => void toggleDock());
      btnUndockInline.addEventListener('click', () => void toggleDock(false));
      btnFocus.addEventListener('click', () => void apiPost('/api/window-action', { sessionId: session.sessionId, action: 'focus' }));
      btnMax.addEventListener('click', () => void apiPost('/api/window-action', { sessionId: session.sessionId, action: 'maximize' }));
      btnMin.addEventListener('click', () => void apiPost('/api/window-action', { sessionId: session.sessionId, action: 'minimize' }));
      btnClose.addEventListener('click', async () => {
        await apiPost('/api/window-action', { sessionId: session.sessionId, action: 'close' });
        setTimeout(pollSession, 400);
      });

      async function pollSession() {
        const res = await apiGet('/api/session?session=' + encodeURIComponent(session.sessionId)).catch(() => null);
        if (res && res.ok && res.session) {
          const prevHwnd = session.hwnd;
          const prevStatus = session.status;
          session = res.session;
          if (prevHwnd !== session.hwnd || prevStatus !== session.status) {
            if (prevHwnd !== session.hwnd) stopStream();
            updateUi();
            if (uiInspectorOpen && session.status === 'attached') {
              void scanUiElements();
            }
          }
        }
      }

      // Universal programmatic hook for Chrome extensions (such as Muse from Meta via chrome.scripting)
      window.__frameMuseDesktop = {
        getSession: () => ({ ...session }),
        inspectUiElements: () => scanUiElements(),
        clickElementByName: async (query) => {
          const list = uiElements.length > 0 ? uiElements : await scanUiElements();
          const q = String(query || '').trim().toLowerCase();
          const target = list.find((el) => (el.name || '').toLowerCase() === q) ||
            list.find((el) => (el.name || '').toLowerCase().includes(q));
          if (!target) return { ok: false, error: 'Elemen tidak ditemukan: ' + query };
          return clickUiElement(target);
        },
        sendClick: (normX, normY, button = 'left') =>
          sendInput({ kind: 'mouse', action: button === 'right' ? 'rightclick' : 'click', button, normX, normY }),
        sendDrag: (fromNormX, fromNormY, toNormX, toNormY, steps = 12) =>
          sendInput({ kind: 'mouse', action: 'drag', button: 'left', normX: fromNormX, normY: fromNormY, toNormX, toNormY, steps }),
        sendText: (text) => sendInput({ kind: 'text', text }),
        sendKey: (key, opts = {}) => sendInput({ kind: 'key', key, ...opts }),
      };

      videoEl.addEventListener('loadedmetadata', () => renderUiOverlay());
      videoEl.addEventListener('resize', () => renderUiOverlay());
      snapshotEl.addEventListener('load', () => renderUiOverlay());

      window.addEventListener('resize', () => {
        if (isDocked) void syncDockBounds();
        renderUiOverlay();
      });
      window.addEventListener('beforeunload', () => {
        if (isDocked) {
          navigator.sendBeacon(
            '/api/dock?token=' + encodeURIComponent(TOKEN),
            JSON.stringify({ sessionId: session.sessionId, dock: false })
          );
        }
      });

      updateUi();
      void refreshWindows();
      setInterval(pollSession, 3000);
    })();
  </script>
</body>
</html>`;
}
