import {
  Download,
  File,
  FolderOpen,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import {
  formatBytes,
  formatRelativeTime,
  isElectronRuntime,
  runDownloadAction,
} from '../utils/runtime';

export function DownloadPanel() {
  const downloads = useBrowserStore((s) => s.downloads);
  const setActivePanel = useBrowserStore((s) => s.setActivePanel);
  const removeDownload = useBrowserStore((s) => s.removeDownload);
  const clearCompletedDownloads = useBrowserStore((s) => s.clearCompletedDownloads);
  const pushToast = useBrowserStore((s) => s.pushToast);

  const isElectron = isElectronRuntime();

  const handleAction = async (
    id: string,
    action: 'pause' | 'resume' | 'cancel' | 'open' | 'show-in-folder',
    savePath?: string
  ) => {
    const res = await runDownloadAction(id, action, savePath);
    if (!res.ok && res.error) {
      pushToast(res.error, 'warning');
    }
  };

  return (
    <aside
      aria-label="Manajer Unduhan"
      className="fm-enter flex h-full w-full max-w-[360px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Download className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-[14px] font-semibold text-[var(--fg-primary)]">Unduhan</h2>
        </div>
        <div className="flex items-center gap-1">
          {downloads.length > 0 ? (
            <button
              type="button"
              onClick={clearCompletedDownloads}
              className="rounded-[5px] px-2 py-1 text-[11px] font-medium text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Bersihkan selesai
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setActivePanel('none')}
            aria-label="Tutup panel unduhan"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!isElectron ? (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5 text-[12px] leading-[1.5] text-[var(--fg-secondary)]">
          Pada mode Web, file unduhan langsung ditangani browser Anda. Panel progres dan tombol buka folder berjalan penuh pada versi Desktop Electron.
        </div>
      ) : null}

      <div className="fm-scrollbar min-h-0 flex-1 overflow-y-auto p-3">
        {downloads.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bg-subtle)] text-[var(--fg-muted)]">
              <Download className="w-4 h-4" />
            </div>
            <p className="text-[13px] font-medium text-[var(--fg-primary)]">
              Belum ada unduhan
            </p>
            <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
              Progres dan riwayat file yang diunduh dari situs akan muncul di sini.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {downloads.map((item) => {
              const progress =
                item.totalBytes > 0
                  ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                  : 0;
              return (
                <li
                  key={item.id}
                  className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <File className="w-4 h-4 shrink-0 text-[var(--fg-muted)]" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[var(--fg-primary)]">
                          {item.filename}
                        </p>
                        <p className="tabular-nums font-mono text-[10px] text-[var(--fg-muted)]">
                          {item.state === 'completed'
                            ? `${formatBytes(item.totalBytes || item.receivedBytes)} · ${formatRelativeTime(item.updatedAt)}`
                            : `${formatBytes(item.receivedBytes)} / ${item.totalBytes ? formatBytes(item.totalBytes) : '?'}`}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeDownload(item.id)}
                      aria-label={`Hapus ${item.filename}`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {item.state === 'progressing' || item.state === 'paused' ? (
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)]"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  ) : null}

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="capitalize text-[var(--fg-secondary)]">
                      {item.state === 'progressing'
                        ? `Mengunduh (${progress}%)`
                        : item.state === 'completed'
                        ? 'Selesai'
                        : item.state === 'paused'
                        ? 'Dijeda'
                        : item.state === 'cancelled'
                        ? 'Dibatalkan'
                        : 'Terputus'}
                    </span>

                    <div className="flex items-center gap-1">
                      {item.state === 'progressing' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleAction(item.id, 'pause')}
                            aria-label="Jeda unduhan"
                            className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                          >
                            <Pause className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAction(item.id, 'cancel')}
                            aria-label="Batalkan unduhan"
                            className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--danger)]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      ) : item.state === 'paused' && item.canResume ? (
                        <button
                          type="button"
                          onClick={() => void handleAction(item.id, 'resume')}
                          aria-label="Lanjutkan unduhan"
                          className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                        >
                          <Play className="w-3 h-3" />
                        </button>
                      ) : item.state === 'completed' && item.savePath ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleAction(item.id, 'open', item.savePath)}
                            className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium hover:bg-[var(--bg-subtle)]"
                          >
                            Buka
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleAction(item.id, 'show-in-folder', item.savePath)
                            }
                            aria-label="Tampilkan di folder"
                            className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                          >
                            <FolderOpen className="w-3 h-3" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
