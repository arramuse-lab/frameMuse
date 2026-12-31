import { useState } from 'react';
import {
  Clock,
  ExternalLink,
  EyeOff,
  Globe,
  Monitor,
  Plus,
  Puzzle,
  Search,
} from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import type { SearchEngine } from '../types/browser';
import { formatRelativeTime } from '../utils/runtime';
import { modKeyLabel } from '../utils/shortcuts';
import { extractDomain, MUSE_EXTENSION_ID, SEARCH_ENGINE_CONFIG } from '../utils/url';
import { AppIcon } from './AppIcon';

interface HomeLauncherProps {
  tabId: string;
}

export function HomeLauncher({ tabId }: HomeLauncherProps) {
  const tabs = useBrowserStore((s) => s.tabs);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const pinnedApps = useBrowserStore((s) => s.pinnedApps);
  const bookmarks = useBrowserStore((s) => s.bookmarks);
  const history = useBrowserStore((s) => s.history);
  const settings = useBrowserStore((s) => s.settings);
  const extensions = useBrowserStore((s) => s.extensions);

  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const openTab = useBrowserStore((s) => s.openTab);
  const openAppModal = useBrowserStore((s) => s.openAppModal);
  const updateSettings = useBrowserStore((s) => s.updateSettings);
  const togglePanel = useBrowserStore((s) => s.togglePanel);

  const [query, setQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('Semua');

  const activeTab = tabs.find((t) => t.id === tabId);
  const isIncognito = Boolean(activeTab?.isIncognito);
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const folders = ['Semua', ...Array.from(new Set(pinnedApps.map((a) => a.folder || 'Umum')))];
  const visibleApps =
    selectedFolder === 'Semua'
      ? pinnedApps
      : pinnedApps.filter((a) => (a.folder || 'Umum') === selectedFolder);

  const recentItems = history
    .filter((entry, idx, arr) => arr.findIndex((x) => x.url === entry.url) === idx)
    .slice(0, 5);

  const quickWebLinks = bookmarks.filter((b) => b.url.startsWith('https://')).slice(0, 4);
  const mod = modKeyLabel();
  const engine = SEARCH_ENGINE_CONFIG[settings.searchEngine];
  const hasMuse = extensions.some((e) => e.id === MUSE_EXTENSION_ID && e.enabled);

  const formattedDate = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="@container mx-auto flex w-full max-w-[980px] flex-col gap-10 px-5 py-10 sm:px-8 sm:py-14">
      {/* Header & Search Focal Block */}
      <section className="flex flex-col items-start gap-5">
        <div className="flex w-full flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-[12px] font-medium text-[var(--fg-muted)]">{formattedDate}</p>
            <h1 className="font-display mt-1 text-[clamp(1.75rem,3.4vw,2.4rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--fg-primary)]">
              {isIncognito ? 'Sesi Penjelajahan Privat' : 'Ruang Kerja Terpadu'}
            </h1>
          </div>

          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[12px] text-[var(--fg-secondary)]">
            {isIncognito ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[var(--accent)]" />
                Tidak menyimpan riwayat & cookies
              </>
            ) : (
              <>
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: activeWorkspace.color }}
                  aria-hidden="true"
                />
                {activeWorkspace.name}
                <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                  {activeWorkspace.partition}
                </span>
              </>
            )}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) {
              navigateTab(tabId, query);
            }
          }}
          className="w-full"
        >
          <label htmlFor="launcher-search-input" className="sr-only">
            Cari web, alamat situs, atau path aplikasi desktop lokal
          </label>
          <div className="fm-transition flex h-[50px] w-full items-center gap-3 rounded-[11px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 shadow-[var(--shadow-sm)] focus-within:border-[var(--accent)]">
            <Search className="w-4 h-4 shrink-0 text-[var(--fg-muted)]" />
            <input
              id="launcher-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Masukkan URL, path aplikasi (C:\\...\\app.exe), atau cari di ${engine.label}...`}
              className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none"
            />
            <div className="hidden items-center gap-1 border-l border-[var(--border-hairline)] pl-3 @2xl:flex">
              {(['google', 'duckduckgo', 'bing'] as SearchEngine[]).map((engineKey) => (
                <button
                  key={engineKey}
                  type="button"
                  onClick={() => updateSettings({ searchEngine: engineKey })}
                  className={`fm-transition rounded-[5px] px-2 py-1 text-[11px] font-medium ${
                    settings.searchEngine === engineKey
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
                  }`}
                >
                  {SEARCH_ENGINE_CONFIG[engineKey].label}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="fm-transition fm-pressable shrink-0 rounded-[7px] bg-[var(--accent)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--accent-fg)] hover:opacity-92"
            >
              Buka
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1 @2xl:hidden">
            <span className="mr-1 text-[11px] text-[var(--fg-muted)]">Cari dengan:</span>
            {(['google', 'duckduckgo', 'bing'] as SearchEngine[]).map((engineKey) => (
              <button
                key={engineKey}
                type="button"
                onClick={() => updateSettings({ searchEngine: engineKey })}
                className={`fm-transition rounded-[5px] px-2 py-0.5 text-[11px] font-medium ${
                  settings.searchEngine === engineKey
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
                }`}
              >
                {SEARCH_ENGINE_CONFIG[engineKey].label}
              </button>
            ))}
          </div>
        </form>

        {/* Desktop Frame & Chrome Extensions Quick Strip */}
        <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => togglePanel('desktop-apps')}
            className="fm-transition fm-pressable flex items-center gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <Monitor className="w-4 h-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[var(--fg-primary)]">
                Buka Aplikasi Desktop & Jendela Lokal
              </span>
              <span className="block truncate text-[12px] text-[var(--fg-secondary)]">
                Jalankan .exe atau bingkai jendela aktif di dalam tab browser
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => togglePanel('extensions')}
            className="fm-transition fm-pressable flex items-center gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <Puzzle className="w-4 h-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[var(--fg-primary)]">
                {hasMuse ? 'Ekstensi Chrome (Muse Aktif)' : 'Pasang Plugin Chrome Web Store'}
              </span>
              <span className="block truncate text-[12px] text-[var(--fg-secondary)]">
                {extensions.length > 0
                  ? `${extensions.length} ekstensi terpasang · Side Panel & kontrol tab aktif`
                  : 'Dukung Muse dari Meta, CRX3, dan ekstensi Manifest V3'}
              </span>
            </span>
          </button>
        </div>
      </section>

      {/* Pinned Apps Quick Access Grid */}
      <section aria-labelledby="launcher-apps-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="launcher-apps-heading"
            className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]"
          >
            Aplikasi & Akses Cepat
          </h2>

          <div className="flex flex-wrap items-center gap-1">
            {folders.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setSelectedFolder(folder)}
                className={`fm-transition rounded-[6px] px-2.5 py-1 text-[12px] font-medium ${
                  selectedFolder === folder
                    ? 'bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)] border border-[var(--border-hairline)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)]'
                }`}
              >
                {folder}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @3xl:grid-cols-4">
          {visibleApps.map((app) => {
            const ws = workspaces.find((w) => w.id === app.workspaceId);
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => navigateTab(tabId, app.url)}
                className="fm-transition fm-pressable group flex h-full flex-col items-start rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-[8px] text-white"
                    style={{ backgroundColor: app.color }}
                  >
                    <AppIcon name={app.icon} className="w-4 h-4" />
                  </span>
                  {ws ? (
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--fg-muted)] bg-[var(--bg-canvas)]">
                      {ws.name}
                    </span>
                  ) : null}
                </div>
                <span className="text-[14px] font-semibold text-[var(--fg-primary)]">
                  {app.name}
                </span>
                <span className="mt-1 line-clamp-2 text-[12px] leading-[1.45] text-[var(--fg-secondary)]">
                  {app.description || extractDomain(app.url)}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => openAppModal(null)}
            className="fm-transition flex min-h-[118px] flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-transparent p-4 text-center text-[13px] font-medium text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            <Plus className="w-4 h-4" />
            Tambah aplikasi kustom
          </button>
        </div>
      </section>

      {/* Secondary Columns: Recent & Web Bookmarks */}
      <section className="grid grid-cols-1 gap-6 border-t border-[var(--border-hairline)] pt-7 md:grid-cols-2">
        {settings.homeShowsRecent && !isIncognito ? (
          <div>
            <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
              Terakhir Dibuka
            </h2>
            {recentItems.length === 0 ? (
              <p className="text-[13px] text-[var(--fg-muted)]">
                Belum ada riwayat penjelajahan terbaru.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                {recentItems.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => navigateTab(tabId, entry.url)}
                      className="fm-transition flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-[var(--bg-subtle)]/70 px-2 -mx-2 rounded-[6px]"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Clock className="w-3.5 h-3.5 shrink-0 text-[var(--fg-muted)]" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-[var(--fg-primary)]">
                            {entry.title}
                          </span>
                          <span className="block truncate font-mono text-[11px] text-[var(--fg-muted)]">
                            {extractDomain(entry.url)}
                          </span>
                        </span>
                      </span>
                      <span className="tabular-nums shrink-0 font-mono text-[11px] text-[var(--fg-muted)]">
                        {formatRelativeTime(entry.visitedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-[13px] font-medium text-[var(--fg-primary)]">
              Riwayat disembunyikan
            </p>
            <p className="mt-1 text-[12px] leading-[1.55] text-[var(--fg-secondary)]">
              {isIncognito
                ? 'Tab Privat tidak membaca maupun menulis riwayat penelusuran serta cookies.'
                : 'Anda dapat mengaktifkan kembali daftar terakhir dibuka melalui menu Pengaturan.'}
            </p>
          </div>
        )}

        <div>
          <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
            Situs Web Tersimpan
          </h2>
          {quickWebLinks.length === 0 ? (
            <p className="text-[13px] text-[var(--fg-muted)]">
              Simpan bookmark website publik untuk akses satu klik.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {quickWebLinks.map((bm) => (
                <li key={bm.id}>
                  <button
                    type="button"
                    onClick={() => openTab({ url: bm.url, title: bm.title })}
                    className="fm-transition flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-[var(--bg-subtle)]/70 px-2 -mx-2 rounded-[6px]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Globe className="w-3.5 h-3.5 shrink-0 text-[var(--fg-muted)]" />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-[var(--fg-primary)]">
                          {bm.title}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-[var(--fg-muted)]">
                          {extractDomain(bm.url)}
                        </span>
                      </span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--fg-muted)]" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Keyboard Shortcut Keycaps */}
      <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--border-hairline)] pt-5 text-[12px] text-[var(--fg-muted)]">
        {[
          [`${mod}+T`, 'Tab baru'],
          [`${mod}+Shift+N`, 'Tab privat'],
          [`${mod}+L`, 'Bilah alamat'],
          [`${mod}+F`, 'Cari teks'],
          [`${mod}+W`, 'Tutup tab'],
        ].map(([keys, label]) => (
          <span key={keys} className="inline-flex items-center gap-1.5">
            <kbd className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--fg-secondary)] shadow-[0_1px_0_var(--border-hairline)]">
              {keys}
            </kbd>
            <span>{label}</span>
          </span>
        ))}
      </footer>
    </div>
  );
}
