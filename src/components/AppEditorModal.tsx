import { useEffect, useState } from 'react';
import { AppWindow, FolderOpen, Globe, Loader2, Monitor, RefreshCw, X } from 'lucide-react';
import type { DesktopAppViewMode, DesktopWindowInfo } from '../../electron/types';
import { useBrowserStore } from '../store/useBrowserStore';
import type { AppIconKey } from '../types/browser';
import {
  fetchOpenDesktopWindows,
  isElectronRuntime,
  pickLocalExecutableFile,
} from '../utils/runtime';
import {
  buildDesktopAppUrl,
  deriveAppNameFromPath,
  isDesktopAppUrl,
  looksLikeLocalExecutablePath,
  parseDesktopAppUrl,
  parseOmniboxInput,
} from '../utils/url';
import { APP_ICON_OPTIONS, AppIcon } from './AppIcon';

const APP_COLORS = ['#1d4ed8', '#0f766e', '#b45309', '#334155', '#9f1239', '#166534'];

type ModalMode = 'web' | 'desktop' | 'window';

export function AppEditorModal() {
  const isOpen = useBrowserStore((s) => s.appModalOpen);
  const editingAppId = useBrowserStore((s) => s.editingAppId);
  const pinnedApps = useBrowserStore((s) => s.pinnedApps);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const searchEngine = useBrowserStore((s) => s.settings.searchEngine);

  const closeAppModal = useBrowserStore((s) => s.closeAppModal);
  const addPinnedApp = useBrowserStore((s) => s.addPinnedApp);
  const updatePinnedApp = useBrowserStore((s) => s.updatePinnedApp);

  const existing = editingAppId ? pinnedApps.find((a) => a.id === editingAppId) ?? null : null;

  const [mode, setMode] = useState<ModalMode>('web');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [executablePath, setExecutablePath] = useState('');
  const [launchArgs, setLaunchArgs] = useState('');
  const [windowTitleHint, setWindowTitleHint] = useState('');
  const [desktopMode, setDesktopMode] = useState<DesktopAppViewMode>('interactive');
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [folder, setFolder] = useState('Web App');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<AppIconKey>('globe');
  const [color, setColor] = useState(APP_COLORS[0]);
  const [workspaceId, setWorkspaceId] = useState(activeWorkspaceId);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openWindows, setOpenWindows] = useState<DesktopWindowInfo[]>([]);
  const [loadingWindows, setLoadingWindows] = useState(false);

  const isElectron = isElectronRuntime();

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (existing) {
      const existingDesktop =
        existing.appType === 'desktop-app' || isDesktopAppUrl(existing.url);
      const parsedDesktop = existingDesktop ? parseDesktopAppUrl(existing.url) : null;
      setMode(existingDesktop ? 'desktop' : 'web');
      setName(existing.name);
      setUrl(existingDesktop ? '' : existing.url);
      setExecutablePath(existing.executablePath ?? parsedDesktop?.executablePath ?? '');
      setLaunchArgs(existing.launchArgs ?? parsedDesktop?.args ?? '');
      setWindowTitleHint(existing.windowTitleHint ?? parsedDesktop?.windowTitleHint ?? '');
      setDesktopMode(existing.desktopMode ?? parsedDesktop?.mode ?? 'interactive');
      setAutoLaunch(existing.autoLaunch ?? parsedDesktop?.autoLaunch ?? true);
      setFolder(existing.folder);
      setDescription(existing.description ?? '');
      setIcon(existing.icon);
      setColor(existing.color);
      setWorkspaceId(existing.workspaceId);
    } else {
      setMode('web');
      setName('');
      setUrl('');
      setExecutablePath('');
      setLaunchArgs('');
      setWindowTitleHint('');
      setDesktopMode('interactive');
      setAutoLaunch(true);
      setFolder('Web App');
      setDescription('');
      setIcon('globe');
      setColor(APP_COLORS[0]);
      setWorkspaceId(activeWorkspaceId);
    }
    setErrorMsg(null);
  }, [isOpen, existing, activeWorkspaceId]);

  const loadRunningWindows = async () => {
    if (!isElectron) return;
    setLoadingWindows(true);
    try {
      const list = await fetchOpenDesktopWindows(false);
      setOpenWindows(list);
    } finally {
      setLoadingWindows(false);
    }
  };

  useEffect(() => {
    if (isOpen && mode === 'window' && isElectron) {
      void loadRunningWindows();
    }
  }, [isOpen, mode, isElectron]);

  if (!isOpen) {
    return null;
  }

  const switchToDesktopWithPath = (rawPath: string) => {
    const cleaned = rawPath.trim().replace(/^"(.*)"$/, '$1');
    setMode('desktop');
    setExecutablePath(cleaned);
    if (!name.trim()) {
      setName(deriveAppNameFromPath(cleaned));
    }
    if (!windowTitleHint.trim()) {
      setWindowTitleHint(deriveAppNameFromPath(cleaned));
    }
    if (folder === 'Web App' || folder === 'Umum') {
      setFolder('Desktop App');
    }
    if (icon === 'globe') {
      setIcon('monitor');
    }
    setErrorMsg(null);
  };

  const handleBrowseExecutable = async () => {
    const picked = await pickLocalExecutableFile();
    if (picked.canceled || !picked.ok || !picked.path) {
      return;
    }
    switchToDesktopWithPath(picked.path);
  };

  const handleSelectRunningWindow = (win: DesktopWindowInfo) => {
    setMode('desktop');
    setName(win.processName || win.title);
    setExecutablePath(win.executablePath ?? '');
    setWindowTitleHint(win.title);
    setAutoLaunch(Boolean(win.executablePath));
    setFolder('Desktop App');
    setIcon('monitor');
    setDescription(win.executablePath || `Jendela ${win.title}`);
    setErrorMsg(null);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Nama aplikasi wajib diisi.');
      return;
    }

    // Smart auto-detection: even if user pasted `C:\Program Files (x86)\vMix\vMix64.exe` into URL field
    const treatedAsDesktop =
      mode === 'desktop' || mode === 'window' || looksLikeLocalExecutablePath(url);

    if (treatedAsDesktop) {
      const targetExe = (mode === 'web' ? url : executablePath).trim().replace(/^"(.*)"$/, '$1');
      const targetHint = windowTitleHint.trim() || name.trim();
      if (!targetExe && !targetHint) {
        setErrorMsg('Masukkan path aplikasi lokal (.exe / binary) atau judul jendela desktop.');
        return;
      }
      const desktopUrl = buildDesktopAppUrl({
        name: name.trim(),
        executablePath: targetExe || undefined,
        args: launchArgs.trim() || undefined,
        windowTitleHint: targetHint,
        mode: desktopMode,
        autoLaunch,
      });

      const payload = {
        name: name.trim(),
        url: desktopUrl,
        folder: folder.trim() || 'Desktop App',
        description: description.trim() || targetExe || `Jendela ${targetHint}`,
        icon: icon === 'globe' ? ('monitor' as AppIconKey) : icon,
        color,
        workspaceId,
        appType: 'desktop-app' as const,
        executablePath: targetExe || undefined,
        launchArgs: launchArgs.trim() || undefined,
        windowTitleHint: targetHint,
        desktopMode,
        autoLaunch,
      };

      if (existing) {
        updatePinnedApp(existing.id, payload);
      } else {
        addPinnedApp(payload);
      }
      closeAppModal();
      return;
    }

    const parsed = parseOmniboxInput(url, searchEngine);
    if (parsed.mode === 'blocked' || parsed.mode === 'invalid' || parsed.mode === 'search') {
      setErrorMsg(
        parsed.reason ??
          'Masukkan URL valid (https://contoh.id, http://localhost:8088) atau path aplikasi lokal (C:\\...\\app.exe).'
      );
      return;
    }

    const payload = {
      name: name.trim(),
      url: parsed.url,
      folder: folder.trim() || 'Web App',
      description: description.trim() || undefined,
      icon,
      color,
      workspaceId,
      appType: 'web' as const,
      executablePath: undefined,
      launchArgs: undefined,
      windowTitleHint: undefined,
    };

    if (existing) {
      updatePinnedApp(existing.id, payload);
    } else {
      addPinnedApp(payload);
    }
    closeAppModal();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          closeAppModal();
        }
      }}
    >
      <div className="fm-enter fm-scrollbar max-h-[92vh] w-full max-w-[500px] overflow-y-auto rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-lg)]">
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="app-modal-title"
            className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]"
          >
            {existing ? 'Edit Aplikasi Dock' : 'Tambah Aplikasi Kustom'}
          </h2>
          <button
            type="button"
            onClick={closeAppModal}
            aria-label="Tutup dialog"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* App Source Mode Selector */}
        <div
          role="tablist"
          aria-label="Jenis aplikasi"
          className="mb-4 grid grid-cols-3 gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'web'}
            onClick={() => {
              setMode('web');
              if (folder === 'Desktop App') setFolder('Web App');
              setErrorMsg(null);
            }}
            className={`fm-transition flex items-center justify-center gap-1.5 rounded-[6px] py-1.5 text-[12px] font-medium ${
              mode === 'web'
                ? 'bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
                : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Web / URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'desktop'}
            onClick={() => {
              setMode('desktop');
              if (folder === 'Web App') setFolder('Desktop App');
              if (icon === 'globe') setIcon('monitor');
              setErrorMsg(null);
            }}
            className={`fm-transition flex items-center justify-center gap-1.5 rounded-[6px] py-1.5 text-[12px] font-medium ${
              mode === 'desktop'
                ? 'bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
                : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Aplikasi Lokal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'window'}
            onClick={() => {
              setMode('window');
              setErrorMsg(null);
            }}
            className={`fm-transition flex items-center justify-center gap-1.5 rounded-[6px] py-1.5 text-[12px] font-medium ${
              mode === 'window'
                ? 'bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
                : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <AppWindow className="w-3.5 h-3.5" />
            Jendela Aktif
          </button>
        </div>

        {mode === 'window' ? (
          <div className="mb-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[12px] text-[var(--fg-secondary)]">
                Pilih jendela desktop yang sedang terbuka untuk diikat ke Dock:
              </p>
              <button
                type="button"
                disabled={!isElectron || loadingWindows}
                onClick={() => void loadRunningWindows()}
                className="fm-transition inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                {loadingWindows ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Segarkan
              </button>
            </div>

            {!isElectron ? (
              <p className="rounded-[7px] bg-[var(--warning-bg)] p-3 text-[12px] text-[var(--warning)]">
                Pemindaian jendela aktif hanya tersedia di versi desktop Electron.
              </p>
            ) : openWindows.length === 0 ? (
              <p className="rounded-[7px] border border-dashed border-[var(--border-strong)] p-4 text-center text-[12px] text-[var(--fg-muted)]">
                {loadingWindows ? 'Memindai jendela terbuka...' : 'Belum ada jendela desktop lain ditemukan.'}
              </p>
            ) : (
              <div className="fm-scrollbar flex max-h-[210px] flex-col gap-1.5 overflow-y-auto">
                {openWindows.map((win) => (
                  <button
                    key={`${win.hwnd}-${win.id}`}
                    type="button"
                    onClick={() => handleSelectRunningWindow(win)}
                    className="fm-transition flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-left hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-[var(--fg-primary)]">
                        {win.title}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-[var(--fg-muted)]">
                        {win.executablePath || win.processName}
                      </span>
                    </span>
                    <span className="shrink-0 rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                      Pilih
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div>
            <label htmlFor="app-name-input" className="mb-1 block text-[12px] font-medium">
              Nama Aplikasi
            </label>
            <input
              id="app-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={mode === 'desktop' ? 'Mis. vMIX, OBS Studio, VS Code' : 'Mis. Linear, GitHub, Portal Internal'}
              className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {mode === 'web' ? (
            <div>
              <label htmlFor="app-url-input" className="mb-1 block text-[12px] font-medium">
                Alamat URL atau Path Aplikasi Lokal
              </label>
              <input
                id="app-url-input"
                type="text"
                value={url}
                onChange={(e) => {
                  const val = e.target.value;
                  if (looksLikeLocalExecutablePath(val)) {
                    switchToDesktopWithPath(val);
                  } else {
                    setUrl(val);
                    setErrorMsg(null);
                  }
                }}
                aria-invalid={Boolean(errorMsg)}
                aria-describedby={errorMsg ? 'app-modal-error' : undefined}
                placeholder="https://github.com atau C:\Program Files (x86)\vMix\vMix64.exe"
                className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12px] focus:border-[var(--accent)] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                Menempelkan path lokal seperti <code className="font-mono">C:\...\vMix64.exe</code> otomatis beralih ke mode Aplikasi Lokal.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="app-exe-input" className="mb-1 block text-[12px] font-medium">
                  Path Aplikasi Desktop / Lokal (.exe, .app, binary)
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="app-exe-input"
                    type="text"
                    value={executablePath}
                    onChange={(e) => {
                      setExecutablePath(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="C:\Program Files (x86)\vMix\vMix64.exe"
                    className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12px] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!isElectron}
                    onClick={() => void handleBrowseExecutable()}
                    title="Pilih berkas aplikasi dari komputer"
                    className="fm-transition inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[12px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Pilih File
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="app-win-hint-input" className="mb-1 block text-[12px] font-medium">
                    Kata Kunci Judul Jendela
                  </label>
                  <input
                    id="app-win-hint-input"
                    type="text"
                    value={windowTitleHint}
                    onChange={(e) => setWindowTitleHint(e.target.value)}
                    placeholder="Mis. vMix"
                    className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="app-args-input" className="mb-1 block text-[12px] font-medium">
                    Argumen (Opsional)
                  </label>
                  <input
                    id="app-args-input"
                    type="text"
                    value={launchArgs}
                    onChange={(e) => setLaunchArgs(e.target.value)}
                    placeholder="Mis. --fullscreen"
                    className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="app-desktop-mode" className="mb-1 block text-[12px] font-medium">
                    Mode Frame Tab
                  </label>
                  <select
                    id="app-desktop-mode"
                    value={desktopMode}
                    onChange={(e) => setDesktopMode(e.target.value as DesktopAppViewMode)}
                    className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[12px]"
                  >
                    <option value="interactive">Frame Interaktif (Kontrol & Plugin)</option>
                    <option value="native-dock">Dock Native (Jendela OS)</option>
                  </select>
                </div>

                <label className="flex cursor-pointer items-center gap-2 self-end rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={autoLaunch}
                    onChange={(e) => setAutoLaunch(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>Jalankan otomatis saat tab dibuka</span>
                </label>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="app-folder-input" className="mb-1 block text-[12px] font-medium">
                Folder / Grup
              </label>
              <input
                id="app-folder-input"
                type="text"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="Desktop App"
                className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="app-workspace-select" className="mb-1 block text-[12px] font-medium">
                Profil Sesi (Partition)
              </label>
              <select
                id="app-workspace-select"
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value)}
                className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.partition})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="app-desc-input" className="mb-1 block text-[12px] font-medium">
              Catatan Singkat (Opsional)
            </label>
            <input
              id="app-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan fungsi aplikasi di launcher"
              className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-[12px] font-medium">Ikon</span>
            <div className="grid grid-cols-5 gap-1.5">
              {APP_ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setIcon(opt.key)}
                  title={opt.label}
                  aria-label={opt.label}
                  className={`fm-transition flex h-9 items-center justify-center rounded-[7px] border ${
                    icon === opt.key
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <AppIcon name={opt.key} className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[12px] font-medium">Warna Tema</span>
            <div className="flex items-center gap-2">
              {APP_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Pilih warna ${swatch}`}
                  className={`h-6 w-6 rounded-full border-2 ${
                    color === swatch ? 'border-[var(--fg-primary)]' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          {errorMsg ? (
            <p
              id="app-modal-error"
              role="alert"
              className="rounded-[6px] bg-[var(--danger-bg)] px-3 py-2 text-[12px] text-[var(--danger)]"
            >
              {errorMsg}
            </p>
          ) : null}

          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeAppModal}
              className="rounded-[7px] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] font-medium text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="fm-transition fm-pressable rounded-[7px] bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-[var(--accent-fg)]"
            >
              {existing ? 'Simpan perubahan' : 'Tambahkan aplikasi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
