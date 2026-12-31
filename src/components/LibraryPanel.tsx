import { useMemo, useState } from 'react';
import {
  Bookmark,
  Clock,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import { formatRelativeTime } from '../utils/runtime';
import { extractDomain, parseOmniboxInput } from '../utils/url';

interface LibraryPanelProps {
  mode: 'history' | 'bookmarks';
}

export function LibraryPanel({ mode }: LibraryPanelProps) {
  const history = useBrowserStore((s) => s.history);
  const bookmarks = useBrowserStore((s) => s.bookmarks);
  const bookmarkFolders = useBrowserStore((s) => s.bookmarkFolders);
  const settings = useBrowserStore((s) => s.settings);

  const setActivePanel = useBrowserStore((s) => s.setActivePanel);
  const openTab = useBrowserStore((s) => s.openTab);
  const deleteHistoryItem = useBrowserStore((s) => s.deleteHistoryItem);
  const clearHistory = useBrowserStore((s) => s.clearHistory);
  const addBookmark = useBrowserStore((s) => s.addBookmark);
  const deleteBookmark = useBrowserStore((s) => s.deleteBookmark);
  const addBookmarkFolder = useBrowserStore((s) => s.addBookmarkFolder);
  const deleteBookmarkFolder = useBrowserStore((s) => s.deleteBookmarkFolder);

  const [search, setSearch] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [newFolderName, setNewFolderName] = useState('');
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter(
      (h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    );
  }, [history, search]);

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookmarks.filter((b) => {
      const folderMatch = selectedFolder === 'all' || b.folderId === selectedFolder;
      const queryMatch =
        !q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q);
      return folderMatch && queryMatch;
    });
  }, [bookmarks, selectedFolder, search]);

  return (
    <aside
      aria-label={mode === 'history' ? 'Manajer Riwayat' : 'Manajer Bookmark'}
      className="fm-enter flex h-full w-full max-w-[380px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
    >
      {/* Header with mode switch */}
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActivePanel('bookmarks')}
            className={`fm-transition inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium ${
              mode === 'bookmarks'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Bookmark
          </button>
          <button
            type="button"
            onClick={() => setActivePanel('history')}
            className={`fm-transition inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium ${
              mode === 'history'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Riwayat
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActivePanel('none')}
          aria-label="Tutup panel"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search bar */}
      <div className="border-b border-[var(--border-hairline)] p-3">
        <div className="flex items-center gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5">
          <Search className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
          <label htmlFor="library-search-input" className="sr-only">
            Cari {mode === 'history' ? 'riwayat' : 'bookmark'}
          </label>
          <input
            id="library-search-input"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={mode === 'history' ? 'Cari riwayat...' : 'Cari bookmark...'}
            className="w-full bg-transparent text-[13px] focus:outline-none"
          />
        </div>

        {mode === 'history' && history.length > 0 ? (
          <div className="mt-2 flex items-center justify-between">
            <span className="tabular-nums font-mono text-[11px] text-[var(--fg-muted)]">
              {filteredHistory.length} entri
            </span>
            <button
              type="button"
              onClick={clearHistory}
              className="text-[12px] font-medium text-[var(--danger)] hover:underline"
            >
              Hapus semua riwayat
            </button>
          </div>
        ) : null}

        {mode === 'bookmarks' ? (
          <div className="mt-2.5 flex flex-col gap-2">
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSelectedFolder('all')}
                className={`rounded-[5px] px-2 py-0.5 text-[11px] font-medium ${
                  selectedFolder === 'all'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--fg-secondary)]'
                }`}
              >
                Semua
              </button>
              {bookmarkFolders.map((folder) => (
                <span
                  key={folder.id}
                  className={`inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-medium ${
                    selectedFolder === folder.id
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--fg-secondary)]'
                  }`}
                >
                  <button type="button" onClick={() => setSelectedFolder(folder.id)}>
                    {folder.name}
                  </button>
                  {bookmarkFolders.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        deleteBookmarkFolder(folder.id);
                        if (selectedFolder === folder.id) {
                          setSelectedFolder('all');
                        }
                      }}
                      aria-label={`Hapus folder ${folder.name}`}
                      className="opacity-70 hover:opacity-100"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newFolderName.trim()) {
                  addBookmarkFolder(newFolderName);
                  setNewFolderName('');
                }
              }}
              className="flex gap-1.5"
            >
              <label htmlFor="new-folder-input" className="sr-only">
                Nama folder bookmark baru
              </label>
              <input
                id="new-folder-input"
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder baru..."
                className="min-w-0 flex-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Tambah folder"
                className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px] hover:bg-[var(--bg-subtle)]"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        ) : null}
      </div>

      {/* Scrollable Items */}
      <div className="fm-scrollbar min-h-0 flex-1 overflow-y-auto p-3">
        {mode === 'history' ? (
          filteredHistory.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[var(--fg-muted)]">
              Tidak ada riwayat yang cocok.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {filteredHistory.map((item) => (
                <li
                  key={item.id}
                  className="group flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 hover:bg-[var(--bg-subtle)]"
                >
                  <button
                    type="button"
                    onClick={() => openTab({ url: item.url, title: item.title })}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-[13px] font-medium text-[var(--fg-primary)]">
                      {item.title}
                    </p>
                    <p className="tabular-nums truncate font-mono text-[11px] text-[var(--fg-muted)]">
                      {extractDomain(item.url)} · {formatRelativeTime(item.visitedAt)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteHistoryItem(item.id)}
                    aria-label={`Hapus riwayat ${item.title}`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] opacity-0 hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] group-hover:opacity-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <div className="flex flex-col gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!bmUrl.trim()) {
                  return;
                }
                const parsed = parseOmniboxInput(bmUrl, settings.searchEngine);
                if (parsed.mode === 'blocked' || parsed.mode === 'invalid') {
                  return;
                }
                addBookmark({
                  title: bmTitle || parsed.displayLabel,
                  url: parsed.url,
                  folderId:
                    selectedFolder === 'all' ? bookmarkFolders[0]?.id ?? 'folder-web' : selectedFolder,
                });
                setBmTitle('');
                setBmUrl('');
              }}
              className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
            >
              <label htmlFor="bm-title-input" className="sr-only">
                Judul bookmark
              </label>
              <input
                id="bm-title-input"
                type="text"
                value={bmTitle}
                onChange={(e) => setBmTitle(e.target.value)}
                placeholder="Judul bookmark"
                className="w-full rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="mt-1.5 flex gap-1.5">
                <label htmlFor="bm-url-input" className="sr-only">
                  URL bookmark
                </label>
                <input
                  id="bm-url-input"
                  type="text"
                  value={bmUrl}
                  onChange={(e) => setBmUrl(e.target.value)}
                  placeholder="https://contoh.id"
                  className="min-w-0 flex-1 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Tambah bookmark"
                  className="inline-flex items-center gap-1 rounded-[5px] bg-[var(--accent)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent-fg)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>

            {filteredBookmarks.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[var(--fg-muted)]">
                Belum ada bookmark pada folder ini.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {filteredBookmarks.map((bm) => {
                  const folderName =
                    bookmarkFolders.find((f) => f.id === bm.folderId)?.name ?? 'Umum';
                  return (
                    <li
                      key={bm.id}
                      className="group flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 hover:bg-[var(--bg-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => openTab({ url: bm.url, title: bm.title })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-[13px] font-medium text-[var(--fg-primary)]">
                          {bm.title}
                        </p>
                        <p className="truncate font-mono text-[11px] text-[var(--fg-muted)]">
                          {extractDomain(bm.url)} · {folderName}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBookmark(bm.id)}
                        aria-label={`Hapus bookmark ${bm.title}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] opacity-0 hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] group-hover:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
