import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Bot,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Home,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  MoreHorizontal,
  PanelLeft,
  Puzzle,
  RotateCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HOME_URL } from '../data/seed';
import { useBrowserStore } from '../store/useBrowserStore';
import {
  clearSiteStorage,
  isElectronRuntime,
  openExternalUrl,
  triggerExtensionAction,
} from '../utils/runtime';
import {
  canOpenExternally,
  classifyUrlSecurity,
  extractDomain,
  extractOrigin,
  formatUrlForDisplay,
  parseOmniboxInput,
  SEARCH_ENGINE_CONFIG,
} from '../utils/url';
import { AppIcon } from './AppIcon';

interface SuggestionItem {
  id: string;
  kind: 'direct' | 'search' | 'app' | 'bookmark' | 'history';
  title: string;
  subtitle: string;
  url: string;
  rawAction?: string;
}

export function Omnibox() {
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const settings = useBrowserStore((s) => s.settings);
  const pinnedApps = useBrowserStore((s) => s.pinnedApps);
  const bookmarks = useBrowserStore((s) => s.bookmarks);
  const history = useBrowserStore((s) => s.history);
  const downloads = useBrowserStore((s) => s.downloads);
  const focusMode = useBrowserStore((s) => s.focusMode);
  const activePanel = useBrowserStore((s) => s.activePanel);
  const omniboxFocusTick = useBrowserStore((s) => s.omniboxFocusTick);
  const blockedTrackerCount = useBrowserStore((s) => s.blockedTrackerCount);
  const extensions = useBrowserStore((s) => s.extensions);
  const cursorAgentState = useBrowserStore((s) => s.cursorAgentState);

  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const goBack = useBrowserStore((s) => s.goBack);
  const goForward = useBrowserStore((s) => s.goForward);
  const reloadTab = useBrowserStore((s) => s.reloadTab);
  const stopTab = useBrowserStore((s) => s.stopTab);
  const toggleBookmark = useBrowserStore((s) => s.toggleBookmark);
  const stepTabZoom = useBrowserStore((s) => s.stepTabZoom);
  const resetTabZoom = useBrowserStore((s) => s.resetTabZoom);
  const setTabUserAgent = useBrowserStore((s) => s.setTabUserAgent);
  const toggleSidebar = useBrowserStore((s) => s.toggleSidebar);
  const toggleFocusMode = useBrowserStore((s) => s.toggleFocusMode);
  const togglePanel = useBrowserStore((s) => s.togglePanel);
  const openFindBar = useBrowserStore((s) => s.openFindBar);
  const updateSettings = useBrowserStore((s) => s.updateSettings);
  const pushToast = useBrowserStore((s) => s.pushToast);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const enabledExtensions = extensions.filter((e) => e.enabled);

  const [inputValue, setInputValue] = useState(formatUrlForDisplay(activeTab.url));
  const [isFocused, setIsFocused] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isFocused) {
      setInputValue(formatUrlForDisplay(activeTab.url));
    }
  }, [activeTab.url, activeTab.id, isFocused]);

  useEffect(() => {
    if (omniboxFocusTick > 0) {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [omniboxFocusTick]);

  useEffect(() => {
    const onOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapperRef.current && !wrapperRef.current.contains(target)) {
        setIsFocused(false);
      }
      if (zoomRef.current && !zoomRef.current.contains(target)) {
        setZoomOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutsideClick);
    return () => window.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const suggestions = useMemo<SuggestionItem[]>(() => {
    const q = inputValue.trim().toLowerCase();
    const items: SuggestionItem[] = [];

    if (q) {
      const parsed = parseOmniboxInput(inputValue, settings.searchEngine);
      if (parsed.mode === 'desktop-app') {
        items.push({
          id: 'direct-desktop',
          kind: 'app',
          title: `Jalankan & bingkai "${parsed.displayLabel}"`,
          subtitle: parsed.desktopApp?.executablePath ?? parsed.url,
          url: parsed.url,
          rawAction: inputValue.trim(),
        });
      } else if (parsed.mode === 'url' || parsed.mode === 'internal') {
        items.push({
          id: 'direct-url',
          kind: 'direct',
          title: parsed.url,
          subtitle: 'Buka alamat langsung',
          url: parsed.url,
          rawAction: parsed.url,
        });
      } else if (parsed.mode === 'search') {
        items.push({
          id: 'direct-search',
          kind: 'search',
          title: inputValue.trim(),
          subtitle: `Cari di ${SEARCH_ENGINE_CONFIG[settings.searchEngine].label}`,
          url: parsed.url,
          rawAction: inputValue.trim(),
        });
      }
    }

    const appMatches = pinnedApps
      .filter((a) => !q || a.name.toLowerCase().includes(q) || a.url.toLowerCase().includes(q))
      .slice(0, 4)
      .map<SuggestionItem>((a) => ({
        id: `app-${a.id}`,
        kind: 'app',
        title: a.name,
        subtitle: a.url,
        url: a.url,
      }));
    items.push(...appMatches);

    const bmMatches = bookmarks
      .filter((b) => !q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q))
      .slice(0, 4)
      .map<SuggestionItem>((b) => ({
        id: `bm-${b.id}`,
        kind: 'bookmark',
        title: b.title,
        subtitle: b.url,
        url: b.url,
      }));
    items.push(...bmMatches);

    const histMatches = history
      .filter((h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q))
      .filter((h, idx, arr) => arr.findIndex((x) => x.url === h.url) === idx)
      .slice(0, 4)
      .map<SuggestionItem>((h) => ({
        id: `hist-${h.id}`,
        kind: 'history',
        title: h.title,
        subtitle: h.url,
        url: h.url,
      }));
    items.push(...histMatches);

    return items.slice(0, 9);
  }, [inputValue, pinnedApps, bookmarks, history, settings.searchEngine]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [inputValue, isFocused]);

  const security = classifyUrlSecurity(activeTab.url);
  const canGoBack = activeTab.historyIndex > 0;
  const canGoForward = activeTab.historyIndex < activeTab.historyStack.length - 1;
  const isBookmarked = bookmarks.some((b) => b.url === activeTab.url);
  const activeDownloadsCount = downloads.filter(
    (d) => d.state === 'progressing' || d.state === 'paused'
  ).length;
  const externalAllowed = canOpenExternally(activeTab.url);
  const engineLabel = SEARCH_ENGINE_CONFIG[settings.searchEngine].label;

  const submitNavigation = (raw: string) => {
    setIsFocused(false);
    inputRef.current?.blur();
    navigateTab(activeTab.id, raw);
  };

  const handleClearCurrentSite = async () => {
    setMenuOpen(false);
    const origin = extractOrigin(activeTab.url);
    const result = await clearSiteStorage(activeTab.partition, origin ?? undefined);
    if (result.error) {
      pushToast(result.error, 'info');
    } else if (result.ok) {
      pushToast(
        origin
          ? `Cache dan cookies untuk ${extractDomain(activeTab.url)} telah dihapus.`
          : 'Data sesi workspace aktif telah dibersihkan.',
        'success'
      );
    }
  };

  return (
    <div className="relative z-20 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="flex h-[46px] items-center gap-1.5 px-2.5">
        {/* Left Navigation Group */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            id="btn-toggle-sidebar"
            onClick={toggleSidebar}
            title={settings.showSidebar ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
            aria-label="Alihkan sidebar aplikasi"
            aria-pressed={settings.showSidebar}
            className="fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => goBack(activeTab.id)}
            disabled={!canGoBack}
            title="Kembali"
            aria-label="Kembali"
            className="fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] disabled:opacity-35 disabled:hover:bg-transparent"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => goForward(activeTab.id)}
            disabled={!canGoForward}
            title="Maju"
            aria-label="Maju"
            className="fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] disabled:opacity-35 disabled:hover:bg-transparent"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => (activeTab.isLoading ? stopTab(activeTab.id) : reloadTab(activeTab.id))}
            title={activeTab.isLoading ? 'Hentikan' : 'Muat ulang'}
            aria-label={activeTab.isLoading ? 'Hentikan pemuatan' : 'Muat ulang halaman'}
            className="fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            {activeTab.isLoading ? <X className="w-4 h-4" /> : <RotateCw className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => navigateTab(activeTab.id, HOME_URL)}
            title="Beranda Launcher"
            aria-label="Kembali ke beranda"
            className="fm-transition fm-pressable hidden h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] sm:flex"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Central Smart Omnibox */}
        <div ref={wrapperRef} className="relative min-w-0 flex-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const chosen = isFocused && suggestions[selectedIndex] ? suggestions[selectedIndex] : null;
              if (chosen && inputValue.trim() && chosen.kind !== 'direct' && chosen.kind !== 'search') {
                submitNavigation(chosen.url);
              } else {
                submitNavigation(inputValue);
              }
            }}
            className={[
              'fm-transition flex h-[34px] w-full items-center gap-2 rounded-[8px] border px-2.5',
              isFocused
                ? 'border-[var(--accent)] bg-[var(--bg-elevated)] shadow-[var(--shadow-sm)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]',
            ].join(' ')}
          >
            <span
              title={
                security === 'secure'
                  ? 'Koneksi terenkripsi HTTPS'
                  : security === 'insecure'
                  ? 'Koneksi HTTP tidak aman'
                  : security === 'desktop-app'
                  ? 'Frame Aplikasi Desktop Lokal'
                  : security === 'extension'
                  ? 'Halaman Ekstensi Chrome'
                  : security === 'internal'
                  ? 'Halaman internal frameMuse'
                  : 'Alamat tidak aman atau tidak valid'
              }
              className="flex shrink-0 items-center"
            >
              {security === 'secure' ? (
                <Lock className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : security === 'insecure' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning)]" />
              ) : security === 'desktop-app' ? (
                <Monitor className="w-3.5 h-3.5 text-[var(--accent)]" />
              ) : security === 'extension' ? (
                <Puzzle className="w-3.5 h-3.5 text-[var(--accent)]" />
              ) : security === 'blocked' || security === 'invalid' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--danger)]" />
              ) : (
                <LayoutGrid className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
              )}
            </span>

            <label htmlFor="omnibox-input" className="sr-only">
              Bilah alamat, aplikasi lokal, dan pencarian
            </label>
            <input
              ref={inputRef}
              id="omnibox-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={inputValue}
              onFocus={(e) => {
                setIsFocused(true);
                e.currentTarget.select();
              }}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (!isFocused) {
                  return;
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSelectedIndex((prev) =>
                    suggestions.length > 0 ? (prev + 1) % suggestions.length : 0
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSelectedIndex((prev) =>
                    suggestions.length > 0
                      ? (prev - 1 + suggestions.length) % suggestions.length
                      : 0
                  );
                } else if (e.key === 'Escape') {
                  setIsFocused(false);
                  setInputValue(formatUrlForDisplay(activeTab.url));
                  inputRef.current?.blur();
                }
              }}
              placeholder={`Ketik URL, path aplikasi (C:\\...), atau cari di ${engineLabel}...`}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none"
            />

            {inputValue && isFocused ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setInputValue('')}
                aria-label="Hapus input"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}

            {activeTab.url !== HOME_URL ? (
              <button
                type="button"
                id="btn-toggle-bookmark"
                onClick={() => toggleBookmark(activeTab.url, activeTab.title)}
                title={isBookmarked ? 'Hapus bookmark' : 'Simpan bookmark'}
                aria-label={isBookmarked ? 'Hapus bookmark' : 'Simpan ke bookmark'}
                className="fm-transition flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isBookmarked ? 'fill-[var(--accent)] text-[var(--accent)]' : ''
                  }`}
                />
              </button>
            ) : null}
          </form>

          {/* Autocomplete Dropdown */}
          {isFocused && suggestions.length > 0 ? (
            <ul
              role="listbox"
              aria-label="Saran alamat dan pencarian"
              className="fm-enter absolute left-0 right-0 top-[40px] z-40 max-h-[320px] overflow-y-auto rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-lg)] fm-scrollbar"
            >
              {suggestions.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <li key={item.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => submitNavigation(item.rawAction ?? item.url)}
                      className={[
                        'fm-transition flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-2 text-left text-[13px]',
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--fg-primary)]'
                          : 'text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)]',
                      ].join(' ')}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
                        {item.kind === 'search' ? (
                          <Search className="w-3.5 h-3.5" />
                        ) : item.kind === 'app' ? (
                          <AppIcon name="layers" className="w-3.5 h-3.5" />
                        ) : item.kind === 'bookmark' ? (
                          <Bookmark className="w-3.5 h-3.5" />
                        ) : item.kind === 'history' ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{item.title}</span>
                        <span className="block truncate font-mono text-[11px] text-[var(--fg-muted)]">
                          {item.subtitle}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>

        {/* Right Quick Action Group */}
        <div className="flex shrink-0 items-center gap-0.5">
          {/* Installed Chrome Extension Toolbar Icons */}
          {enabledExtensions.length > 0 ? (
            <div className="mr-0.5 flex items-center gap-0.5 border-r border-[var(--border-hairline)] pr-1.5">
              {enabledExtensions.slice(0, 6).map((ext) => (
                <button
                  key={ext.id}
                  type="button"
                  title={`${ext.name} — Klik untuk membuka ${ext.hasSidePanel ? 'Side Panel' : 'ekstensi'}`}
                  aria-label={`Buka ekstensi ${ext.name}`}
                  onClick={async (e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const res = await triggerExtensionAction({
                      extensionId: ext.id,
                      partition: activeTab.partition,
                      webContentsId: activeTab.webContentsId,
                      anchorRect: {
                        x: rect.x,
                        y: rect.y,
                        width: rect.width,
                        height: rect.height,
                      },
                    });
                    if (!res.ok && res.error) {
                      pushToast(res.error, 'error');
                    }
                  }}
                  className="fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  {ext.iconDataUrl ? (
                    <img
                      src={ext.iconDataUrl}
                      alt={ext.name}
                      className="h-4 w-4 rounded-[3px] object-cover"
                    />
                  ) : (
                    <Puzzle className="w-4 h-4 text-[var(--accent)]" />
                  )}
                </button>
              ))}
            </div>
          ) : null}

          {/* Built-in Multi-Provider Cursor Agent */}
          <button
            type="button"
            id="btn-cursor-agent"
            onClick={() => togglePanel('cursor-agent')}
            title="Agen Kursor AI — Gemini / ChatGPT / Ollama (Ctrl+Shift+A)"
            aria-label="Buka panel Agen Kursor AI"
            aria-pressed={activePanel === 'cursor-agent'}
            className={`fm-transition fm-pressable relative flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-[12px] font-medium ${
              activePanel === 'cursor-agent'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0" />
            <span className="hidden lg:inline">Agen AI</span>
            {cursorAgentState.status === 'running' ||
            cursorAgentState.status === 'waiting-approval' ||
            cursorAgentState.status === 'waiting-user' ? (
              <span
                className={`h-2 w-2 rounded-full ${
                  cursorAgentState.status === 'running'
                    ? 'animate-pulse bg-[var(--accent)]'
                    : 'bg-amber-500'
                }`}
              />
            ) : null}
          </button>

          {/* Desktop & Local Apps Panel */}
          <button
            type="button"
            id="btn-desktop-apps"
            onClick={() => togglePanel('desktop-apps')}
            title="Aplikasi Desktop & Jendela Lokal"
            aria-label="Buka panel aplikasi desktop dan jendela lokal"
            aria-pressed={activePanel === 'desktop-apps'}
            className={`fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] ${
              activePanel === 'desktop-apps'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Monitor className="w-4 h-4" />
          </button>

          {/* Chrome Extensions Manager */}
          <button
            type="button"
            id="btn-extensions"
            onClick={() => togglePanel('extensions')}
            title="Ekstensi & Plugin Chrome (Muse, CRX, Web Store)"
            aria-label="Buka manajer ekstensi Chrome"
            aria-pressed={activePanel === 'extensions'}
            className={`fm-transition fm-pressable relative flex h-8 w-8 items-center justify-center rounded-[6px] ${
              activePanel === 'extensions'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Puzzle className="w-4 h-4" />
            {enabledExtensions.length > 0 ? (
              <span className="tabular-nums absolute right-0.5 top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold text-[var(--accent-fg)]">
                {enabledExtensions.length}
              </span>
            ) : null}
          </button>

          {/* Zoom Popover */}
          <div ref={zoomRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setZoomOpen((prev) => !prev)}
              title="Pengaturan Zoom"
              aria-label={`Zoom halaman ${Math.round(activeTab.zoom * 100)} persen`}
              className="fm-transition fm-pressable tabular-nums flex h-8 items-center gap-1 rounded-[6px] px-2 font-mono text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
            >
              <span>{Math.round(activeTab.zoom * 100)}%</span>
            </button>
            {zoomOpen ? (
              <div className="fm-enter absolute right-0 top-[38px] z-40 flex items-center gap-1 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-md)]">
                <button
                  type="button"
                  onClick={() => stepTabZoom(activeTab.id, -1)}
                  aria-label="Perkecil tampilan"
                  className="flex h-7 w-7 items-center justify-center rounded-[5px] hover:bg-[var(--bg-subtle)]"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="tabular-nums min-w-[44px] text-center font-mono text-[12px]">
                  {Math.round(activeTab.zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => stepTabZoom(activeTab.id, 1)}
                  aria-label="Perbesar tampilan"
                  className="flex h-7 w-7 items-center justify-center rounded-[5px] hover:bg-[var(--bg-subtle)]"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => resetTabZoom(activeTab.id)}
                  className="rounded-[5px] border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-subtle)]"
                >
                  Reset
                </button>
              </div>
            ) : null}
          </div>

          {/* Downloads */}
          <button
            type="button"
            id="btn-downloads"
            onClick={() => togglePanel('downloads')}
            title="Manajer Unduhan"
            aria-label="Buka manajer unduhan"
            aria-pressed={activePanel === 'downloads'}
            className={`fm-transition fm-pressable relative flex h-8 w-8 items-center justify-center rounded-[6px] ${
              activePanel === 'downloads'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Download className="w-4 h-4" />
            {activeDownloadsCount > 0 ? (
              <span className="tabular-nums absolute right-0.5 top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold text-[var(--accent-fg)]">
                {activeDownloadsCount}
              </span>
            ) : null}
          </button>

          {/* Focus / Fullscreen Frame */}
          <button
            type="button"
            id="btn-focus-mode"
            onClick={toggleFocusMode}
            title={focusMode ? 'Keluar mode fokus' : 'Mode fokus layar penuh'}
            aria-label="Alihkan mode fokus"
            className="fm-transition fm-pressable hidden h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] md:flex"
          >
            {focusMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Open Externally */}
          {externalAllowed ? (
            <button
              type="button"
              onClick={() => void openExternalUrl(activeTab.url)}
              title="Buka di browser eksternal"
              aria-label="Buka halaman ini di browser eksternal"
              className="fm-transition fm-pressable hidden h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] sm:flex"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          ) : null}

          {/* Web Controls Menu */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              id="btn-web-controls"
              onClick={() => setMenuOpen((prev) => !prev)}
              title="Kontrol Web & Menu"
              aria-label="Buka menu kontrol web"
              className="fm-transition fm-pressable flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {menuOpen ? (
              <div
                role="menu"
                className="fm-enter absolute right-0 top-[38px] z-40 w-64 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13px] shadow-[var(--shadow-lg)]"
              >
                <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                  User-Agent Tab
                </div>
                <div className="mb-1 flex gap-1 px-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTabUserAgent(activeTab.id, 'desktop');
                      setMenuOpen(false);
                    }}
                    className={`fm-transition flex flex-1 items-center justify-center gap-1.5 rounded-[6px] py-1.5 text-[12px] font-medium ${
                      activeTab.userAgentMode === 'desktop'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTabUserAgent(activeTab.id, 'mobile');
                      setMenuOpen(false);
                    }}
                    className={`fm-transition flex flex-1 items-center justify-center gap-1.5 rounded-[6px] py-1.5 text-[12px] font-medium ${
                      activeTab.userAgentMode === 'mobile'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Mobile
                  </button>
                </div>

                <div className="my-1 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    togglePanel('desktop-apps');
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Monitor className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Aplikasi Desktop & Lokal
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    togglePanel('extensions');
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Puzzle className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Ekstensi & Plugin Chrome
                </button>

                <div className="my-1 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    updateSettings({ adBlockEnabled: !settings.adBlockEnabled });
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <span className="flex items-center gap-2">
                    <Shield className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                    Pemblokir tracker
                  </span>
                  <span className="tabular-nums font-mono text-[11px] text-[var(--fg-muted)]">
                    {settings.adBlockEnabled
                      ? isElectronRuntime()
                        ? `Aktif (${blockedTrackerCount})`
                        : 'Aktif'
                      : 'Mati'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    openFindBar();
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Search className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Cari di halaman
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleClearCurrentSite()}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Hapus cache & cookies situs
                </button>

                <div className="my-1 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    togglePanel('bookmarks');
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Manajer bookmark
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    togglePanel('history');
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Clock className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Riwayat penjelajahan
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    togglePanel('settings');
                    setMenuOpen(false);
                  }}
                  className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <Settings className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                  Pengaturan
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* HTTP Insecure Warning Strip */}
      {security === 'insecure' ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--warning-bg)] px-3 py-1.5 text-[12px] text-[var(--warning)]"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Koneksi situs ini menggunakan HTTP tanpa enkripsi. Hindari memasukkan kata sandi atau data sensitif.
          </span>
        </div>
      ) : null}

      {/* Slim Loading Progress Indicator */}
      {activeTab.isLoading ? (
        <div className="pointer-events-none h-[2px] w-full overflow-hidden bg-transparent">
          <div className="fm-loading-indicator h-full w-1/2 bg-[var(--accent)]" />
        </div>
      ) : null}
    </div>
  );
}
