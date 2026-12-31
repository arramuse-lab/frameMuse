import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import type { AppIconKey } from '../types/browser';
import { parseOmniboxInput } from '../utils/url';
import { APP_ICON_OPTIONS, AppIcon } from './AppIcon';

const APP_COLORS = ['#1d4ed8', '#0f766e', '#b45309', '#334155', '#9f1239', '#166534'];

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

  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [folder, setFolder] = useState('Umum');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<AppIconKey>('globe');
  const [color, setColor] = useState(APP_COLORS[0]);
  const [workspaceId, setWorkspaceId] = useState(activeWorkspaceId);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (existing) {
      setName(existing.name);
      setUrl(existing.url);
      setFolder(existing.folder);
      setDescription(existing.description ?? '');
      setIcon(existing.icon);
      setColor(existing.color);
      setWorkspaceId(existing.workspaceId);
    } else {
      setName('');
      setUrl('');
      setFolder('Web App');
      setDescription('');
      setIcon('globe');
      setColor(APP_COLORS[0]);
      setWorkspaceId(activeWorkspaceId);
    }
    setErrorMsg(null);
  }, [isOpen, existing, activeWorkspaceId]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Nama aplikasi wajib diisi.');
      return;
    }
    const parsed = parseOmniboxInput(url, searchEngine);
    if (parsed.mode === 'blocked' || parsed.mode === 'invalid' || parsed.mode === 'search') {
      setErrorMsg(
        parsed.reason ?? 'Masukkan URL valid seperti https://contoh.id atau domain lengkap.'
      );
      return;
    }

    const payload = {
      name: name.trim(),
      url: parsed.url,
      folder: folder.trim() || 'Umum',
      description: description.trim() || undefined,
      icon,
      color,
      workspaceId,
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
      <div className="fm-enter w-full max-w-[460px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-lg)]">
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
              placeholder="Mis. Linear, GitHub, Portal Internal"
              className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="app-url-input" className="mb-1 block text-[12px] font-medium">
              Alamat URL
            </label>
            <input
              id="app-url-input"
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setErrorMsg(null);
              }}
              aria-invalid={Boolean(errorMsg)}
              aria-describedby={errorMsg ? 'app-modal-error' : undefined}
              placeholder="https://github.com"
              className="w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12px] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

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
                placeholder="Produktivitas"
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
            <div className="grid grid-cols-6 gap-1.5">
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
