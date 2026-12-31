import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  MenuItem,
  session as electronSession,
  Session,
  webContents,
  WebContents,
} from 'electron';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ElectronChromeExtensions } from '@p2plabs/peersky-chrome-extensions';
import {
  downloadChromeWebStoreCrx,
  extractChromeExtensionId,
  readExtensionManifestInfo,
  unpackExtensionArchive,
} from './crxUnpacker';
import { isIncognitoPartition, isTrackerUrl, sanitizePartition } from './security';
import type {
  AnchorRect,
  ExtensionCreateTabEvent,
  ExtensionSidePanelEvent,
  ExtensionSourceType,
  ExtensionTabCommandEvent,
  ExtensionTabGroupEvent,
  InstalledExtensionInfo,
} from './types';

interface StoredExtensionRecord {
  id: string;
  name: string;
  description: string;
  version: string;
  manifestVersion: number;
  enabled: boolean;
  source: ExtensionSourceType;
  installPath: string;
  storeUrl?: string;
  homepageUrl?: string;
  iconDataUrl?: string;
  hasSidePanel: boolean;
  sidePanelPath?: string;
  hasPopup: boolean;
  popupPath?: string;
  optionsPage?: string;
  installedAt: number;
}

interface PendingCreateTab {
  resolve: (result: [WebContents, BrowserWindow]) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  partition: string;
}

interface ExtensionsManagerHost {
  getMainWindow: () => BrowserWindow | null;
  emitToMain: <T>(channel: string, payload: T) => void;
  isAdBlockEnabled: () => boolean;
  incrementBlockedCount: (partition: string) => void;
  getLocalFrameOrigin: () => string | null;
}

const DEFAULT_PARTITIONS = ['persist:ws-default'];

export class FrameMuseExtensionsManager {
  private readonly host: ExtensionsManagerHost;
  private readonly instances = new Map<string, ElectronChromeExtensions>();
  private readonly sessions = new Map<string, Session>();
  private readonly records = new Map<string, StoredExtensionRecord>();
  private readonly loadedPartitions = new Map<string, Set<string>>();
  private readonly loadErrors = new Map<string, string>();
  private readonly pendingTabs = new Map<string, PendingCreateTab>();
  private readonly trackedTabsByPartition = new Map<string, Set<number>>();
  private readonly activeTabByPartition = new Map<string, number>();
  private activePopupWindow: BrowserWindow | null = null;
  private activePopupExtensionId: string | null = null;
  private crxHandledSessions = new WeakSet<Session>();
  private suppressSelectEmit = false;
  private initialized = false;

  constructor(host: ExtensionsManagerHost) {
    this.host = host;
  }

  private getExtensionsRoot(): string {
    return path.join(app.getPath('userData'), 'extensions');
  }

  private getStoreDir(): string {
    return path.join(this.getExtensionsRoot(), 'store');
  }

  private getRegistryPath(): string {
    return path.join(this.getExtensionsRoot(), 'registry.json');
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    await fs.mkdir(this.getStoreDir(), { recursive: true });
    await this.loadRegistry();

    this.ensureCrxProtocol(electronSession.defaultSession);
    for (const partition of DEFAULT_PARTITIONS) {
      this.attachSession(partition, electronSession.fromPartition(partition));
    }
    await this.loadAllEnabledExtensionsIntoAttachedSessions();
  }

  ensureCrxProtocol(targetSession: Session): void {
    if (this.crxHandledSessions.has(targetSession)) {
      return;
    }
    this.crxHandledSessions.add(targetSession);
    try {
      ElectronChromeExtensions.handleCRXProtocol(targetSession);
    } catch (error) {
      console.error('[frameMuse:ext] Failed to register crx:// protocol:', error);
    }
  }

  private async loadRegistry(): Promise<void> {
    const registryPath = this.getRegistryPath();
    if (!existsSync(registryPath)) {
      return;
    }
    try {
      const raw = await fs.readFile(registryPath, 'utf8');
      const parsed = JSON.parse(raw) as StoredExtensionRecord[];
      if (!Array.isArray(parsed)) {
        return;
      }
      for (const rec of parsed) {
        if (rec && rec.id && rec.installPath && existsSync(path.join(rec.installPath, 'manifest.json'))) {
          this.records.set(rec.id, rec);
        }
      }
    } catch (error) {
      console.error('[frameMuse:ext] Failed to read extension registry:', error);
    }
  }

  private async saveRegistry(): Promise<void> {
    await fs.mkdir(this.getExtensionsRoot(), { recursive: true });
    const list = Array.from(this.records.values());
    await fs.writeFile(this.getRegistryPath(), JSON.stringify(list, null, 2), 'utf8');
  }

  attachSession(rawPartition: string, targetSession: Session): ElectronChromeExtensions | null {
    const partition = sanitizePartition(rawPartition);
    if (isIncognitoPartition(partition)) {
      return null;
    }
    const existing = this.instances.get(partition);
    if (existing) {
      return existing;
    }

    this.sessions.set(partition, targetSession);
    this.ensureCrxProtocol(targetSession);

    const ext = new ElectronChromeExtensions({
      license: 'GPL-3.0',
      session: targetSession,
      createTab: async (details) => this.handleCreateTab(partition, details),
      selectTab: (tabWc) => {
        this.activeTabByPartition.set(partition, tabWc.id);
        if (this.suppressSelectEmit) {
          return;
        }
        this.host.emitToMain<ExtensionTabCommandEvent>('fm:extension-tab-command', {
          type: 'select',
          webContentsId: tabWc.id,
        });
      },
      removeTab: (tabWc) => {
        this.host.emitToMain<ExtensionTabCommandEvent>('fm:extension-tab-command', {
          type: 'remove',
          webContentsId: tabWc.id,
        });
      },
      pinTab: (tabWc, _win, pinned) => {
        this.host.emitToMain<ExtensionTabCommandEvent>('fm:extension-tab-command', {
          type: pinned ? 'pin' : 'unpin',
          webContentsId: tabWc.id,
        });
      },
      updateTabGroup: ({ group, tabIds, removed }) => {
        this.host.emitToMain<ExtensionTabGroupEvent>('fm:extension-tab-group', {
          groupId: group.id,
          title: group.title ?? '',
          color: group.color ?? 'blue',
          collapsed: Boolean(group.collapsed),
          webContentsIds: tabIds,
          removed,
        });
      },
      openSidePanel: async ({ extension, path: panelPath }) => {
        const record = this.records.get(extension.id);
        const normalizedPath = panelPath.replace(/^\/+/, '');
        this.host.emitToMain<ExtensionSidePanelEvent>('fm:extension-side-panel', {
          action: 'open',
          extensionId: extension.id,
          name: record?.name || extension.name,
          iconDataUrl: record?.iconDataUrl,
          url: `chrome-extension://${extension.id}/${normalizedPath}`,
          partition,
        });
      },
      closeSidePanel: async ({ extension }) => {
        this.host.emitToMain<ExtensionSidePanelEvent>('fm:extension-side-panel', {
          action: 'close',
          extensionId: extension.id,
          partition,
        });
      },
      createWindow: async (details) => this.handleCreateWindow(partition, details),
      removeWindow: (win) => {
        const mainWindow = this.host.getMainWindow();
        if (win !== mainWindow && !win.isDestroyed()) {
          win.close();
        }
      },
      requestPermissions: async (extension, permissions) => {
        const mainWindow = this.host.getMainWindow();
        const permList = [
          ...(permissions.permissions ?? []),
          ...(permissions.origins ?? []),
        ].join(', ');
        const res = await dialog.showMessageBox(mainWindow ?? undefined as unknown as BrowserWindow, {
          type: 'question',
          title: 'Izin Ekstensi',
          message: `Izinkan ekstensi "${extension.name}" mengakses izin tambahan?`,
          detail: permList || 'Izin opsional ekstensi',
          buttons: ['Izinkan', 'Tolak'],
          defaultId: 0,
          cancelId: 1,
        });
        return res.response === 0;
      },
      getExtensionInstallType: (extension) => {
        const record = this.records.get(extension.id);
        if (!record) return 'development';
        return record.source === 'unpacked' ? 'development' : 'normal';
      },
      setExtensionEnabled: async ({ id, enabled }) => {
        await this.toggleExtension(id, enabled);
      },
      uninstallExtension: async (extension) => {
        await this.removeExtension(extension.id);
      },
      getProtectedOrigins: () => ['framemuse://home', 'framemuse://settings'],
    });

    this.instances.set(partition, ext);
    this.wireWebRequestBridge(partition, targetSession, ext);

    // Load all enabled extensions asynchronously into this newly configured partition.
    void this.loadEnabledExtensionsIntoSession(partition, targetSession);

    return ext;
  }

  private wireWebRequestBridge(
    partition: string,
    targetSession: Session,
    ext: ElectronChromeExtensions
  ): void {
    targetSession.webRequest.onBeforeRequest((details, callback) => {
      const localOrigin = this.host.getLocalFrameOrigin();
      const isLocalOrExtension =
        details.url.startsWith('chrome-extension://') ||
        details.url.startsWith('crx://') ||
        (localOrigin ? details.url.startsWith(localOrigin) : false);

      if (
        !isLocalOrExtension &&
        this.host.isAdBlockEnabled() &&
        details.resourceType !== 'mainFrame' &&
        isTrackerUrl(details.url)
      ) {
        this.host.incrementBlockedCount(partition);
        callback({ cancel: true });
        return;
      }

      ext
        .notifyWebRequestOnBeforeRequest(details)
        .then((result) => {
          if (result?.cancel) {
            callback({ cancel: true });
          } else if (result?.redirectURL || result?.redirectUrl) {
            callback({ redirectURL: result.redirectURL ?? result.redirectUrl });
          } else {
            callback({ cancel: false });
          }
        })
        .catch(() => callback({ cancel: false }));
    });

    targetSession.webRequest.onBeforeSendHeaders((details, callback) => {
      ext
        .notifyWebRequestOnBeforeSendHeaders(details)
        .then((result) => {
          callback({ requestHeaders: result?.requestHeaders ?? details.requestHeaders });
        })
        .catch(() => callback({ requestHeaders: details.requestHeaders }));
    });

    targetSession.webRequest.onSendHeaders((details) => {
      void ext.notifyWebRequestOnSendHeaders(details).catch(() => undefined);
    });

    targetSession.webRequest.onHeadersReceived((details, callback) => {
      ext
        .notifyWebRequestOnHeadersReceived(details)
        .then((result) => {
          callback({ responseHeaders: result?.responseHeaders ?? details.responseHeaders });
        })
        .catch(() => callback({ responseHeaders: details.responseHeaders }));
    });

    targetSession.webRequest.onBeforeRedirect((details) => {
      void ext.notifyWebRequestOnBeforeRedirect(details).catch(() => undefined);
    });

    targetSession.webRequest.onResponseStarted((details) => {
      void ext.notifyWebRequestOnResponseStarted(details).catch(() => undefined);
    });

    targetSession.webRequest.onCompleted((details) => {
      void ext.notifyWebRequestOnCompleted(details).catch(() => undefined);
    });

    targetSession.webRequest.onErrorOccurred((details) => {
      void ext.notifyWebRequestOnErrorOccurred(details).catch(() => undefined);
    });
  }

  private async handleCreateTab(
    partition: string,
    details: { url?: string; active?: boolean; pinned?: boolean }
  ): Promise<[WebContents, BrowserWindow]> {
    const mainWindow = this.host.getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed()) {
      throw new Error('Jendela utama frameMuse belum siap.');
    }

    const requestId = `ext-tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const targetUrl = details.url || 'about:blank';

    return new Promise<[WebContents, BrowserWindow]>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingTabs.delete(requestId);
        reject(new Error('Timeout menunggu tab baru dari renderer.'));
      }, 10000);

      this.pendingTabs.set(requestId, { resolve, reject, timer, partition });
      this.host.emitToMain<ExtensionCreateTabEvent>('fm:extension-create-tab', {
        requestId,
        url: targetUrl,
        active: details.active !== false,
        pinned: Boolean(details.pinned),
        partition,
      });
    });
  }

  resolveCreatedTab(requestId: string, webContentsId: number): void {
    const pending = this.pendingTabs.get(requestId);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timer);
    this.pendingTabs.delete(requestId);

    const wc = webContents.fromId(webContentsId);
    const mainWindow = this.host.getMainWindow();
    if (!wc || wc.isDestroyed() || !mainWindow || mainWindow.isDestroyed()) {
      pending.reject(new Error('WebContents tab tidak ditemukan.'));
      return;
    }

    this.registerTabWebContents(pending.partition, wc, mainWindow);
    pending.resolve([wc, mainWindow]);
  }

  private async handleCreateWindow(
    partition: string,
    details: { url?: string | string[]; width?: number; height?: number; focused?: boolean }
  ): Promise<[WebContents, BrowserWindow]> {
    const ext = this.instances.get(partition);
    const urls = Array.isArray(details.url)
      ? details.url
      : details.url
      ? [details.url]
      : ['about:blank'];

    const popupWin = new BrowserWindow({
      width: details.width ?? 980,
      height: details.height ?? 720,
      show: details.focused !== false,
      autoHideMenuBar: true,
      webPreferences: {
        partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    if (ext) {
      ext.addTab(popupWin.webContents, popupWin);
    }
    void popupWin.loadURL(urls[0] || 'about:blank');
    return [popupWin.webContents, popupWin];
  }

  registerTabWebContents(
    rawPartition: string,
    wc: WebContents,
    ownerWindow: BrowserWindow
  ): void {
    const partition = sanitizePartition(rawPartition);
    const ext = this.instances.get(partition);
    if (!ext || wc.isDestroyed()) {
      return;
    }

    let tracked = this.trackedTabsByPartition.get(partition);
    if (!tracked) {
      tracked = new Set<number>();
      this.trackedTabsByPartition.set(partition, tracked);
    }
    if (tracked.has(wc.id)) {
      return;
    }

    tracked.add(wc.id);
    try {
      ext.addTab(wc, ownerWindow);
      if (!this.activeTabByPartition.has(partition)) {
        this.activeTabByPartition.set(partition, wc.id);
        this.suppressSelectEmit = true;
        try {
          ext.focusTab(wc, ownerWindow);
        } finally {
          this.suppressSelectEmit = false;
        }
      }
    } catch (error) {
      console.error('[frameMuse:ext] Failed to register tab:', error);
    }

    // Wire native context menu so extensions (like Muse from Meta) show their menu items.
    wc.on('context-menu', (_event, params) => {
      try {
        const extItems = ext.getContextMenuItems(wc, params);
        const menu = new Menu();
        if (params.selectionText) {
          menu.append(
            new MenuItem({
              role: 'copy',
              label: 'Salin',
            })
          );
        }
        if (params.isEditable) {
          menu.append(
            new MenuItem({
              role: 'paste',
              label: 'Tempel',
            })
          );
        }
        if (extItems.length > 0) {
          if (menu.items.length > 0) {
            menu.append(new MenuItem({ type: 'separator' }));
          }
          for (const item of extItems) {
            menu.append(item);
          }
        }
        if (menu.items.length > 0) {
          menu.popup({ window: ownerWindow });
        }
      } catch {
        // Ignore context-menu failures on destroyed guests.
      }
    });

    wc.once('destroyed', () => {
      tracked?.delete(wc.id);
      if (this.activeTabByPartition.get(partition) === wc.id) {
        this.activeTabByPartition.delete(partition);
      }
    });
  }

  syncActiveTab(rawPartition: string, webContentsId: number): void {
    const partition = sanitizePartition(rawPartition);
    const ext = this.instances.get(partition);
    const mainWindow = this.host.getMainWindow();
    const wc = webContents.fromId(webContentsId);
    if (!ext || !mainWindow || mainWindow.isDestroyed() || !wc || wc.isDestroyed()) {
      return;
    }
    this.registerTabWebContents(partition, wc, mainWindow);
    this.activeTabByPartition.set(partition, wc.id);
    this.suppressSelectEmit = true;
    try {
      ext.focusTab(wc, mainWindow);
    } catch {
      // Ignore if session differs or guest is closing.
    } finally {
      this.suppressSelectEmit = false;
    }
  }

  isLoadedExtensionUrl(rawUrl: string, rawPartition?: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'chrome-extension:') {
        return false;
      }
      const extId = parsed.hostname.toLowerCase();
      if (!this.records.has(extId)) {
        return false;
      }
      if (!rawPartition) {
        return true;
      }
      const partition = sanitizePartition(rawPartition);
      const loaded = this.loadedPartitions.get(extId);
      return Boolean(loaded?.has(partition) || this.records.get(extId)?.enabled);
    } catch {
      return false;
    }
  }

  private async loadExtensionIntoSession(
    record: StoredExtensionRecord,
    partition: string,
    targetSession: Session
  ): Promise<boolean> {
    if (!existsSync(path.join(record.installPath, 'manifest.json'))) {
      this.loadErrors.set(record.id, 'Folder ekstensi tidak lagi ditemukan di disk.');
      return false;
    }
    try {
      const extApi = targetSession.extensions;
      const existing = extApi.getExtension(record.id);
      if (!existing) {
        await extApi.loadExtension(record.installPath, { allowFileAccess: false });
      }
      let set = this.loadedPartitions.get(record.id);
      if (!set) {
        set = new Set<string>();
        this.loadedPartitions.set(record.id, set);
      }
      set.add(partition);
      this.loadErrors.delete(record.id);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.loadErrors.set(record.id, msg);
      console.error(`[frameMuse:ext] Failed to load ${record.name} (${record.id}) in ${partition}:`, msg);
      return false;
    }
  }

  private async unloadExtensionFromAllSessions(extensionId: string): Promise<void> {
    for (const [partition, targetSession] of this.sessions.entries()) {
      try {
        if (targetSession.extensions.getExtension(extensionId)) {
          targetSession.extensions.removeExtension(extensionId);
        }
      } catch {
        // Ignore already unloaded.
      }
      this.loadedPartitions.get(extensionId)?.delete(partition);
    }
  }

  private async loadEnabledExtensionsIntoSession(
    partition: string,
    targetSession: Session
  ): Promise<void> {
    for (const record of this.records.values()) {
      if (record.enabled) {
        await this.loadExtensionIntoSession(record, partition, targetSession);
      }
    }
    this.emitExtensionsList();
  }

  private async loadAllEnabledExtensionsIntoAttachedSessions(): Promise<void> {
    for (const [partition, targetSession] of this.sessions.entries()) {
      for (const record of this.records.values()) {
        if (record.enabled) {
          await this.loadExtensionIntoSession(record, partition, targetSession);
        }
      }
    }
    this.emitExtensionsList();
  }

  listExtensions(): InstalledExtensionInfo[] {
    return Array.from(this.records.values())
      .sort((a, b) => b.installedAt - a.installedAt)
      .map((rec) => ({
        ...rec,
        loadedPartitions: Array.from(this.loadedPartitions.get(rec.id) ?? []),
        lastError: this.loadErrors.get(rec.id),
      }));
  }

  private emitExtensionsList(): void {
    this.host.emitToMain<InstalledExtensionInfo[]>('fm:extensions-updated', this.listExtensions());
  }

  async installFromWebStore(
    urlOrId: string
  ): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
    try {
      const extId = extractChromeExtensionId(urlOrId);
      if (!extId) {
        return {
          ok: false,
          error:
            'Tautan atau ID Chrome Web Store tidak valid. Contoh: https://chromewebstore.google.com/detail/jnakhhjmpmoohbjgfccbccfoifnmbdjd',
        };
      }

      const crxBuffer = await downloadChromeWebStoreCrx(extId, process.versions.chrome);
      const unpacked = await unpackExtensionArchive(crxBuffer, this.getStoreDir(), extId);

      // Remove existing loaded version first if reinstalling/updating.
      await this.unloadExtensionFromAllSessions(unpacked.extensionId);

      const record: StoredExtensionRecord = {
        id: unpacked.extensionId,
        name: unpacked.manifest.name,
        description: unpacked.manifest.description,
        version: unpacked.manifest.version,
        manifestVersion: unpacked.manifest.manifestVersion,
        enabled: true,
        source: 'webstore',
        installPath: unpacked.installDir,
        storeUrl: `https://chromewebstore.google.com/detail/${unpacked.extensionId}`,
        homepageUrl: unpacked.manifest.homepageUrl,
        iconDataUrl: unpacked.manifest.iconDataUrl,
        hasSidePanel: unpacked.manifest.hasSidePanel,
        sidePanelPath: unpacked.manifest.sidePanelPath,
        hasPopup: unpacked.manifest.hasPopup,
        popupPath: unpacked.manifest.popupPath,
        optionsPage: unpacked.manifest.optionsPage,
        installedAt: Date.now(),
      };

      this.records.set(record.id, record);
      await this.saveRegistry();

      for (const [partition, targetSession] of this.sessions.entries()) {
        await this.loadExtensionIntoSession(record, partition, targetSession);
      }

      this.emitExtensionsList();
      const info = this.listExtensions().find((e) => e.id === record.id);
      if (info?.lastError && info.loadedPartitions.length === 0) {
        return { ok: false, extension: info, error: info.lastError };
      }
      return { ok: true, extension: info };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal memasang ekstensi dari Chrome Web Store.',
      };
    }
  }

  async installFromArchiveFile(): Promise<{
    ok: boolean;
    canceled?: boolean;
    extension?: InstalledExtensionInfo;
    error?: string;
  }> {
    const mainWindow = this.host.getMainWindow();
    const picked = await dialog.showOpenDialog(mainWindow ?? undefined as unknown as BrowserWindow, {
      title: 'Pilih Paket Ekstensi Chrome (.crx atau .zip)',
      properties: ['openFile'],
      filters: [{ name: 'Ekstensi Chrome', extensions: ['crx', 'zip'] }],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    try {
      const buffer = await fs.readFile(picked.filePaths[0]);
      const unpacked = await unpackExtensionArchive(buffer, this.getStoreDir());
      await this.unloadExtensionFromAllSessions(unpacked.extensionId);

      const record: StoredExtensionRecord = {
        id: unpacked.extensionId,
        name: unpacked.manifest.name,
        description: unpacked.manifest.description,
        version: unpacked.manifest.version,
        manifestVersion: unpacked.manifest.manifestVersion,
        enabled: true,
        source: 'crx',
        installPath: unpacked.installDir,
        homepageUrl: unpacked.manifest.homepageUrl,
        iconDataUrl: unpacked.manifest.iconDataUrl,
        hasSidePanel: unpacked.manifest.hasSidePanel,
        sidePanelPath: unpacked.manifest.sidePanelPath,
        hasPopup: unpacked.manifest.hasPopup,
        popupPath: unpacked.manifest.popupPath,
        optionsPage: unpacked.manifest.optionsPage,
        installedAt: Date.now(),
      };

      this.records.set(record.id, record);
      await this.saveRegistry();

      for (const [partition, targetSession] of this.sessions.entries()) {
        await this.loadExtensionIntoSession(record, partition, targetSession);
      }

      this.emitExtensionsList();
      const info = this.listExtensions().find((e) => e.id === record.id);
      return { ok: true, extension: info };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mengekstrak paket ekstensi.',
      };
    }
  }

  async installUnpackedFolder(): Promise<{
    ok: boolean;
    canceled?: boolean;
    extension?: InstalledExtensionInfo;
    error?: string;
  }> {
    const mainWindow = this.host.getMainWindow();
    const picked = await dialog.showOpenDialog(mainWindow ?? undefined as unknown as BrowserWindow, {
      title: 'Pilih Folder Ekstensi Chrome (berisi manifest.json)',
      properties: ['openDirectory'],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    const folderPath = picked.filePaths[0];
    if (!existsSync(path.join(folderPath, 'manifest.json'))) {
      return {
        ok: false,
        error: 'Folder yang dipilih tidak mengandung berkas manifest.json.',
      };
    }

    try {
      const manifest = await readExtensionManifestInfo(folderPath);
      const firstSession = this.sessions.values().next().value;
      if (!firstSession) {
        return { ok: false, error: 'Sesi browser belum siap.' };
      }
      const loaded = await firstSession.extensions.loadExtension(folderPath, {
        allowFileAccess: false,
      });

      const record: StoredExtensionRecord = {
        id: loaded.id,
        name: manifest.name || loaded.name,
        description: manifest.description,
        version: manifest.version || loaded.version,
        manifestVersion: manifest.manifestVersion,
        enabled: true,
        source: 'unpacked',
        installPath: folderPath,
        homepageUrl: manifest.homepageUrl,
        iconDataUrl: manifest.iconDataUrl,
        hasSidePanel: manifest.hasSidePanel,
        sidePanelPath: manifest.sidePanelPath,
        hasPopup: manifest.hasPopup,
        popupPath: manifest.popupPath,
        optionsPage: manifest.optionsPage,
        installedAt: Date.now(),
      };

      this.records.set(record.id, record);
      await this.saveRegistry();

      for (const [partition, targetSession] of this.sessions.entries()) {
        await this.loadExtensionIntoSession(record, partition, targetSession);
      }

      this.emitExtensionsList();
      const info = this.listExtensions().find((e) => e.id === record.id);
      return { ok: true, extension: info };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal memuat folder ekstensi unpacked.',
      };
    }
  }

  async toggleExtension(
    extensionId: string,
    enabled: boolean
  ): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
    const record = this.records.get(extensionId);
    if (!record) {
      return { ok: false, error: 'Ekstensi tidak ditemukan.' };
    }
    record.enabled = Boolean(enabled);
    await this.saveRegistry();

    if (record.enabled) {
      for (const [partition, targetSession] of this.sessions.entries()) {
        await this.loadExtensionIntoSession(record, partition, targetSession);
      }
    } else {
      await this.unloadExtensionFromAllSessions(extensionId);
      this.host.emitToMain<ExtensionSidePanelEvent>('fm:extension-side-panel', {
        action: 'close',
        extensionId,
        partition: 'persist:ws-default',
      });
    }

    this.emitExtensionsList();
    return {
      ok: true,
      extension: this.listExtensions().find((e) => e.id === extensionId),
    };
  }

  async reloadExtension(
    extensionId: string
  ): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
    const record = this.records.get(extensionId);
    if (!record) {
      return { ok: false, error: 'Ekstensi tidak ditemukan.' };
    }
    await this.unloadExtensionFromAllSessions(extensionId);
    if (record.enabled) {
      for (const [partition, targetSession] of this.sessions.entries()) {
        await this.loadExtensionIntoSession(record, partition, targetSession);
      }
    }
    this.emitExtensionsList();
    return {
      ok: true,
      extension: this.listExtensions().find((e) => e.id === extensionId),
    };
  }

  async removeExtension(extensionId: string): Promise<{ ok: boolean; error?: string }> {
    const record = this.records.get(extensionId);
    if (!record) {
      return { ok: false, error: 'Ekstensi tidak ditemukan.' };
    }

    await this.unloadExtensionFromAllSessions(extensionId);
    for (const ext of this.instances.values()) {
      await ext.clearExtensionSettings(extensionId).catch(() => undefined);
    }

    this.records.delete(extensionId);
    this.loadedPartitions.delete(extensionId);
    this.loadErrors.delete(extensionId);
    await this.saveRegistry();

    // Only delete files we unpacked into our own store directory (never delete external unpacked folders).
    if (record.source !== 'unpacked') {
      const storeRoot = path.resolve(this.getStoreDir());
      const extStoreFolder = path.resolve(storeRoot, extensionId);
      if (extStoreFolder.startsWith(storeRoot + path.sep)) {
        await fs.rm(extStoreFolder, { recursive: true, force: true }).catch(() => undefined);
      }
    }

    this.host.emitToMain<ExtensionSidePanelEvent>('fm:extension-side-panel', {
      action: 'close',
      extensionId,
      partition: 'persist:ws-default',
    });
    this.emitExtensionsList();
    return { ok: true };
  }

  private resolveActiveWebContents(partition: string, webContentsId?: number): WebContents | null {
    if (typeof webContentsId === 'number') {
      const direct = webContents.fromId(webContentsId);
      if (direct && !direct.isDestroyed()) {
        return direct;
      }
    }
    const storedId = this.activeTabByPartition.get(partition);
    if (typeof storedId === 'number') {
      const wc = webContents.fromId(storedId);
      if (wc && !wc.isDestroyed()) {
        return wc;
      }
    }
    const tracked = this.trackedTabsByPartition.get(partition);
    if (tracked) {
      for (const id of tracked) {
        const wc = webContents.fromId(id);
        if (wc && !wc.isDestroyed()) {
          return wc;
        }
      }
    }
    return null;
  }

  async openSidePanel(payload: {
    extensionId: string;
    partition: string;
    webContentsId?: number;
  }): Promise<{ ok: boolean; error?: string }> {
    const partition = sanitizePartition(payload.partition);
    const record = this.records.get(payload.extensionId);
    if (!record || !record.enabled) {
      return { ok: false, error: 'Ekstensi belum aktif.' };
    }

    const ext = this.instances.get(partition) ?? this.instances.get('persist:ws-default');
    const resolvedPartition = this.instances.has(partition) ? partition : 'persist:ws-default';
    const activeWc = this.resolveActiveWebContents(resolvedPartition, payload.webContentsId);

    let panelPath = record.sidePanelPath;
    if (ext) {
      const opts = ext.api.sidePanel.getResolvedOptions(payload.extensionId, activeWc?.id);
      if (opts.path) {
        panelPath = opts.path.replace(/^\/+/, '');
      }
    }
    if (!panelPath) {
      return { ok: false, error: 'Ekstensi ini tidak menyediakan Side Panel.' };
    }

    const mainWindow = this.host.getMainWindow();
    if (ext && activeWc && !activeWc.isDestroyed() && mainWindow && !mainWindow.isDestroyed()) {
      this.suppressSelectEmit = true;
      try {
        ext.focusTab(activeWc, mainWindow);
      } catch {
        // Ignore if session differs.
      } finally {
        this.suppressSelectEmit = false;
      }
    }

    this.host.emitToMain<ExtensionSidePanelEvent>('fm:extension-side-panel', {
      action: 'open',
      extensionId: record.id,
      name: record.name,
      iconDataUrl: record.iconDataUrl,
      url: `chrome-extension://${record.id}/${panelPath}`,
      partition: resolvedPartition,
    });

    if (ext && mainWindow && !mainWindow.isDestroyed()) {
      try {
        ext.api.sidePanel.panelOpened(record.id, {
          windowId: mainWindow.id,
          tabId: activeWc?.id,
          path: panelPath,
        });
      } catch {
        // Non-fatal if extension didn't register a sidePanel listener.
      }
    }
    return { ok: true };
  }

  triggerCommand(extensionId: string, commandName: string, rawPartition = 'persist:ws-default'): boolean {
    const partition = sanitizePartition(rawPartition);
    const ext = this.instances.get(partition) ?? this.instances.get('persist:ws-default');
    const record = this.records.get(extensionId);
    if (!ext || !record || !record.enabled) {
      return false;
    }
    const activeWc = this.resolveActiveWebContents(partition);
    const mainWindow = this.host.getMainWindow();
    if (activeWc && mainWindow && !mainWindow.isDestroyed()) {
      this.suppressSelectEmit = true;
      try {
        ext.focusTab(activeWc, mainWindow);
      } catch {
        // Ignore if guest is closing.
      } finally {
        this.suppressSelectEmit = false;
      }
    }
    const fired = ext.api.commands.execute(extensionId, commandName);
    if (record.hasSidePanel) {
      void this.openSidePanel({ extensionId, partition, webContentsId: activeWc?.id });
    }
    return fired || record.hasSidePanel;
  }

  closeSidePanel(payload: { extensionId: string; partition: string }): { ok: boolean } {
    const partition = sanitizePartition(payload.partition);
    const ext = this.instances.get(partition) ?? this.instances.get('persist:ws-default');
    const mainWindow = this.host.getMainWindow();
    if (ext && mainWindow && !mainWindow.isDestroyed()) {
      try {
        ext.api.sidePanel.panelClosed(payload.extensionId, {
          windowId: mainWindow.id,
          tabId: this.activeTabByPartition.get(partition),
        });
      } catch {
        // Ignore if not open in sidePanel store.
      }
    }
    return { ok: true };
  }

  async activateAction(payload: {
    extensionId: string;
    partition: string;
    webContentsId?: number;
    anchorRect?: AnchorRect;
  }): Promise<{ ok: boolean; opened?: 'side-panel' | 'popup' | 'clicked'; error?: string }> {
    const rawPartition = sanitizePartition(payload.partition);
    const partition = isIncognitoPartition(rawPartition) ? 'persist:ws-default' : rawPartition;
    const record = this.records.get(payload.extensionId);
    if (!record || !record.enabled) {
      return { ok: false, error: 'Ekstensi belum diaktifkan.' };
    }

    const targetSession = this.sessions.get(partition) ?? electronSession.fromPartition(partition);
    const ext = this.attachSession(partition, targetSession);
    if (!ext) {
      return { ok: false, error: 'Sesi tidak mendukung ekstensi.' };
    }

    await this.loadExtensionIntoSession(record, partition, targetSession);
    const activeWc = this.resolveActiveWebContents(partition, payload.webContentsId);
    const mainWindow = this.host.getMainWindow();

    // 1. Popup window if extension declares a default_popup
    if (record.hasPopup && record.popupPath && mainWindow && !mainWindow.isDestroyed()) {
      if (this.activePopupWindow && !this.activePopupWindow.isDestroyed()) {
        const same = this.activePopupExtensionId === record.id;
        this.activePopupWindow.close();
        this.activePopupWindow = null;
        this.activePopupExtensionId = null;
        if (same) {
          return { ok: true, opened: 'popup' };
        }
      }

      const winBounds = mainWindow.getContentBounds();
      const popupWidth = 380;
      const popupHeight = 520;
      const x = payload.anchorRect
        ? Math.max(
            winBounds.x + 8,
            Math.min(
              winBounds.x + Math.round(payload.anchorRect.x + payload.anchorRect.width - popupWidth),
              winBounds.x + winBounds.width - popupWidth - 8
            )
          )
        : winBounds.x + winBounds.width - popupWidth - 16;
      const y = payload.anchorRect
        ? winBounds.y + Math.round(payload.anchorRect.y + payload.anchorRect.height + 4)
        : winBounds.y + 88;

      const popup = new BrowserWindow({
        width: popupWidth,
        height: popupHeight,
        x,
        y,
        frame: false,
        resizable: true,
        parent: mainWindow,
        show: true,
        skipTaskbar: true,
        backgroundColor: '#ffffff',
        webPreferences: {
          partition,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      this.activePopupWindow = popup;
      this.activePopupExtensionId = record.id;
      popup.on('blur', () => {
        if (!popup.isDestroyed()) {
          popup.close();
        }
      });
      popup.on('closed', () => {
        if (this.activePopupWindow === popup) {
          this.activePopupWindow = null;
          this.activePopupExtensionId = null;
        }
      });

      void popup.loadURL(`chrome-extension://${record.id}/${record.popupPath}`);
      return { ok: true, opened: 'popup' };
    }

    // 2. Side Panel (e.g., Muse from Meta!)
    const panelBehavior = ext.api.sidePanel.getResolvedPanelBehavior(record.id);
    const panelOpts = ext.api.sidePanel.getResolvedOptions(record.id, activeWc?.id);
    if (record.hasSidePanel || panelBehavior.openPanelOnActionClick || panelOpts.path) {
      if (activeWc && mainWindow && !mainWindow.isDestroyed()) {
        try {
          ext.api.browserAction.triggerClicked(record.id, {
            id: activeWc.id,
            windowId: mainWindow.id,
            url: activeWc.getURL(),
            title: activeWc.getTitle(),
            active: true,
          });
        } catch {
          // Proceed to open side panel directly.
        }
      }
      await this.openSidePanel({
        extensionId: record.id,
        partition,
        webContentsId: activeWc?.id,
      });
      return { ok: true, opened: 'side-panel' };
    }

    // 3. Dispatch standard chrome.action.onClicked
    ext.api.browserAction.triggerClicked(
      record.id,
      activeWc && mainWindow && !mainWindow.isDestroyed()
        ? {
            id: activeWc.id,
            windowId: mainWindow.id,
            url: activeWc.getURL(),
            title: activeWc.getTitle(),
            active: true,
          }
        : undefined
    );
    return { ok: true, opened: 'clicked' };
  }

  openOptionsPage(payload: {
    extensionId: string;
    partition: string;
  }): { ok: boolean; url?: string; error?: string } {
    const record = this.records.get(payload.extensionId);
    if (!record || !record.optionsPage) {
      return { ok: false, error: 'Ekstensi ini tidak memiliki halaman pengaturan khusus.' };
    }
    const url = `chrome-extension://${record.id}/${record.optionsPage}`;
    return { ok: true, url };
  }
}
