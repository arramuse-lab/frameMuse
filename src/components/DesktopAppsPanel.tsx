import { useCallback, useEffect, useState } from 'react';
import {
  AppWindow,
  FolderOpen,
  Loader2,
  Monitor,
  Pin,
  Play,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type { DesktopWindowInfo } from '../../electron/types';
import { useBrowserStore } from '../store/useBrowserStore';
import {
  fetchOpenDesktopWindows,
  isElectronRuntime,
  pickLocalExecutableFile,
} from '../utils/runtime';
import { buildDesktopAppUrl, isDesktopAppUrl, parseDesktopAppUrl } from '../utils/url';
import { AppIcon } from './AppIcon';

export function DesktopAppsPanel() {
  const pinnedApps = useBrowserStore((s) => s.pinnedApps);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const setActivePanel = useBrowserStore((s) => s.setActivePanel);
  const openDesktopAppTab = useBrowserStore((s) => s.openDesktopAppTab);
  const openAppModal = useBrowserStore((s) => s.openAppModal);
  const addPinnedApp = useBrowserStore((s) => s.addPinnedApp);
  const pushToast = useBrowserStore((s) => s.pushToast);

  const [windows, setWindows] = useState<DesktopWindowInfo[]>([]);
  const [loading, setLoading] = useState(false);

  const isElectron = isElectronRuntime();
  const savedDesktopApps = pinnedApps.filter(
    (app) => app.appType === 'desktop-app' || isDesktopAppUrl(app.url)
  );

  const refreshWindows = useCallback(async () => {
    if (!isElectron) {
      return;
    }
    setLoading(true);
    try {
      const list = await fetchOpenDesktopWindows(true);
      setWindows(list);
    } finally {
      setLoading(false);
    }
  }, [isElectron]);

  useEffect(() => {
    void refreshWindows();
  }, [refreshWindows]);

  const handlePickAndLaunch = async () => {
    const picked = await pickLocalExecutableFile();
    if (picked.canceled || !picked.ok || !picked.path) {
      return;
    }
    openDesktopAppTab({
      name: picked.name || 'Aplikasi Desktop',
      executablePath: picked.path,
      windowTitleHint: picked.name,
      mode: 'interactive',
      autoLaunch: true,
      workspaceId: activeWorkspaceId,
    });
    setActivePanel('none');
  };

  const handleAttachWindow = (win: DesktopWindowInfo) => {
    openDesktopAppTab({
      name: win.processName || win.title,
      executablePath: win.executablePath,
      windowTitleHint: win.title,
      hwnd: win.hwnd,
      sourceId: win.sourceId,
      mode: 'interactive',
      autoLaunch: false,
      workspaceId: activeWorkspaceId,
    });
    setActivePanel('none');
  };

  const handlePinWindow = (win: DesktopWindowInfo) => {
    const url = buildDesktopAppUrl({
      name: win.processName || win.title,
      executablePath: win.executablePath,
      windowTitleHint: win.title,
      mode: 'interactive',
      autoLaunch: Boolean(win.executablePath),
    });
    addPinnedApp({
      name: win.processName || win.title,
      url,
      icon: 'monitor',
      color: '#334155',
      folder: 'Desktop App',
      workspaceId: activeWorkspaceId,
      description: win.executablePath || win.title,
      appType: 'desktop-app',
      executablePath: win.executablePath,
      windowTitleHint: win.title,
      desktopMode: 'interactive',
      autoLaunch: Boolean(win.executablePath),
    });
  };

  const handleOpenSavedDesktopApp = (appId: string) => {
    const app = savedDesktopApps.find((a) => a.id === appId);
    if (!app) return;
    const parsed = parseDesktopAppUrl(app.url);
    openDesktopAppTab({
      name: app.name,
      executablePath: app.executablePath ?? parsed?.executablePath,
      args: app.launchArgs ?? parsed?.args,
      windowTitleHint: app.windowTitleHint ?? parsed?.windowTitleHint ?? app.name,
      mode: app.desktopMode ?? parsed?.mode ?? 'interactive',
      autoLaunch: app.autoLaunch ?? parsed?.autoLaunch ?? true,
      workspaceId: app.workspaceId,
    });
    setActivePanel('none');
  };

  return (
    <aside
      aria-label="Panel Aplikasi Desktop dan Jendela Lokal"
      className="fm-enter flex h-full w-full max-w-[390px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Monitor className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-[14px] font-semibold text-[var(--fg-primary)]">
            Aplikasi Desktop & Lokal
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setActivePanel('none')}
          aria-label="Tutup panel aplikasi desktop"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="fm-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {!isElectron ? (
          <div className="rounded-[9px] border border-[var(--border-strong)] bg-[var(--warning-bg)] p-3 text-[12px] leading-[1.55] text-[var(--warning)]">
            Membingkai jendela desktop aktif dan menjalankan berkas aplikasi lokal (seperti{' '}
            <code className="font-mono text-[11px]">vMix64.exe</code>) berjalan di aplikasi desktop Electron.
          </div>
        ) : null}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!isElectron}
            onClick={() => void handlePickAndLaunch()}
            className="fm-transition fm-pressable flex items-center justify-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3 py-2 text-[12px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Jalankan .EXE / App
          </button>
          <button
            type="button"
            onClick={() => {
              setActivePanel('none');
              openAppModal(null);
            }}
            className="fm-transition flex items-center justify-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Simpan ke Dock
          </button>
        </div>

        {/* Saved Desktop Apps */}
        {savedDesktopApps.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
              Aplikasi Desktop Tersimpan ({savedDesktopApps.length})
            </h3>
            <ul className="flex flex-col gap-1.5">
              {savedDesktopApps.map((app) => (
                <li key={app.id}>
                  <button
                    type="button"
                    onClick={() => handleOpenSavedDesktopApp(app.id)}
                    className="fm-transition flex w-full items-center gap-2.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-white"
                      style={{ backgroundColor: app.color }}
                    >
                      <AppIcon name={app.icon} className="w-3.5 h-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-[var(--fg-primary)]">
                        {app.name}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-[var(--fg-muted)]">
                        {app.executablePath || app.description || 'Aplikasi Desktop'}
                      </span>
                    </span>
                    <Play className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Running Desktop Windows */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
              Jendela Desktop Terbuka ({windows.length})
            </h3>
            <button
              type="button"
              disabled={!isElectron || loading}
              onClick={() => void refreshWindows()}
              className="fm-transition inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              Segarkan
            </button>
          </div>

          {windows.length === 0 ? (
            <div className="rounded-[9px] border border-dashed border-[var(--border-strong)] p-4 text-center text-[12px] text-[var(--fg-muted)]">
              {isElectron
                ? loading
                  ? 'Memindai jendela aplikasi yang sedang terbuka...'
                  : 'Tidak ada jendela aplikasi lain yang terdeteksi. Jalankan aplikasi lalu klik Segarkan.'
                : 'Daftar jendela desktop aktif tersedia di versi Electron Desktop.'}
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {windows.map((win) => (
                <li
                  key={`${win.hwnd}-${win.id}`}
                  className="overflow-hidden rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  {win.thumbnailDataUrl ? (
                    <button
                      type="button"
                      onClick={() => handleAttachWindow(win)}
                      className="block w-full bg-black/80"
                    >
                      <img
                        src={win.thumbnailDataUrl}
                        alt={win.title}
                        className="h-[112px] w-full object-contain"
                      />
                    </button>
                  ) : null}

                  <div className="p-2.5">
                    <div className="flex items-start gap-2">
                      {win.appIconDataUrl ? (
                        <img
                          src={win.appIconDataUrl}
                          alt=""
                          className="mt-0.5 h-4 w-4 shrink-0 rounded-[3px]"
                        />
                      ) : (
                        <AppWindow className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-[var(--fg-primary)]">
                          {win.title}
                        </p>
                        <p className="truncate font-mono text-[10px] text-[var(--fg-muted)]">
                          {win.processName}
                          {win.pid ? ` · PID ${win.pid}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAttachWindow(win)}
                        className="fm-transition fm-pressable flex-1 rounded-[6px] bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-fg)]"
                      >
                        Buka di Frame Tab
                      </button>
                      <button
                        type="button"
                        title="Sematkan ke Dock Sidebar"
                        onClick={() => {
                          handlePinWindow(win);
                          pushToast(`"${win.processName || win.title}" disematkan ke Dock.`, 'success');
                        }}
                        className="fm-transition inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <Pin className="w-3 h-3" />
                        Dock
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
