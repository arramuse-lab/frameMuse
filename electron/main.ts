import { pathToFileURL as memoryFileURL } from 'node:url';
import { readMemory, saveMemory } from './museMemory';
import {
  app,
  BrowserWindow,
  DownloadItem,
  globalShortcut,
  ipcMain,
  session,
  Session,
  dialog,
  shell,
  WebContents,
} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { computeWebcamIslandBounds, FloatingAgentController } from './agentFloatingWindow';
import { CursorAgentManager } from './cursorAgent';
import { BUILTIN_WINDOWS_SKILLS } from './windowsSkills';
import { DAILY_TASK_RECIPES } from './dailyTaskEngine';
import { ProactiveScheduler } from './proactiveScheduler';
import { DesktopController } from './desktopController';
import { DesktopFrameServer } from './desktopFrameServer';
import { FrameMuseExtensionsManager } from './extensionsManager';
import {
  isAllowedWebUrl,
  isIncognitoPartition,
  isLikelyOAuthPopup,
  isSafeExternalUrl,
  isTrackerUrl,
  normalizeOrigin,
  sanitizePartition,
} from './security';
import type {
  AnchorRect,
  ClearSiteDataPayload,
  CursorAgentConfigUpdate,
  CursorAgentRunRequest,
  CursorAgentStateSnapshot,
  DesktopAppLaunchConfig,
  DesktopWindowAction,
  DownloadAction,
  ElectronDownloadEvent,
  IslandMode,
  IslandStateSnapshot,
  WindowBounds,
  WindowControlAction,
} from './types';

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

let mainWindow: BrowserWindow | null = null;
let proactiveScheduler: ProactiveScheduler | null = null;
let adBlockEnabled = true;

const configuredSessions = new Set<string>();
const blockedCounts = new Map<string, number>();
const activeDownloads = new Map<string, DownloadItem>();

const floatingAgentController = new FloatingAgentController(
  () => mainWindow,
  (islandState: IslandStateSnapshot) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('fm:island-state', islandState);
    }
  }
);

function emitToMain<T>(channel: string, payload: T): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
  if (channel === 'fm:agent-state') {
    const status = (payload as unknown as CursorAgentStateSnapshot).status;
    floatingAgentController.setAgentStatus(status);
  }
}

const desktopController = new DesktopController(() => mainWindow);
const desktopFrameServer = new DesktopFrameServer({
  getMainWindow: () => mainWindow,
  emitToMain,
  controller: desktopController,
});
const cursorAgentManager = new CursorAgentManager({
  getMainWindow: () => mainWindow,
  emitToMain,
  controller: desktopController,
  frameServer: desktopFrameServer,
  beforeScreenCapture: () => floatingAgentController.beforeScreenCapture(),
  afterScreenCapture: () => floatingAgentController.afterScreenCapture(),
  beforeAction: () => floatingAgentController.beforeAgentInput(),
  afterAction: () => floatingAgentController.afterAgentInput(),
});
const extensionsManager = new FrameMuseExtensionsManager({
  getMainWindow: () => mainWindow,
  emitToMain,
  isAdBlockEnabled: () => adBlockEnabled,
  incrementBlockedCount: (partition: string) => {
    blockedCounts.set(partition, (blockedCounts.get(partition) ?? 0) + 1);
  },
  getLocalFrameOrigin: () => desktopFrameServer.getOrigin(),
});

function getPartitionFromSession(targetSession: Session): string {
  for (const partition of configuredSessions) {
    if (session.fromPartition(partition) === targetSession) {
      return partition;
    }
  }
  return 'persist:ws-default';
}

function isUrlPermittedInPartition(rawUrl: string, partition: string): boolean {
  if (isAllowedWebUrl(rawUrl)) {
    return true;
  }
  if (desktopFrameServer.isLocalFrameUrl(rawUrl)) {
    return true;
  }
  if (extensionsManager.isLoadedExtensionUrl(rawUrl, partition)) {
    return true;
  }
  return false;
}

function sendDownloadSnapshot(
  id: string,
  item: DownloadItem,
  partition: string,
  state: ElectronDownloadEvent['state'],
  startedAt: number
): void {
  emitToMain<ElectronDownloadEvent>('fm:download-updated', {
    id,
    filename: item.getFilename(),
    url: item.getURL(),
    mimeType: item.getMimeType(),
    savePath: item.getSavePath(),
    receivedBytes: item.getReceivedBytes(),
    totalBytes: item.getTotalBytes(),
    state,
    startedAt,
    updatedAt: Date.now(),
    isIncognito: isIncognitoPartition(partition),
    partition,
    canResume: item.canResume(),
  });
}

function configurePartitionSession(rawPartition: string): Session {
  const partition = sanitizePartition(rawPartition);
  const targetSession = session.fromPartition(partition);

  if (configuredSessions.has(partition)) {
    return targetSession;
  }
  configuredSessions.add(partition);
  blockedCounts.set(partition, 0);

  targetSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl || webContents.getURL() || '';
    const isLocalFrame = desktopFrameServer.isLocalFrameUrl(requestingUrl);
    const isExtension = extensionsManager.isLoadedExtensionUrl(requestingUrl, partition);

    const alwaysAllowed = new Set([
      'fullscreen',
      'clipboard-read',
      'clipboard-sanitized-write',
      'mediaKeySystem',
      'notifications',
    ]);
    if (alwaysAllowed.has(permission)) {
      callback(true);
      return;
    }
    if ((permission === 'display-capture' || permission === 'media') && (isLocalFrame || isExtension)) {
      callback(true);
      return;
    }
    callback(false);
  });

  // Fulfill getDisplayMedia() automatically for internal Desktop App Frame <webview> pages.
  targetSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const frameUrl = request.frame?.url || request.frame?.top?.url || '';
      if (frameUrl && desktopFrameServer.isLocalFrameUrl(frameUrl)) {
        const source = await desktopFrameServer.resolveDisplayMediaSourceForUrl(frameUrl);
        if (source) {
          callback({ video: source });
          return;
        }
      }
      callback({});
    } catch {
      callback({});
    }
  });

  if (isIncognitoPartition(partition)) {
    // Incognito sessions do not load Chrome extensions; attach standalone tracker blocker.
    targetSession.webRequest.onBeforeRequest((details, callback) => {
      if (!adBlockEnabled || details.resourceType === 'mainFrame') {
        callback({ cancel: false });
        return;
      }
      if (isTrackerUrl(details.url)) {
        blockedCounts.set(partition, (blockedCounts.get(partition) ?? 0) + 1);
        callback({ cancel: true });
        return;
      }
      callback({ cancel: false });
    });
  } else {
    // Persistent workspace sessions receive full Chrome Extension API support + webRequest bridge.
    extensionsManager.attachSession(partition, targetSession);
  }

  targetSession.on('will-download', (_event, item) => {
    const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const startedAt = Date.now();
    const downloadsDir = app.getPath('downloads');
    const safeName = path.basename(item.getFilename() || 'download');
    item.setSavePath(path.join(downloadsDir, safeName));

    activeDownloads.set(id, item);
    sendDownloadSnapshot(id, item, partition, 'progressing', startedAt);

    item.on('updated', (_updateEvent, state) => {
      if (state === 'interrupted') {
        sendDownloadSnapshot(id, item, partition, 'interrupted', startedAt);
      } else if (state === 'progressing') {
        sendDownloadSnapshot(
          id,
          item,
          partition,
          item.isPaused() ? 'paused' : 'progressing',
          startedAt
        );
      }
    });

    item.once('done', (_doneEvent, state) => {
      activeDownloads.delete(id);
      if (state === 'completed') {
        sendDownloadSnapshot(id, item, partition, 'completed', startedAt);
      } else if (state === 'cancelled') {
        sendDownloadSnapshot(id, item, partition, 'cancelled', startedAt);
      } else {
        sendDownloadSnapshot(id, item, partition, 'interrupted', startedAt);
      }
    });
  });

  return targetSession;
}

function attachWebContentsGuards(contents: WebContents, partition: string): void {
  const isIncognito = isIncognitoPartition(partition);

  contents.on('will-navigate', (event, targetUrl) => {
    if (!isUrlPermittedInPartition(targetUrl, partition)) {
      event.preventDefault();
    }
  });

  contents.setWindowOpenHandler(({ url, features }) => {
    if (!isUrlPermittedInPartition(url, partition)) {
      return { action: 'deny' };
    }

    // Keep OAuth / SSO flows (including Meta/Muse, Google, GitHub) in a child popup so window.opener works.
    if (isLikelyOAuthPopup(url, features)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 540,
          height: 700,
          autoHideMenuBar: true,
          parent: mainWindow ?? undefined,
          webPreferences: {
            partition,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    emitToMain('fm:open-url-in-tab', { url, partition, isIncognito });
    return { action: 'deny' };
  });

  contents.on('certificate-error', (event, url, error) => {
    event.preventDefault();
    emitToMain('fm:certificate-error', {
      url,
      error,
      webContentsId: contents.id,
    });
  });
}

function createMainWindow(): void {
  const initialBounds = computeWebcamIslandBounds('bar');

  mainWindow = new BrowserWindow({
    width: initialBounds.width,
    height: initialBounds.height,
    x: initialBounds.x,
    y: initialBounds.y,
    minWidth: 80,
    minHeight: 48,
    title: 'Agen Kursor AI — frameMuse',
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    thickFrame: false,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: true,
    fullscreenable: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: true,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.once('ready-to-show', () => {
    floatingAgentController.attachWindow();
  });

  configurePartitionSession('persist:ws-default');
  extensionsManager.ensureCrxProtocol(mainWindow.webContents.session);

  // Track metadata passed from will-attach-webview -> did-attach-webview reliably
  // (guestContents.getURL() may still be empty at did-attach-webview time).
  const pendingAttachQueue: Array<{ src: string; isSidePanel: boolean }> = [];

  // Hard-lock every <webview> attached by the renderer before it loads content.
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    const partition = sanitizePartition(params.partition);
    configurePartitionSession(partition);

    if (params.src && !isUrlPermittedInPartition(params.src, partition)) {
      event.preventDefault();
      return;
    }

    pendingAttachQueue.push({
      src: params.src ?? '',
      isSidePanel: params.name === 'framemuse-extension-sidepanel',
    });

    // Never allow guest pages to inherit Node access or untrusted preload scripts.
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInWorker = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.partition = partition;
  });

  mainWindow.webContents.on('did-attach-webview', (_event, guestContents) => {
    const partition = getPartitionFromSession(guestContents.session);
    attachWebContentsGuards(guestContents, partition);

    const meta = pendingAttachQueue.shift();
    const initialUrl = meta?.src || guestContents.getURL();
    const isSidePanel = Boolean(meta?.isSidePanel);

    const bindDesktopUrl = (url: string) => {
      const sessionId = desktopFrameServer.getSessionIdFromUrl(url);
      if (sessionId) {
        desktopFrameServer.bindWebContentsToSession(guestContents.id, sessionId);
      }
    };
    bindDesktopUrl(initialUrl);
    guestContents.on('did-navigate', (_e, url) => bindDesktopUrl(url));
    guestContents.once('destroyed', () => {
      desktopFrameServer.unbindWebContents(guestContents.id);
    });

    if (!isSidePanel && !isIncognitoPartition(partition) && mainWindow && !mainWindow.isDestroyed()) {
      extensionsManager.registerTabWebContents(partition, guestContents, mainWindow);
    }

    guestContents.on('before-input-event', (event, input) => {
      if (
        input.type === 'keyDown' &&
        input.alt &&
        input.shift &&
        !input.control &&
        !input.meta &&
        input.key.toLowerCase() === 'c'
      ) {
        if (extensionsManager.triggerCommand('jnakhhjmpmoohbjgfccbccfoifnmbdjd', 'ask-muse', partition)) {
          event.preventDefault();
        }
      }
    });
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      input.alt &&
      input.shift &&
      !input.control &&
      !input.meta &&
      input.key.toLowerCase() === 'c'
    ) {
      if (extensionsManager.triggerCommand('jnakhhjmpmoohbjgfccbccfoifnmbdjd', 'ask-muse')) {
        event.preventDefault();
      }
    }
  });

  mainWindow.on('maximize', () => emitToMain('fm:window-maximized', true));
  mainWindow.on('unmaximize', () => emitToMain('fm:window-maximized', false));
  mainWindow.on('minimize', () => {
    void desktopFrameServer.undockAll();
  });

  mainWindow.on('closed', () => {
    void desktopFrameServer.undockAll();
    floatingAgentController.dispose();
    mainWindow = null;
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('fm:get-platform-info', () => ({
    isElectron: true,
    platform: process.platform,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    chromiumVersion: process.versions.chrome,
  }));

  ipcMain.handle('fm:open-external', async (_event, rawUrl: string) => {
    if (typeof rawUrl !== 'string' || !isSafeExternalUrl(rawUrl)) {
      return { ok: false, error: 'Skema URL tidak diizinkan untuk dibuka secara eksternal.' };
    }
    try {
      await shell.openExternal(rawUrl);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal membuka tautan eksternal.',
      };
    }
  });

  ipcMain.handle('fm:set-adblock', (_event, enabled: boolean) => {
    adBlockEnabled = Boolean(enabled);
    return adBlockEnabled;
  });

  ipcMain.handle('fm:get-blocked-count', (_event, partition?: string) => {
    if (partition) {
      return blockedCounts.get(sanitizePartition(partition)) ?? 0;
    }
    let total = 0;
    for (const count of blockedCounts.values()) {
      total += count;
    }
    return total;
  });

  ipcMain.handle('fm:clear-site-data', async (_event, payload: ClearSiteDataPayload) => {
    try {
      const partition = sanitizePartition(payload.partition);
      const targetSession = session.fromPartition(partition);
      const origin = payload.origin ? normalizeOrigin(payload.origin) : null;

      if (origin) {
        await targetSession.clearStorageData({ origin });
      } else {
        await targetSession.clearStorageData();
        await targetSession.clearCache();
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal menghapus data situs.',
      };
    }
  });

  ipcMain.handle('fm:clear-partition-data', async (_event, rawPartition: string) => {
    try {
      const partition = sanitizePartition(rawPartition);
      const targetSession = session.fromPartition(partition);
      await targetSession.clearStorageData();
      await targetSession.clearCache();
      blockedCounts.set(partition, 0);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal membersihkan sesi workspace.',
      };
    }
  });

  ipcMain.handle(
    'fm:download-action',
    async (
      _event,
      payload: { id: string; action: DownloadAction; savePath?: string }
    ) => {
      const { id, action, savePath } = payload;
      const item = activeDownloads.get(id);

      try {
        if (action === 'pause' && item && !item.isPaused()) {
          item.pause();
          return { ok: true };
        }
        if (action === 'resume' && item && item.canResume()) {
          item.resume();
          return { ok: true };
        }
        if (action === 'cancel' && item) {
          item.cancel();
          return { ok: true };
        }
        if (action === 'open' && savePath) {
          const result = await shell.openPath(savePath);
          return result ? { ok: false, error: result } : { ok: true };
        }
        if (action === 'show-in-folder' && savePath) {
          shell.showItemInFolder(savePath);
          return { ok: true };
        }
        return { ok: false, error: 'Aksi unduhan tidak tersedia.' };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menjalankan aksi unduhan.',
        };
      }
    }
  );

  ipcMain.handle('fm:window-control', (_event, action: WindowControlAction) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    switch (action) {
      case 'minimize':
        mainWindow.minimize();
        break;
      case 'maximize':
        if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
        } else {
          mainWindow.maximize();
        }
        break;
      case 'toggle-fullscreen':
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
        break;
      case 'close':
        mainWindow.close();
        break;
    }
  });

  ipcMain.handle('fm:is-window-maximized', () => {
    return mainWindow && !mainWindow.isDestroyed() ? mainWindow.isMaximized() : false;
  });

  // ── Chrome Extensions IPC ────────────────────────────────────────────────
  ipcMain.handle('fm:ext-list', () => extensionsManager.listExtensions());
  ipcMain.handle('fm:ext-install-webstore', (_event, urlOrId: string) =>
    extensionsManager.installFromWebStore(urlOrId)
  );
  ipcMain.handle('fm:ext-install-file', () => extensionsManager.installFromArchiveFile());
  ipcMain.handle('fm:ext-install-unpacked', () => extensionsManager.installUnpackedFolder());
  ipcMain.handle(
    'fm:ext-toggle',
    (_event, payload: { extensionId: string; enabled: boolean }) =>
      extensionsManager.toggleExtension(payload.extensionId, payload.enabled)
  );
  ipcMain.handle('fm:ext-remove', (_event, extensionId: string) =>
    extensionsManager.removeExtension(extensionId)
  );
  ipcMain.handle('fm:ext-reload', (_event, extensionId: string) =>
    extensionsManager.reloadExtension(extensionId)
  );
  ipcMain.handle(
    'fm:ext-activate-action',
    (
      _event,
      payload: {
        extensionId: string;
        partition: string;
        webContentsId?: number;
        anchorRect?: AnchorRect;
      }
    ) => extensionsManager.activateAction(payload)
  );
  ipcMain.handle(
    'fm:ext-open-side-panel',
    (_event, payload: { extensionId: string; partition: string; webContentsId?: number }) =>
      extensionsManager.openSidePanel(payload)
  );
  ipcMain.handle(
    'fm:ext-close-side-panel',
    (_event, payload: { extensionId: string; partition: string }) =>
      extensionsManager.closeSidePanel(payload)
  );
  ipcMain.handle(
    'fm:ext-open-options',
    (_event, payload: { extensionId: string; partition: string }) =>
      extensionsManager.openOptionsPage(payload)
  );
  ipcMain.handle(
    'fm:ext-sync-active-tab',
    (_event, payload: { partition: string; webContentsId: number }) => {
      extensionsManager.syncActiveTab(payload.partition, payload.webContentsId);
    }
  );
  ipcMain.handle(
    'fm:ext-resolve-created-tab',
    (_event, payload: { requestId: string; webContentsId: number }) => {
      extensionsManager.resolveCreatedTab(payload.requestId, payload.webContentsId);
    }
  );

  // ── Desktop / Local Apps IPC ─────────────────────────────────────────────
  ipcMain.handle('fm:desktop-pick-executable', () => desktopController.pickLocalExecutable());
  ipcMain.handle('fm:desktop-list-windows', (_event, options?: { includeThumbnails?: boolean }) =>
    desktopController.listWindows(options)
  );
  ipcMain.handle('fm:desktop-create-session', async (_event, config: DesktopAppLaunchConfig) => {
    try {
      const info = await desktopFrameServer.createOrUpdateSession(config);
      return { ok: true, session: info };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal membuat sesi aplikasi desktop.',
      };
    }
  });
  ipcMain.handle('fm:desktop-get-session', (_event, sessionId: string) => {
    const info = desktopFrameServer.getSessionInfo(sessionId);
    return info ? { ok: true, session: info } : { ok: false, error: 'Sesi tidak ditemukan.' };
  });
  ipcMain.handle(
    'fm:desktop-launch-session',
    async (
      _event,
      payload: { sessionId: string; override?: Partial<DesktopAppLaunchConfig> }
    ) => {
      try {
        const info = await desktopFrameServer.launchAndAttach(payload.sessionId, payload.override);
        return { ok: true, session: info };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menjalankan aplikasi.',
        };
      }
    }
  );
  ipcMain.handle(
    'fm:desktop-attach-window',
    async (
      _event,
      payload: {
        sessionId: string;
        target: { hwnd?: string; sourceId?: string; windowTitle?: string };
      }
    ) => {
      try {
        const info = await desktopFrameServer.attachWindow(payload.sessionId, payload.target);
        return { ok: true, session: info };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menautkan jendela desktop.',
        };
      }
    }
  );
  ipcMain.handle(
    'fm:desktop-control-window',
    (_event, payload: { sessionId: string; action: DesktopWindowAction }) =>
      desktopFrameServer.controlSessionWindow(payload.sessionId, payload.action)
  );
  ipcMain.handle(
    'fm:desktop-dock-session',
    (_event, payload: { sessionId: string; bounds: WindowBounds | null }) => {
      if (!payload.bounds) {
        return desktopFrameServer.dockSession(payload.sessionId, null);
      }
      const winBounds = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getContentBounds() : null;
      const screenBounds: WindowBounds = winBounds
        ? {
            x: winBounds.x + Math.round(payload.bounds.x),
            y: winBounds.y + Math.round(payload.bounds.y),
            width: Math.round(payload.bounds.width),
            height: Math.round(payload.bounds.height),
          }
        : payload.bounds;
      return desktopFrameServer.dockSession(payload.sessionId, screenBounds);
    }
  );
  ipcMain.handle('fm:desktop-undock-all', async () => {
    await desktopFrameServer.undockAll();
    return { ok: true };
  });
  ipcMain.handle('fm:desktop-dispose-session', async (_event, sessionId: string) => {
    await desktopFrameServer.disposeSession(sessionId);
    return { ok: true };
  });

  // ── Built-in Multi-Provider Cursor Agent IPC ─────────────────────────────
  ipcMain.handle('fm:agent-get-config', async () => {
    await cursorAgentManager.init();
    return cursorAgentManager.getPublicConfig();
  });
  ipcMain.handle('fm:agent-save-config', (_event, patch: CursorAgentConfigUpdate) =>
    cursorAgentManager.saveConfig(patch)
  );
  ipcMain.handle('fm:agent-test-connection', (_event, override?: CursorAgentConfigUpdate) =>
    cursorAgentManager.testConnection(override)
  );
  ipcMain.handle('fm:agent-get-state', () => cursorAgentManager.getStateSnapshot());
  ipcMain.handle('fm:agent-start', (event, request: CursorAgentRunRequest) => {
    checkMemorySender(event);
    return cursorAgentManager.startRun(request);
  });
  ipcMain.handle('fm:agent-stop', () => cursorAgentManager.stopRun());
  ipcMain.handle(
    'fm:agent-approval',
    (event, payload: { approved: boolean; userReply?: string }) => {
      checkMemorySender(event);
      return cursorAgentManager.respondApproval(payload);
    }
  );
  function normalizeTrustedFrameUrl(rawUrl: string): string {
    try {
      const parsed = new URL(rawUrl);
      parsed.hash = '';
      parsed.search = '';
      let decodedPath = parsed.pathname;
      try {
        decodedPath = decodeURIComponent(decodedPath);
      } catch {
        // Keep original pathname if malformed percent sequence
      }
      decodedPath = decodedPath.replace(/\/+$/, '') || '/';
      if (parsed.protocol === 'file:' && process.platform === 'win32') {
        decodedPath = decodedPath.toLowerCase();
      } else if (parsed.protocol === 'file:') {
        decodedPath = decodedPath.replace(/^\/([A-Za-z]):\//, (_, drv: string) => `/${drv.toLowerCase()}:/`);
      }
      return `${parsed.protocol}//${parsed.host.toLowerCase()}${decodedPath}`;
    } catch {
      return rawUrl.split('#')[0].split('?')[0].replace(/\/+$/, '');
    }
  }

  function checkMemorySender(event: Electron.IpcMainInvokeEvent) {
    const entry = process.env.VITE_DEV_SERVER_URL || memoryFileURL(path.join(__dirname, '../dist/index.html')).href;
    const senderUrl = event.senderFrame?.url ?? '';
    if (
      event.sender !== mainWindow?.webContents ||
      event.senderFrame !== event.sender.mainFrame ||
      normalizeTrustedFrameUrl(senderUrl) !== normalizeTrustedFrameUrl(entry)
    ) {
      throw new Error('Akses memori ditolak.');
    }
  }
  ipcMain.handle('fm:learning', (event, change) => {
    checkMemorySender(event);
    return cursorAgentManager.learner.settings(change);
  });
  ipcMain.handle('fm:memory-read', (event) => {
    checkMemorySender(event);
    return readMemory(app.getPath('userData'));
  });
  ipcMain.handle('fm:memory-save', (event, value) => {
    checkMemorySender(event);
    return saveMemory(app.getPath('userData'), value);
  });
  ipcMain.handle('fm:agent-clear', () => cursorAgentManager.clearHistory());
  ipcMain.handle('fm:agent-memory-get', async () => {
    await cursorAgentManager.init();
    return cursorAgentManager.memory.getSnapshot();
  });
  ipcMain.handle('fm:agent-memory-save-md', async (_event, markdown: string) => {
    try {
      const snapshot = await cursorAgentManager.memory.saveMemoryMarkdown(markdown);
      return { ok: true, snapshot };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal menyimpan MEMORY.md.',
      };
    }
  });
  ipcMain.handle('fm:agent-memory-reset-md', async () => {
    try {
      const snapshot = await cursorAgentManager.memory.resetMemoryMarkdown();
      return { ok: true, snapshot };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mengatur ulang MEMORY.md.',
      };
    }
  });
  ipcMain.handle(
    'fm:agent-memory-delete',
    async (_event, payload: { kind: 'skill' | 'episode' | 'fact'; id: string }) => {
      const snapshot = await cursorAgentManager.memory.deleteItem(payload.kind, payload.id);
      return { ok: true, snapshot };
    }
  );
  ipcMain.handle('fm:agent-memory-consolidate', async () => {
    const res = await cursorAgentManager.memory.consolidate();
    return { ok: true, ...res };
  });
  ipcMain.handle('fm:agent-memory-clear', async () => {
    const snapshot = await cursorAgentManager.memory.clearLearnedMemory();
    return { ok: true, snapshot };
  });
  ipcMain.handle(
    'fm:agent-memory-teach-skill',
    async (
      _event,
      payload: { appContext: string; intent: string; procedureSummary: string; lesson?: string }
    ) => {
      try {
        const snapshot = await cursorAgentManager.memory.teachSkill(payload);
        return { ok: true, snapshot };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal mengajarkan skill baru.',
        };
      }
    }
  );
  ipcMain.handle(
    'fm:agent-memory-remember-fact',
    async (_event, payload: { topic: string; fact: string; appContext?: string }) => {
      try {
        const snapshot = await cursorAgentManager.memory.rememberFact({
          ...payload,
          source: 'user',
        });
        return { ok: true, snapshot };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menyimpan fakta memori.',
        };
      }
    }
  );
  ipcMain.handle('fm:agent-windows-skills', () => BUILTIN_WINDOWS_SKILLS);
  ipcMain.handle('fm:agent-daily-recipes', () => DAILY_TASK_RECIPES);
  ipcMain.handle('fm:agent-cognitive-stats', async () => cursorAgentManager.getCognitiveStats());
  ipcMain.handle('fm:agent-knowledge-list', async () => cursorAgentManager.listKnowledgeFiles());
  ipcMain.handle(
    'fm:agent-knowledge-save',
    async (_event, payload: { filename: string; content: string }) =>
      cursorAgentManager.saveKnowledgePlaybook(payload.filename, payload.content)
  );
  ipcMain.handle('fm:agent-schedule-list', () => proactiveScheduler?.listTasks() ?? []);
  ipcMain.handle(
    'fm:agent-schedule-add',
    async (
      _event,
      payload: { name: string; prompt: string; intervalMinutes: number; targetMode?: 'auto' | 'window' | 'screen' | 'active-tab' }
    ) => {
      try {
        if (!proactiveScheduler) return { ok: false, error: 'Scheduler belum siap.' };
        await proactiveScheduler.addTask(payload);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Gagal menambah jadwal.' };
      }
    }
  );
  ipcMain.handle(
    'fm:agent-schedule-toggle',
    async (_event, payload: { id: string; enabled: boolean }) => {
      if (!proactiveScheduler) return { ok: false };
      const updated = await proactiveScheduler.toggleTask(payload.id, payload.enabled);
      return { ok: Boolean(updated) };
    }
  );
  ipcMain.handle('fm:agent-schedule-delete', async (_event, id: string) => {
    if (!proactiveScheduler) return { ok: false };
    const ok = await proactiveScheduler.deleteTask(id);
    return { ok };
  });
  ipcMain.handle('fm:agent-schedule-run-now', async (_event, id: string) => {
    if (!proactiveScheduler) return { ok: false };
    const ok = await proactiveScheduler.runTaskNow(id);
    return { ok };
  });
  ipcMain.handle('fm:agent-run-benchmark', async () => cursorAgentManager.runSimulationBenchmark());
  ipcMain.handle('fm:agent-automation-list', async () => cursorAgentManager.listAutomationRules());
  ipcMain.handle('fm:agent-automation-add', async (_event, payload) =>
    cursorAgentManager.addAutomationRule(payload)
  );
  ipcMain.handle(
    'fm:agent-automation-toggle',
    async (_event, payload: { id: string; enabled: boolean }) =>
      cursorAgentManager.toggleAutomationRule(payload.id, payload.enabled)
  );
  ipcMain.handle('fm:agent-automation-delete', async (_event, id: string) =>
    cursorAgentManager.deleteAutomationRule(id)
  );
  ipcMain.handle('fm:agent-initiatives-scan', async () => {
    const windows = await desktopController.listWindows().catch(() => []);
    return cursorAgentManager.scanProactiveInitiatives(windows);
  });
  ipcMain.handle('fm:agent-export-skill-bundle', async () => {
    try {
      const exported = await cursorAgentManager.exportPortableSkillBundleJson();
      const targetWin = mainWindow ?? BrowserWindow.getFocusedWindow() ?? undefined;
      const saveRes = await dialog.showSaveDialog(targetWin as BrowserWindow, {
        title: 'Ekspor Bundle Skill & Makro frameMuse',
        defaultPath: `frameMuse-skills-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: 'frameMuse Skill Bundle (*.json)', extensions: ['json'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) {
        return { ok: false, canceled: true };
      }
      await fs.writeFile(saveRes.filePath, exported.json, 'utf8');
      return {
        ok: true,
        filePath: saveRes.filePath,
        skillsCount: exported.skillsCount,
        factsCount: exported.factsCount,
        playbooksCount: exported.playbooksCount,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Gagal mengekspor bundle skill.' };
    }
  });
  ipcMain.handle('fm:agent-import-skill-bundle', async () => {
    try {
      const targetWin = mainWindow ?? BrowserWindow.getFocusedWindow() ?? undefined;
      const openRes = await dialog.showOpenDialog(targetWin as BrowserWindow, {
        title: 'Impor Bundle Skill & Makro frameMuse',
        properties: ['openFile'],
        filters: [{ name: 'frameMuse Skill Bundle (*.json)', extensions: ['json'] }],
      });
      if (openRes.canceled || !openRes.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      const rawJson = await fs.readFile(openRes.filePaths[0], 'utf8');
      return await cursorAgentManager.importPortableSkillBundleJson(rawJson);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Gagal mengimpor bundle skill.' };
    }
  });
  ipcMain.handle(
    'fm:island-set-mode',
    (_event, payload: { mode?: IslandMode; autoHide?: boolean; pinned?: boolean }) =>
      floatingAgentController.setState(payload ?? {})
  );
  ipcMain.handle('fm:island-get-state', () => floatingAgentController.getState());
}

app.whenReady().then(async () => {
  await desktopFrameServer.start();
  await extensionsManager.init();
  await cursorAgentManager.init();
  proactiveScheduler = new ProactiveScheduler(app.getPath('userData'));
  await proactiveScheduler.init(async (task) => {
    const state = cursorAgentManager.getStateSnapshot();
    if (state.status === 'running' || state.status === 'waiting-approval' || state.status === 'waiting-user') {
      return false;
    }
    const res = await cursorAgentManager.startRun({
      prompt: task.prompt,
      targetMode: task.targetMode,
    });
    return res.ok;
  });
  try {
    globalShortcut.register('Alt+Shift+M', () => {
      floatingAgentController.toggleFromShortcut();
    });
  } catch {
    // Ignore global shortcut conflict if already claimed by another Windows app
  }
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  floatingAgentController.dispose();
  cursorAgentManager.dispose();
  desktopController.dispose();
  desktopFrameServer.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
