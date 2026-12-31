import { useState } from 'react';
import { Plus, RotateCcw, Shield, Trash2, X } from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import type { SearchEngine, ThemeMode, UserAgentMode } from '../types/browser';
import { clearPartitionStorage, isElectronRuntime } from '../utils/runtime';
import { SEARCH_ENGINE_CONFIG } from '../utils/url';

const WORKSPACE_SWATCHES = ['#1d4ed8', '#0f766e', '#b45309', '#334155', '#9f1239', '#166534'];

export function SettingsPanel({ inline = false }: { inline?: boolean }) {
  const settings = useBrowserStore((s) => s.settings);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const blockedTrackerCount = useBrowserStore((s) => s.blockedTrackerCount);

  const updateSettings = useBrowserStore((s) => s.updateSettings);
  const setActivePanel = useBrowserStore((s) => s.setActivePanel);
  const addWorkspace = useBrowserStore((s) => s.addWorkspace);
  const deleteWorkspace = useBrowserStore((s) => s.deleteWorkspace);
  const resetAllLocalData = useBrowserStore((s) => s.resetAllLocalData);
  const pushToast = useBrowserStore((s) => s.pushToast);

  const [wsName, setWsName] = useState('');
  const [wsDesc, setWsDesc] = useState('');
  const [wsColor, setWsColor] = useState(WORKSPACE_SWATCHES[1]);

  const isElectron = isElectronRuntime();

  const handleClearWorkspace = async (partition: string, name: string) => {
    const res = await clearPartitionStorage(partition);
    if (res.ok) {
      pushToast(`Cache dan cookies sesi "${name}" dibersihkan.`, 'success');
    } else {
      pushToast(res.error ?? 'Gagal membersihkan sesi.', 'error');
    }
  };

  const content = (
    <div className="flex flex-col gap-6">
      {/* General & Appearance */}
      <section className="flex flex-col gap-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
          Tampilan & Navigasi
        </h3>

        <div className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
          <label
            htmlFor="setting-theme"
            className="block text-[13px] font-medium text-[var(--fg-primary)]"
          >
            Tema Antarmuka
          </label>
          <select
            id="setting-theme"
            value={settings.theme}
            onChange={(e) => updateSettings({ theme: e.target.value as ThemeMode })}
            className="mt-1.5 w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-[13px]"
          >
            <option value="system">Ikuti Sistem</option>
            <option value="light">Terang (Nordic Light)</option>
            <option value="dark">Gelap (Matte Slate)</option>
          </select>

          <label
            htmlFor="setting-engine"
            className="mt-4 block text-[13px] font-medium text-[var(--fg-primary)]"
          >
            Mesin Pencari Omnibox
          </label>
          <select
            id="setting-engine"
            value={settings.searchEngine}
            onChange={(e) => updateSettings({ searchEngine: e.target.value as SearchEngine })}
            className="mt-1.5 w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-[13px]"
          >
            {(['google', 'duckduckgo', 'bing'] as SearchEngine[]).map((engine) => (
              <option key={engine} value={engine}>
                {SEARCH_ENGINE_CONFIG[engine].label}
              </option>
            ))}
          </select>

          <label
            htmlFor="setting-ua"
            className="mt-4 block text-[13px] font-medium text-[var(--fg-primary)]"
          >
            User-Agent Default Tab Baru
          </label>
          <select
            id="setting-ua"
            value={settings.defaultUserAgent}
            onChange={(e) => updateSettings({ defaultUserAgent: e.target.value as UserAgentMode })}
            className="mt-1.5 w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-[13px]"
          >
            <option value="desktop">Desktop</option>
            <option value="mobile">Mobile</option>
          </select>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3">
            <span>
              <span className="block text-[13px] font-medium text-[var(--fg-primary)]">
                Pulihkan sesi tab terakhir
              </span>
              <span className="block text-[11px] text-[var(--fg-muted)]">
                Tab Privat tidak pernah disimpan.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.restoreSession}
              onChange={(e) => updateSettings({ restoreSession: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3">
            <span>
              <span className="block text-[13px] font-medium text-[var(--fg-primary)]">
                Tampilkan riwayat di beranda
              </span>
              <span className="block text-[11px] text-[var(--fg-muted)]">
                Daftar terakhir dibuka pada halaman Tab Baru.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.homeShowsRecent}
              onChange={(e) => updateSettings({ homeShowsRecent: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3">
            <span>
              <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--fg-primary)]">
                <Shield className="w-3.5 h-3.5 text-[var(--accent)]" />
                Pemblokir iklan & tracker dasar
              </span>
              <span className="tabular-nums block text-[11px] text-[var(--fg-muted)]">
                {isElectron
                  ? `${blockedTrackerCount} sub-request tracker diblokir sesi ini.`
                  : 'Aktif otomatis saat dijalankan di Desktop Electron.'}
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.adBlockEnabled}
              onChange={(e) => updateSettings({ adBlockEnabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
        </div>
      </section>

      {/* Isolated Workspaces / Multi-Account */}
      <section className="flex flex-col gap-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
          Isolasi Sesi & Workspace
        </h3>

        <ul className="flex flex-col gap-2">
          {workspaces.map((ws) => (
            <li
              key={ws.id}
              className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: ws.color }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-[var(--fg-primary)]">
                      {ws.name}
                    </p>
                    <p className="truncate font-mono text-[10px] text-[var(--fg-muted)]">
                      {ws.partition}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleClearWorkspace(ws.partition, ws.name)}
                    className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Bersihkan
                  </button>
                  {!ws.isDefault ? (
                    <button
                      type="button"
                      onClick={() => deleteWorkspace(ws.id)}
                      aria-label={`Hapus workspace ${ws.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--fg-secondary)]">{ws.description}</p>
            </li>
          ))}
        </ul>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!wsName.trim()) {
              return;
            }
            addWorkspace({ name: wsName, color: wsColor, description: wsDesc });
            setWsName('');
            setWsDesc('');
          }}
          className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
        >
          <p className="mb-2 text-[12px] font-semibold text-[var(--fg-primary)]">
            Tambah Profil Multi-Akun
          </p>
          <label htmlFor="ws-name-input" className="sr-only">
            Nama workspace baru
          </label>
          <input
            id="ws-name-input"
            type="text"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            placeholder="Nama profil (mis. Klien A)"
            className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] focus:border-[var(--accent)] focus:outline-none"
          />
          <label htmlFor="ws-desc-input" className="sr-only">
            Deskripsi singkat workspace
          </label>
          <input
            id="ws-desc-input"
            type="text"
            value={wsDesc}
            onChange={(e) => setWsDesc(e.target.value)}
            placeholder="Deskripsi singkat (opsional)"
            className="mt-2 w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {WORKSPACE_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setWsColor(swatch)}
                  aria-label={`Pilih warna ${swatch}`}
                  className={`h-5 w-5 rounded-full border-2 ${
                    wsColor === swatch ? 'border-[var(--fg-primary)]' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="fm-transition inline-flex items-center gap-1 rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent-fg)]"
            >
              <Plus className="w-3.5 h-3.5" />
              Buat
            </button>
          </div>
        </form>
      </section>

      {/* Reset Local Data */}
      <section className="border-t border-[var(--border-hairline)] pt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-medium text-[var(--fg-primary)]">
              Reset data lokal
            </p>
            <p className="text-[11px] text-[var(--fg-muted)]">
              Kembalikan tab, bookmark, riwayat, dan aplikasi ke bawaan awal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void resetAllLocalData()}
            className="fm-transition inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </section>
    </div>
  );

  if (inline) {
    return (
      <div className="mx-auto w-full max-w-[680px] px-5 py-8 sm:px-8">
        <h1 className="font-display mb-6 text-[24px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
          Pengaturan frameMuse
        </h1>
        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          {content}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Panel Pengaturan"
      className="fm-enter flex h-full w-full max-w-[380px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
        <h2 className="text-[14px] font-semibold text-[var(--fg-primary)]">Pengaturan</h2>
        <button
          type="button"
          onClick={() => setActivePanel('none')}
          aria-label="Tutup pengaturan"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="fm-scrollbar min-h-0 flex-1 overflow-y-auto p-4">{content}</div>
    </aside>
  );
}
