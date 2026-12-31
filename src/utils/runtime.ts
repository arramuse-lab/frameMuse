import type {
  AnchorRect,
  DesktopAppLaunchConfig,
  DesktopAppSessionInfo,
  DesktopWindowAction,
  DesktopWindowInfo,
  DownloadAction,
  InstalledExtensionInfo,
  WindowBounds,
  WindowControlAction,
} from '../../electron/types';
import { canOpenExternally } from './url';

export const MOBILE_USER_AGENT_STRING =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.frameMuse);
}

export async function openExternalUrl(rawUrl: string): Promise<{ ok: boolean; error?: string }> {
  if (!canOpenExternally(rawUrl)) {
    return { ok: false, error: 'Hanya tautan HTTP/HTTPS yang dapat dibuka secara eksternal.' };
  }
  if (window.frameMuse) {
    return window.frameMuse.openExternal(rawUrl);
  }
  window.open(rawUrl, '_blank', 'noopener,noreferrer');
  return { ok: true };
}

export async function setElectronAdBlock(enabled: boolean): Promise<void> {
  if (window.frameMuse) {
    await window.frameMuse.setAdBlockEnabled(enabled);
  }
}

export async function clearSiteStorage(
  partition: string,
  origin?: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.frameMuse) {
    return window.frameMuse.clearSiteData({ partition, origin });
  }
  return {
    ok: true,
    error: 'Pada mode Web, cache & cookies situs eksternal dikelola oleh browser utama Anda.',
  };
}

export async function clearPartitionStorage(
  partition: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.frameMuse) {
    return window.frameMuse.clearPartitionData(partition);
  }
  return { ok: true };
}

export async function runDownloadAction(
  id: string,
  action: DownloadAction,
  savePath?: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.frameMuse) {
    return window.frameMuse.downloadAction(id, action, savePath);
  }
  return { ok: false, error: 'Aksi file unduhan tersedia pada aplikasi desktop Electron.' };
}

export async function runWindowControl(action: WindowControlAction): Promise<void> {
  if (window.frameMuse) {
    await window.frameMuse.windowControl(action);
  }
}

// ── Chrome Extension Helpers ─────────────────────────────────────────────────

export async function fetchInstalledExtensions(): Promise<InstalledExtensionInfo[]> {
  if (!window.frameMuse) {
    return [];
  }
  return window.frameMuse.listExtensions();
}

export async function installExtensionByWebStore(
  urlOrId: string
): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Instalasi ekstensi Chrome Web Store tersedia pada aplikasi desktop Electron frameMuse.',
    };
  }
  return window.frameMuse.installExtensionFromWebStore(urlOrId);
}

export async function installExtensionArchiveFile(): Promise<{
  ok: boolean;
  canceled?: boolean;
  extension?: InstalledExtensionInfo;
  error?: string;
}> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Instalasi paket .CRX/.ZIP tersedia pada aplikasi desktop Electron frameMuse.',
    };
  }
  return window.frameMuse.installExtensionFromFile();
}

export async function installExtensionUnpackedFolder(): Promise<{
  ok: boolean;
  canceled?: boolean;
  extension?: InstalledExtensionInfo;
  error?: string;
}> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Memuat folder ekstensi unpacked tersedia pada aplikasi desktop Electron frameMuse.',
    };
  }
  return window.frameMuse.installExtensionUnpacked();
}

export async function setExtensionEnabled(
  extensionId: string,
  enabled: boolean
): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.toggleExtension(extensionId, enabled);
}

export async function uninstallExtensionById(
  extensionId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.removeExtension(extensionId);
}

export async function reloadExtensionById(
  extensionId: string
): Promise<{ ok: boolean; extension?: InstalledExtensionInfo; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.reloadExtension(extensionId);
}

export async function triggerExtensionAction(payload: {
  extensionId: string;
  partition: string;
  webContentsId?: number;
  anchorRect?: AnchorRect;
}): Promise<{ ok: boolean; opened?: 'side-panel' | 'popup' | 'clicked'; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Ekstensi Chrome hanya dapat dijalankan pada mode Desktop Electron.' };
  }
  return window.frameMuse.activateExtensionAction(payload);
}

export async function openExtensionSidePanelView(payload: {
  extensionId: string;
  partition: string;
  webContentsId?: number;
}): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Side Panel ekstensi tersedia pada mode Desktop Electron.' };
  }
  return window.frameMuse.openExtensionSidePanel(payload);
}

export async function notifyExtensionSidePanelClosed(payload: {
  extensionId: string;
  partition: string;
}): Promise<void> {
  if (window.frameMuse) {
    await window.frameMuse.closeExtensionSidePanel(payload);
  }
}

export async function getExtensionOptionsUrl(payload: {
  extensionId: string;
  partition: string;
}): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.openExtensionOptions(payload);
}

export function syncActiveExtensionTab(partition: string, webContentsId: number): void {
  if (window.frameMuse) {
    void window.frameMuse.syncActiveTabForExtensions({ partition, webContentsId });
  }
}

export function resolveExtensionNewTab(requestId: string, webContentsId: number): void {
  if (window.frameMuse) {
    void window.frameMuse.resolveExtensionCreatedTab({ requestId, webContentsId });
  }
}

// ── Desktop / Local App Helpers ──────────────────────────────────────────────

export async function pickLocalExecutableFile(): Promise<{
  ok: boolean;
  canceled?: boolean;
  path?: string;
  name?: string;
}> {
  if (!window.frameMuse) {
    return { ok: false, canceled: true };
  }
  return window.frameMuse.pickLocalExecutable();
}

export async function fetchOpenDesktopWindows(
  includeThumbnails = true
): Promise<DesktopWindowInfo[]> {
  if (!window.frameMuse) {
    return [];
  }
  return window.frameMuse.listDesktopWindows({ includeThumbnails });
}

export async function startDesktopAppSession(
  config: DesktopAppLaunchConfig
): Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }> {
  if (!window.frameMuse) {
    return {
      ok: false,
      error: 'Menjalankan dan membingkai aplikasi desktop lokal memerlukan versi Desktop Electron.',
    };
  }
  return window.frameMuse.createDesktopAppSession(config);
}

export async function launchDesktopSession(
  sessionId: string,
  override?: Partial<DesktopAppLaunchConfig>
): Promise<{ ok: boolean; session?: DesktopAppSessionInfo; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.launchDesktopAppInSession(sessionId, override);
}

export async function controlDesktopWindow(
  sessionId: string,
  action: DesktopWindowAction
): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.controlDesktopSessionWindow(sessionId, action);
}

export async function dockDesktopSessionToRect(
  sessionId: string,
  bounds: WindowBounds | null
): Promise<{ ok: boolean; error?: string }> {
  if (!window.frameMuse) {
    return { ok: false, error: 'Memerlukan runtime Electron.' };
  }
  return window.frameMuse.dockDesktopSession(sessionId, bounds);
}

export function undockAllDesktopWindows(): void {
  if (window.frameMuse) {
    void window.frameMuse.undockAllDesktopSessions();
  }
}

export function disposeDesktopSession(sessionId: string): void {
  if (window.frameMuse) {
    void window.frameMuse.disposeDesktopAppSession(sessionId);
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) {
    return 'Baru saja';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin} mnt lalu`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return `${diffHr} jam lalu`;
  }
  return new Date(timestamp).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: diffHr > 24 * 300 ? 'numeric' : undefined,
  });
}
