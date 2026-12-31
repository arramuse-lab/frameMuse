import { useState } from 'react';
import {
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  Package,
  PanelRight,
  Puzzle,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import {
  getExtensionOptionsUrl,
  installExtensionArchiveFile,
  installExtensionByWebStore,
  installExtensionUnpackedFolder,
  isElectronRuntime,
  openExtensionSidePanelView,
  reloadExtensionById,
  setExtensionEnabled,
  uninstallExtensionById,
} from '../utils/runtime';
import { MUSE_EXTENSION_ID, MUSE_WEBSTORE_URL } from '../utils/url';

export function ExtensionsPanel({ inline = false }: { inline?: boolean }) {
  const extensions = useBrowserStore((s) => s.extensions);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);

  const setActivePanel = useBrowserStore((s) => s.setActivePanel);
  const openTab = useBrowserStore((s) => s.openTab);
  const pushToast = useBrowserStore((s) => s.pushToast);

  const [storeInput, setStoreInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const isElectron = isElectronRuntime();
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const museExt = extensions.find((e) => e.id === MUSE_EXTENSION_ID);

  const handleInstallWebStore = async (rawTarget: string, label?: string) => {
    const target = rawTarget.trim();
    if (!target) {
      return;
    }
    setBusyAction(label ?? 'webstore');
    const res = await installExtensionByWebStore(target);
    setBusyAction(null);
    if (res.ok && res.extension) {
      setStoreInput('');
      pushToast(`Ekstensi "${res.extension.name}" berhasil dipasang.`, 'success');
      if (res.extension.hasSidePanel) {
        await openExtensionSidePanelView({
          extensionId: res.extension.id,
          partition: activeWs.partition,
          webContentsId: activeTab?.webContentsId,
        });
      }
    } else {
      pushToast(res.error ?? 'Gagal memasang ekstensi.', 'error');
    }
  };

  const handleInstallFile = async () => {
    setBusyAction('file');
    const res = await installExtensionArchiveFile();
    setBusyAction(null);
    if (res.canceled) return;
    if (res.ok && res.extension) {
      pushToast(`Paket "${res.extension.name}" berhasil dipasang.`, 'success');
    } else {
      pushToast(res.error ?? 'Gagal memasang berkas ekstensi.', 'error');
    }
  };

  const handleInstallUnpacked = async () => {
    setBusyAction('unpacked');
    const res = await installExtensionUnpackedFolder();
    setBusyAction(null);
    if (res.canceled) return;
    if (res.ok && res.extension) {
      pushToast(`Ekstensi unpacked "${res.extension.name}" dimuat.`, 'success');
    } else {
      pushToast(res.error ?? 'Gagal memuat folder ekstensi.', 'error');
    }
  };

  const handleToggle = async (extensionId: string, enabled: boolean) => {
    const res = await setExtensionEnabled(extensionId, enabled);
    if (!res.ok) {
      pushToast(res.error ?? 'Gagal mengubah status ekstensi.', 'error');
    }
  };

  const handleReload = async (extensionId: string, name: string) => {
    setBusyAction(`reload-${extensionId}`);
    const res = await reloadExtensionById(extensionId);
    setBusyAction(null);
    if (res.ok) {
      pushToast(`"${name}" dimuat ulang.`, 'info');
    } else {
      pushToast(res.error ?? 'Gagal memuat ulang ekstensi.', 'error');
    }
  };

  const handleRemove = async (extensionId: string, name: string) => {
    const res = await uninstallExtensionById(extensionId);
    if (res.ok) {
      pushToast(`Ekstensi "${name}" dihapus.`, 'info');
    } else {
      pushToast(res.error ?? 'Gagal menghapus ekstensi.', 'error');
    }
  };

  const handleOpenSidePanel = async (extensionId: string) => {
    const res = await openExtensionSidePanelView({
      extensionId,
      partition: activeWs.partition,
      webContentsId: activeTab?.webContentsId,
    });
    if (!res.ok) {
      pushToast(res.error ?? 'Gagal membuka Side Panel ekstensi.', 'error');
    } else if (!inline) {
      setActivePanel('none');
    }
  };

  const handleOpenOptions = async (extensionId: string) => {
    const res = await getExtensionOptionsUrl({
      extensionId,
      partition: activeWs.partition,
    });
    if (res.ok && res.url) {
      openTab({ url: res.url, partition: activeWs.partition });
      if (!inline) setActivePanel('none');
    } else {
      pushToast(res.error ?? 'Halaman opsi tidak tersedia.', 'info');
    }
  };

  const content = (
    <div className="flex flex-col gap-5">
      {!isElectron ? (
        <div className="rounded-[9px] border border-[var(--border-strong)] bg-[var(--warning-bg)] p-3 text-[12px] leading-[1.55] text-[var(--warning)]">
          Ekstensi Chrome (CRX3 / Manifest V3 / Side Panel) berjalan pada aplikasi desktop Electron{' '}
          <strong className="font-semibold">frameMuse</strong>. Jalankan{' '}
          <code className="font-mono text-[11px]">npm run electron:dev</code> atau versi installer{' '}
          <code className="font-mono text-[11px]">.exe</code> untuk memasang plugin Chrome Web Store.
        </div>
      ) : null}

      {/* Quick Featured Install: Muse from Meta */}
      <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            {museExt?.iconDataUrl ? (
              <img
                src={museExt.iconDataUrl}
                alt="Muse from Meta"
                className="h-9 w-9 shrink-0 rounded-[8px] border border-[var(--border-hairline)] object-cover"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Puzzle className="w-4 h-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[var(--fg-primary)]">
                Muse dari Meta
              </p>
              <p className="mt-0.5 text-[11px] leading-[1.45] text-[var(--fg-secondary)]">
                Agen AI pribadi dengan Chrome Side Panel, grup tab, dan kontrol tab langsung di frameMuse.
              </p>
              <p className="mt-1 font-mono text-[10px] text-[var(--fg-muted)]">
                ID: {MUSE_EXTENSION_ID}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {museExt ? (
            <>
              <button
                type="button"
                onClick={() => void handleOpenSidePanel(museExt.id)}
                className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent-fg)]"
              >
                <PanelRight className="w-3.5 h-3.5" />
                Buka Side Panel Muse
              </button>
              <button
                type="button"
                onClick={() => void handleReload(museExt.id, museExt.name)}
                disabled={busyAction !== null}
                className="fm-transition inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Muat ulang
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!isElectron || busyAction !== null}
              onClick={() => void handleInstallWebStore(MUSE_WEBSTORE_URL, 'muse')}
              className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
            >
              {busyAction === 'muse' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {busyAction === 'muse' ? 'Mengunduh & memasang...' : 'Pasang Muse dari Meta'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              openTab({ url: MUSE_WEBSTORE_URL });
              if (!inline) setActivePanel('none');
            }}
            className="fm-transition inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Lihat di Web Store
          </button>
        </div>
      </section>

      {/* Install any Chrome Web Store Extension */}
      <section className="flex flex-col gap-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
          Pasang dari Chrome Web Store
        </h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleInstallWebStore(storeInput, 'webstore');
          }}
          className="flex flex-col gap-2 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
        >
          <label htmlFor="ext-webstore-input" className="text-[12px] font-medium text-[var(--fg-primary)]">
            Tautan Chrome Web Store atau ID Ekstensi
          </label>
          <input
            id="ext-webstore-input"
            type="text"
            value={storeInput}
            onChange={(e) => setStoreInput(e.target.value)}
            placeholder="https://chromewebstore.google.com/detail/..."
            className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px] focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={!isElectron || !storeInput.trim() || busyAction !== null}
              className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
            >
              {busyAction === 'webstore' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Pasang Ekstensi
            </button>

            <button
              type="button"
              disabled={!isElectron || busyAction !== null}
              onClick={() => void handleInstallFile()}
              className="fm-transition inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              <Package className="w-3.5 h-3.5" />
              .CRX / .ZIP
            </button>

            <button
              type="button"
              disabled={!isElectron || busyAction !== null}
              onClick={() => void handleInstallUnpacked()}
              className="fm-transition inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Folder Unpacked
            </button>
          </div>
        </form>
      </section>

      {/* Installed Extensions List */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
            Ekstensi Terpasang ({extensions.length})
          </h3>
          <span className="font-mono text-[10px] text-[var(--fg-muted)]">
            Sesi: {activeWs.name}
          </span>
        </div>

        {extensions.length === 0 ? (
          <div className="rounded-[9px] border border-dashed border-[var(--border-strong)] p-4 text-center text-[12px] text-[var(--fg-muted)]">
            Belum ada ekstensi terpasang. Tempel tautan Chrome Web Store di atas atau pasang{' '}
            <strong className="font-medium text-[var(--fg-primary)]">Muse dari Meta</strong> dengan satu klik.
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {extensions.map((ext) => (
              <li
                key={ext.id}
                className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {ext.iconDataUrl ? (
                      <img
                        src={ext.iconDataUrl}
                        alt=""
                        className="h-8 w-8 shrink-0 rounded-[7px] border border-[var(--border-hairline)] object-cover"
                      />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
                        <Puzzle className="w-4 h-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-[13px] font-semibold text-[var(--fg-primary)]">
                          {ext.name}
                        </p>
                        <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fg-muted)]">
                          v{ext.version}
                        </span>
                      </div>
                      {ext.description ? (
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-[1.45] text-[var(--fg-secondary)]">
                          {ext.description}
                        </p>
                      ) : null}
                      <p className="mt-1 truncate font-mono text-[10px] text-[var(--fg-muted)]">
                        {ext.id} · MV{ext.manifestVersion}
                      </p>
                    </div>
                  </div>

                  <input
                    type="checkbox"
                    checked={ext.enabled}
                    aria-label={`Aktifkan ${ext.name}`}
                    onChange={(e) => void handleToggle(ext.id, e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                  />
                </div>

                {ext.lastError ? (
                  <p className="mt-2 rounded-[5px] bg-[var(--danger-bg)] px-2 py-1 text-[11px] text-[var(--danger)]">
                    {ext.lastError}
                  </p>
                ) : null}

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {ext.hasSidePanel && ext.enabled ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenSidePanel(ext.id)}
                      className="fm-transition inline-flex items-center gap-1 rounded-[5px] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--accent)] hover:opacity-90"
                    >
                      <PanelRight className="w-3 h-3" />
                      Side Panel
                    </button>
                  ) : null}
                  {ext.optionsPage && ext.enabled ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenOptions(ext.id)}
                      className="fm-transition inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Settings2 className="w-3 h-3" />
                      Opsi
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleReload(ext.id, ext.name)}
                    disabled={busyAction !== null}
                    className="fm-transition inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Muat ulang
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemove(ext.id, ext.name)}
                    aria-label={`Hapus ${ext.name}`}
                    className="fm-transition ml-auto inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  if (inline) {
    return (
      <div className="mx-auto w-full max-w-[720px] px-5 py-8 sm:px-8">
        <h1 className="font-display mb-6 text-[24px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
          Ekstensi & Plugin Chrome
        </h1>
        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          {content}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Panel Ekstensi Chrome"
      className="fm-enter flex h-full w-full max-w-[390px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Puzzle className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-[14px] font-semibold text-[var(--fg-primary)]">
            Ekstensi & Plugin
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setActivePanel('none')}
          aria-label="Tutup panel ekstensi"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="fm-scrollbar min-h-0 flex-1 overflow-y-auto p-4">{content}</div>
    </aside>
  );
}
