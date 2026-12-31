import type { DownloadAction, WindowControlAction } from '../../electron/types';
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
  // In pure web mode, browser sandbox prohibits deleting third-party origin cookies directly.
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
