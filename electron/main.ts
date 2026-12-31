import {
  app,
  BrowserWindow,
  DownloadItem,
  ipcMain,
  session,
  Session,
  shell,
  WebContents,
} from 'electron';
import path from 'node:path';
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
  ClearSiteDataPayload,
  DownloadAction,
  ElectronDownloadEvent,
  WindowControlAction,
} from './types';

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

let mainWindow: BrowserWindow | null = null;
let adBlockEnabled = true;

const configuredSessions = new Set<string>();
const blockedCounts = new Map<string, number>();
const activeDownloads = new Map<string, DownloadItem>();

function emitToMain<T>(channel: string, payload: T): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function getPartitionFromSession(targetSession: Session): string {
  for (const partition of configuredSessions) {
    if (session.fromPartition(partition) === targetSession) {
      return partition;
    }
  }
  return 'persist:ws-default';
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

  targetSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = new Set(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write', 'mediaKeySystem']);
    callback(allowed.has(permission));
  });

  // Basic ad/tracker blocker hook applied cleanly to external HTTP(S) sub-requests.
  targetSession.webRequest.onBeforeRequest((details, callback) => {
    if (!adBlockEnabled) {
      callback({ cancel: false });
      return;
    }
    if (details.resourceType === 'mainFrame') {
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
    if (!isAllowedWebUrl(targetUrl)) {
      event.preventDefault();
    }
  });

  contents.setWindowOpenHandler(({ url, features }) => {
    if (!isAllowedWebUrl(url)) {
      return { action: 'deny' };
    }

    // Keep OAuth / SSO flows in a focused child popup so window.opener callbacks continue to work.
    if (isLikelyOAuthPopup(url, features)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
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
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 760,
    minHeight: 540,
    title: 'frameMuse',
    backgroundColor: '#f4f5f7',
    frame: isMac ? true : false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: true,
    },
  });

  configurePartitionSession('persist:ws-default');

  // Hard-lock every <webview> attached by the renderer before it loads external content.
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    const partition = sanitizePartition(params.partition);
    if (params.src && !isAllowedWebUrl(params.src)) {
      event.preventDefault();
      return;
    }

    // Never allow guest pages to inherit Node access or custom preload scripts.
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInWorker = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.partition = partition;

    configurePartitionSession(partition);
  });

  mainWindow.webContents.on('did-attach-webview', (_event, guestContents) => {
    const partition = getPartitionFromSession(guestContents.session);
    attachWebContentsGuards(guestContents, partition);
  });

  mainWindow.on('maximize', () => emitToMain('fm:window-maximized', true));
  mainWindow.on('unmaximize', () => emitToMain('fm:window-maximized', false));

  mainWindow.on('closed', () => {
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
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
