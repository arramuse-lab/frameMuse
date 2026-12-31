import { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Info,
  Loader2,
  Minimize2,
  Monitor,
  PanelRight,
  Puzzle,
  Smartphone,
  X,
} from 'lucide-react';
import { HOME_URL, SETTINGS_URL } from '../data/seed';
import { useBrowserStore } from '../store/useBrowserStore';
import type { Tab } from '../types/browser';
import type { ElectronWebviewElement } from '../vite-env';
import {
  installExtensionByWebStore,
  isElectronRuntime,
  MOBILE_USER_AGENT_STRING,
  openExtensionSidePanelView,
  openExternalUrl,
  resolveExtensionNewTab,
  startDesktopAppSession,
  syncActiveExtensionTab,
} from '../utils/runtime';
import {
  EXTENSIONS_URL,
  extractChromeWebStoreId,
  extractDomain,
  isDesktopAppUrl,
  isInternalUrl,
  parseDesktopAppUrl,
} from '../utils/url';
import { BuiltInAppView } from './BuiltInAppView';
import { ErrorPage } from './ErrorPage';
import { ExtensionsPanel } from './ExtensionsPanel';
import { FindInPageBar } from './FindInPageBar';
import { HomeLauncher } from './HomeLauncher';
import { SettingsPanel } from './SettingsPanel';

interface ElectronWebviewFrameProps {
  tab: Tab;
  srcUrl: string;
  isDesktopFrame: boolean;
  isActive: boolean;
}

function mapElectronError(errorCode: number, errorDescription: string, url: string) {
  if (errorCode === -105 || errorDescription.includes('NAME_NOT_RESOLVED')) {
    return {
      code: 'dns' as const,
      title: 'Domain tidak ditemukan',
      description: 'Alamat server tidak dapat diresolusi DNS. Periksa penulisan domain dan coba lagi.',
      url,
      detail: `${errorDescription} (${errorCode})`,
    };
  }
  if (errorCode === -106 || errorCode === -109 || errorDescription.includes('INTERNET_DISCONNECTED')) {
    return {
      code: 'offline' as const,
      title: 'Koneksi internet terputus',
      description: 'Perangkat tidak terhubung ke jaringan. Periksa Wi-Fi atau koneksi kabel lalu muat ulang.',
      url,
      detail: `${errorDescription} (${errorCode})`,
    };
  }
  if (errorCode <= -200 && errorCode >= -219) {
    return {
      code: 'ssl' as const,
      title: 'Sertifikat keamanan SSL bermasalah',
      description: 'Koneksi aman ke server tidak dapat diverifikasi. Hindari melanjutkan ke situs yang tidak dikenal.',
      url,
      detail: `${errorDescription} (${errorCode})`,
    };
  }
  return {
    code: 'load-failed' as const,
    title: 'Halaman gagal dimuat',
    description: 'Server tujuan tidak merespons atau menolak koneksi dari frame ini.',
    url,
    detail: `${errorDescription} (${errorCode})`,
  };
}

function ElectronWebviewFrame({ tab, srcUrl, isDesktopFrame, isActive }: ElectronWebviewFrameProps) {
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const lastLoadedUrlRef = useRef<string>(srcUrl);
  const lastReloadTokenRef = useRef<number>(tab.reloadToken);
  const resolvedRequestIdRef = useRef<string | undefined>(undefined);

  const find = useBrowserStore((s) => s.find);
  const setTabLoading = useBrowserStore((s) => s.setTabLoading);
  const setTabMeta = useBrowserStore((s) => s.setTabMeta);
  const setTabError = useBrowserStore((s) => s.setTabError);
  const setTabAudible = useBrowserStore((s) => s.setTabAudible);
  const setFindMatches = useBrowserStore((s) => s.setFindMatches);
  const setTabWebContentsId = useBrowserStore((s) => s.setTabWebContentsId);

  useEffect(() => {
    const el = webviewRef.current;
    if (!el) {
      return;
    }

    const syncWebContentsIdentity = () => {
      try {
        const wcId = el.getWebContentsId();
        if (typeof wcId === 'number' && wcId > 0) {
          setTabWebContentsId(tab.id, wcId);
          if (
            tab.extensionCreateRequestId &&
            resolvedRequestIdRef.current !== tab.extensionCreateRequestId
          ) {
            resolvedRequestIdRef.current = tab.extensionCreateRequestId;
            resolveExtensionNewTab(tab.extensionCreateRequestId, wcId);
          }
          if (isActive && !tab.isIncognito) {
            syncActiveExtensionTab(tab.partition, wcId);
          }
        }
      } catch {
        // WebContents not ready yet; will retry on dom-ready.
      }
    };

    const onDomReady = () => {
      syncWebContentsIdentity();
    };
    const onStartLoading = () => setTabLoading(tab.id, true);
    const onStopLoading = () => {
      setTabLoading(tab.id, false);
      syncWebContentsIdentity();
    };
    const onTitleUpdated = (event: Event) => {
      const titleEvent = event as CustomEvent & { title?: string };
      if (titleEvent.title) {
        setTabMeta(tab.id, { title: titleEvent.title.replace(/\s+—\s+frameMuse$/i, '') });
      }
    };
    const onFaviconUpdated = (event: Event) => {
      if (isDesktopFrame) {
        return;
      }
      const faviconEvent = event as CustomEvent & { favicons?: string[] };
      const first = faviconEvent.favicons?.[0];
      if (first) {
        setTabMeta(tab.id, { favicon: first });
      }
    };
    const onDidNavigate = (event: Event) => {
      const navEvent = event as CustomEvent & { url?: string };
      if (navEvent.url) {
        lastLoadedUrlRef.current = navEvent.url;
        setTabError(tab.id, null);
        // Keep desktop-app tabs displaying their logical app URL in Omnibox & History.
        if (!isDesktopFrame) {
          setTabMeta(tab.id, { url: navEvent.url, recordInHistory: true });
        }
      }
    };
    const onFailLoad = (event: Event) => {
      const failEvent = event as CustomEvent & {
        errorCode: number;
        errorDescription: string;
        validatedURL: string;
        isMainFrame: boolean;
      };
      // ERR_ABORTED (-3) happens normally during rapid redirects or stop actions.
      if (!failEvent.isMainFrame || failEvent.errorCode === -3) {
        return;
      }
      setTabError(
        tab.id,
        mapElectronError(failEvent.errorCode, failEvent.errorDescription, failEvent.validatedURL || tab.url)
      );
    };
    const onMediaStart = () => setTabAudible(tab.id, true);
    const onMediaPause = () => setTabAudible(tab.id, false);
    const onFoundInPage = (event: Event) => {
      const foundEvent = event as CustomEvent & {
        result?: { activeMatchOrdinal: number; matches: number };
      };
      if (foundEvent.result) {
        setFindMatches(foundEvent.result.activeMatchOrdinal, foundEvent.result.matches);
      }
    };

    el.addEventListener('dom-ready', onDomReady);
    el.addEventListener('did-start-loading', onStartLoading);
    el.addEventListener('did-stop-loading', onStopLoading);
    el.addEventListener('page-title-updated', onTitleUpdated);
    el.addEventListener('page-favicon-updated', onFaviconUpdated);
    el.addEventListener('did-navigate', onDidNavigate);
    el.addEventListener('did-navigate-in-page', onDidNavigate);
    el.addEventListener('did-fail-load', onFailLoad);
    el.addEventListener('media-started-playing', onMediaStart);
    el.addEventListener('media-paused', onMediaPause);
    el.addEventListener('found-in-page', onFoundInPage);

    return () => {
      el.removeEventListener('dom-ready', onDomReady);
      el.removeEventListener('did-start-loading', onStartLoading);
      el.removeEventListener('did-stop-loading', onStopLoading);
      el.removeEventListener('page-title-updated', onTitleUpdated);
      el.removeEventListener('page-favicon-updated', onFaviconUpdated);
      el.removeEventListener('did-navigate', onDidNavigate);
      el.removeEventListener('did-navigate-in-page', onDidNavigate);
      el.removeEventListener('did-fail-load', onFailLoad);
      el.removeEventListener('media-started-playing', onMediaStart);
      el.removeEventListener('media-paused', onMediaPause);
      el.removeEventListener('found-in-page', onFoundInPage);
    };
  }, [
    tab.id,
    tab.url,
    tab.partition,
    tab.isIncognito,
    tab.extensionCreateRequestId,
    isDesktopFrame,
    isActive,
    setFindMatches,
    setTabAudible,
    setTabError,
    setTabLoading,
    setTabMeta,
    setTabWebContentsId,
  ]);

  useEffect(() => {
    if (!isActive || tab.isIncognito) {
      return;
    }
    const el = webviewRef.current;
    if (!el) {
      return;
    }
    try {
      const wcId = el.getWebContentsId();
      if (typeof wcId === 'number' && wcId > 0) {
        syncActiveExtensionTab(tab.partition, wcId);
      }
    } catch {
      // Guest webContents not yet attached.
    }
  }, [isActive, tab.partition, tab.isIncognito]);

  useEffect(() => {
    const el = webviewRef.current;
    if (!el) {
      return;
    }
    try {
      el.setZoomFactor(tab.zoom);
      el.setAudioMuted(tab.isMuted);
    } catch {
      // Webview DOM may not yet be attached on initial mount.
    }
  }, [tab.zoom, tab.isMuted]);

  useEffect(() => {
    const el = webviewRef.current;
    if (!el) {
      return;
    }
    if (srcUrl !== lastLoadedUrlRef.current) {
      lastLoadedUrlRef.current = srcUrl;
      void el.loadURL(srcUrl).catch(() => {
        // Error surfaced via did-fail-load handler.
      });
    } else if (tab.reloadToken !== lastReloadTokenRef.current) {
      lastReloadTokenRef.current = tab.reloadToken;
      try {
        el.reload();
      } catch {
        // Ignore reload if guest is not yet ready.
      }
    }
  }, [srcUrl, tab.reloadToken]);

  useEffect(() => {
    const el = webviewRef.current;
    if (!el || !isActive) {
      return;
    }
    try {
      if (find.isOpen && find.query) {
        el.findInPage(find.query, {
          forward: find.forward,
          findNext: find.requestId > 0,
          matchCase: find.matchCase,
        });
      } else {
        el.stopFindInPage('clearSelection');
      }
    } catch {
      // Guest page not attached yet.
    }
  }, [isActive, find.isOpen, find.query, find.requestId, find.forward, find.matchCase]);

  const userAgent =
    !isDesktopFrame && tab.userAgentMode === 'mobile' ? MOBILE_USER_AGENT_STRING : undefined;

  return (
    <webview
      ref={(node) => {
        webviewRef.current = node as unknown as ElectronWebviewElement | null;
      }}
      src={srcUrl}
      partition={tab.partition}
      useragent={userAgent}
      allowpopups
      className={`h-full w-full border-0 ${isDesktopFrame ? 'bg-[#0b0d10]' : 'bg-white'} ${
        isActive ? 'flex' : 'hidden'
      }`}
    />
  );
}

function DesktopAppFallbackView({ tab }: { tab: Tab }) {
  const parsed = parseDesktopAppUrl(tab.url);
  const openAppModal = useBrowserStore((s) => s.openAppModal);
  const setTabLoading = useBrowserStore((s) => s.setTabLoading);

  useEffect(() => {
    setTabLoading(tab.id, false);
  }, [tab.id, tab.url, setTabLoading]);

  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div className="fm-enter w-full max-w-[540px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)]">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
          <Monitor className="w-5 h-5" />
        </div>
        <h1 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
          {parsed?.name || tab.title || 'Aplikasi Desktop Lokal'}
        </h1>
        <p className="mt-2 text-[13px] leading-[1.6] text-[var(--fg-secondary)]">
          Tab ini terhubung ke aplikasi desktop lokal. Pada aplikasi desktop Electron{' '}
          <strong className="font-medium text-[var(--fg-primary)]">frameMuse</strong>, tab ini akan
          otomatis menjalankan berkas aplikasi, menampilkan tampilan langsungnya di dalam frame tab,
          meneruskan klik/keyboard, dan dapat dikontrol juga oleh plugin Chrome seperti Muse dari Meta.
        </p>

        {parsed?.executablePath ? (
          <div className="mt-4 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12px] text-[var(--fg-primary)] break-all">
            {parsed.executablePath}
            {parsed.args ? ` ${parsed.args}` : ''}
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAppModal(null)}
            className="fm-transition rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[12px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Kelola Aplikasi Desktop
          </button>
          <span className="text-[11px] text-[var(--fg-muted)]">
            Jalankan <code className="font-mono">npm run electron:dev</code> atau installer Windows{' '}
            <code className="font-mono">.exe</code> untuk kontrol native.
          </span>
        </div>
      </div>
    </div>
  );
}

function ChromeWebStoreBanner({ tab }: { tab: Tab }) {
  const extensions = useBrowserStore((s) => s.extensions);
  const pushToast = useBrowserStore((s) => s.pushToast);
  const togglePanel = useBrowserStore((s) => s.togglePanel);
  const [installing, setInstalling] = useState(false);

  const webStoreId = extractChromeWebStoreId(tab.url);
  if (!webStoreId) {
    return null;
  }

  const installed = extensions.find((e) => e.id === webStoreId);
  const isElectron = isElectronRuntime();

  const handleInstall = async () => {
    setInstalling(true);
    const res = await installExtensionByWebStore(tab.url);
    setInstalling(false);
    if (res.ok && res.extension) {
      pushToast(`Ekstensi "${res.extension.name}" berhasil dipasang ke frameMuse.`, 'success');
      if (res.extension.hasSidePanel) {
        await openExtensionSidePanelView({
          extensionId: res.extension.id,
          partition: tab.partition,
          webContentsId: tab.webContentsId,
        });
      }
    } else {
      pushToast(res.error ?? 'Gagal memasang ekstensi dari Chrome Web Store.', 'error');
    }
  };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--accent-soft)] px-3.5 py-2 text-[12px] text-[var(--fg-primary)]"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Puzzle className="w-4 h-4 shrink-0 text-[var(--accent)]" />
        <span className="truncate">
          {installed ? (
            <>
              Ekstensi <strong className="font-semibold">{installed.name}</strong> sudah terpasang di frameMuse.
            </>
          ) : (
            <>
              Ekstensi Chrome Web Store terdeteksi (
              <code className="font-mono text-[11px]">{webStoreId}</code>). Pasang langsung ke frameMuse.
            </>
          )}
        </span>
      </span>

      <div className="flex shrink-0 items-center gap-1.5">
        {installed ? (
          <>
            {installed.hasSidePanel ? (
              <button
                type="button"
                onClick={() =>
                  void openExtensionSidePanelView({
                    extensionId: installed.id,
                    partition: tab.partition,
                    webContentsId: tab.webContentsId,
                  })
                }
                className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 py-1 text-[11px] font-medium text-[var(--accent-fg)]"
              >
                <PanelRight className="w-3.5 h-3.5" />
                Buka Side Panel
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => togglePanel('extensions')}
              className="fm-transition rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Kelola Ekstensi
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={!isElectron || installing}
            onClick={() => void handleInstall()}
            className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 py-1 text-[11px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
          >
            {installing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {installing ? 'Memasang...' : 'Pasang ke frameMuse'}
          </button>
        )}
      </div>
    </div>
  );
}

function WebIframeFallback({ tab }: { tab: Tab }) {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const setTabLoading = useBrowserStore((s) => s.setTabLoading);

  useEffect(() => {
    setBannerDismissed(false);
    const timer = window.setTimeout(() => {
      setTabLoading(tab.id, false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [tab.id, tab.url, tab.reloadToken, setTabLoading]);

  const domain = extractDomain(tab.url);

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-canvas)]">
      {!bannerDismissed ? (
        <div
          role="note"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[12px] text-[var(--fg-secondary)]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Info className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
            <span className="truncate">
              Mode pratinjau web: jika <strong className="font-medium text-[var(--fg-primary)]">{domain}</strong> menolak dimuat karena <code className="font-mono text-[11px]">X-Frame-Options</code> / CSP, buka di tab baru atau jalankan versi desktop Electron.
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void openExternalUrl(tab.url)}
              className="fm-transition inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="w-3 h-3" />
              Buka di tab baru
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Tutup pemberitahuan frame"
              className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto p-0">
        <div
          className={`flex h-full min-h-0 flex-col overflow-hidden bg-white ${
            tab.userAgentMode === 'mobile'
              ? 'my-4 h-[calc(100%-2rem)] w-[390px] max-w-full rounded-[14px] border border-[var(--border-strong)] shadow-[var(--shadow-md)]'
              : 'w-full'
          }`}
        >
          {tab.userAgentMode === 'mobile' ? (
            <div className="flex items-center justify-center gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1 text-[11px] text-[var(--fg-muted)]">
              <Smartphone className="w-3 h-3" />
              Pratinjau Mobile (390px)
            </div>
          ) : null}
          <iframe
            key={`${tab.id}-${tab.url}-${tab.reloadToken}`}
            src={tab.url}
            title={tab.title || domain}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setTabLoading(tab.id, false)}
            className="h-full w-full flex-1 border-0 bg-white"
            style={
              tab.zoom !== 1
                ? {
                    transform: `scale(${tab.zoom})`,
                    transformOrigin: 'top left',
                    width: `${100 / tab.zoom}%`,
                    height: `${100 / tab.zoom}%`,
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Highlights matching text occurrences inside internal pages using DOM TreeWalker
 * without mutating React-managed JSX nodes via dangerouslySetInnerHTML.
 */
function useInternalFindInPage(containerRef: React.RefObject<HTMLDivElement | null>, activeTab: Tab) {
  const find = useBrowserStore((s) => s.find);
  const setFindMatches = useBrowserStore((s) => s.setFindMatches);
  const isInternal = isInternalUrl(activeTab.url) && !isDesktopAppUrl(activeTab.url);

  useEffect(() => {
    if (!isInternal || !find.isOpen || !find.query.trim()) {
      return;
    }
    const root = containerRef.current;
    if (!root) {
      return;
    }

    const needle = find.matchCase ? find.query : find.query.toLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const ranges: Range[] = [];

    let node = walker.nextNode();
    while (node) {
      const text = node.textContent ?? '';
      const haystack = find.matchCase ? text : text.toLowerCase();
      let start = 0;
      while (needle && (start = haystack.indexOf(needle, start)) !== -1) {
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + needle.length);
        ranges.push(range);
        start += needle.length;
      }
      node = walker.nextNode();
    }

    if (ranges.length === 0) {
      setFindMatches(0, 0);
      return;
    }

    const index = ((find.requestId - 1) % ranges.length + ranges.length) % ranges.length;
    const activeRange = ranges[index];
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(activeRange);
    }
    const el = activeRange.startContainer.parentElement;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFindMatches(index + 1, ranges.length);
  }, [
    containerRef,
    isInternal,
    activeTab.id,
    activeTab.url,
    find.isOpen,
    find.query,
    find.requestId,
    find.matchCase,
    setFindMatches,
  ]);
}

export function WebViewport() {
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const focusMode = useBrowserStore((s) => s.focusMode);
  const reloadTab = useBrowserStore((s) => s.reloadTab);
  const navigateTab = useBrowserStore((s) => s.navigateTab);
  const setFocusMode = useBrowserStore((s) => s.setFocusMode);
  const setTabDesktopSession = useBrowserStore((s) => s.setTabDesktopSession);
  const setTabError = useBrowserStore((s) => s.setTabError);

  const internalRef = useRef<HTMLDivElement>(null);
  const startingSessionsRef = useRef<Set<string>>(new Set());

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const isElectron = isElectronRuntime();

  useInternalFindInPage(internalRef, activeTab);

  // Bootstrap Electron loopback sessions for any desktop-app tabs missing a frameUrl.
  useEffect(() => {
    if (!isElectron) {
      return;
    }
    for (const tab of tabs) {
      if (!isDesktopAppUrl(tab.url) || tab.desktopFrameUrl || tab.error) {
        continue;
      }
      const key = `${tab.id}:${tab.url}`;
      if (startingSessionsRef.current.has(key)) {
        continue;
      }
      startingSessionsRef.current.add(key);
      const parsed = parseDesktopAppUrl(tab.url);
      void startDesktopAppSession({
        name: parsed?.name || tab.title,
        executablePath: parsed?.executablePath,
        args: parsed?.args,
        windowTitleHint: parsed?.windowTitleHint,
        hwnd: parsed?.hwnd,
        sourceId: parsed?.sourceId,
        mode: parsed?.mode ?? 'interactive',
        autoLaunch: parsed?.autoLaunch ?? true,
      })
        .then((res) => {
          startingSessionsRef.current.delete(key);
          if (res.ok && res.session) {
            setTabDesktopSession(tab.id, res.session.sessionId, res.session.frameUrl);
          } else {
            setTabError(tab.id, {
              code: 'load-failed',
              title: 'Gagal membuka sesi aplikasi desktop',
              description: res.error ?? 'Tidak dapat membuat sesi frame untuk aplikasi lokal ini.',
              url: tab.url,
            });
          }
        })
        .catch(() => {
          startingSessionsRef.current.delete(key);
        });
    }
  }, [isElectron, tabs, setTabDesktopSession, setTabError]);

  const isActiveDesktop = isDesktopAppUrl(activeTab.url);
  const isInternalPage = isInternalUrl(activeTab.url) && !isActiveDesktop;

  const webviewTabs = isElectron
    ? tabs.filter((t) => {
        if (t.error) return false;
        if (isDesktopAppUrl(t.url)) return Boolean(t.desktopFrameUrl);
        return !isInternalUrl(t.url);
      })
    : [];

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <FindInPageBar />
      <ChromeWebStoreBanner tab={activeTab} />

      {focusMode ? (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className="fm-transition fixed right-4 top-3 z-40 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 px-3 py-1.5 text-[12px] font-medium text-[var(--fg-primary)] shadow-[var(--shadow-md)] backdrop-blur-sm hover:bg-[var(--bg-subtle)]"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          Tampilkan toolbar
        </button>
      ) : null}

      {/* Keep Electron webviews (both web sites & interactive desktop app frames) mounted across tab switches */}
      {isElectron
        ? webviewTabs.map((tab) => {
            const desktopMode = isDesktopAppUrl(tab.url);
            const srcUrl = desktopMode ? tab.desktopFrameUrl! : tab.url;
            return (
              <ElectronWebviewFrame
                key={`${tab.id}-${tab.partition}-${desktopMode ? tab.desktopSessionId : 'web'}`}
                tab={tab}
                srcUrl={srcUrl}
                isDesktopFrame={desktopMode}
                isActive={tab.id === activeTab.id}
              />
            );
          })
        : null}

      {/* Loading placeholder while a desktop-app session boots in Electron */}
      {isElectron && isActiveDesktop && !activeTab.desktopFrameUrl && !activeTab.error ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#0b0d10] text-white/80">
          <Loader2 className="w-6 h-6 animate-spin text-[#60a5fa]" />
          <p className="text-[13px]">Menyiapkan frame kontrol untuk {activeTab.title}...</p>
        </div>
      ) : null}

      {/* Active internal page, error screen, or Web fallback */}
      {activeTab.error ? (
        <ErrorPage
          error={activeTab.error}
          onRetry={() => reloadTab(activeTab.id)}
          onGoHome={() => navigateTab(activeTab.id, HOME_URL)}
        />
      ) : isInternalPage ? (
        <div
          ref={internalRef}
          className="fm-scrollbar min-h-0 flex-1 overflow-y-auto"
          style={
            activeTab.zoom !== 1
              ? { fontSize: `${activeTab.zoom * 100}%` }
              : undefined
          }
        >
          {activeTab.url === HOME_URL ? (
            <HomeLauncher tabId={activeTab.id} />
          ) : activeTab.url === SETTINGS_URL ? (
            <SettingsPanel inline />
          ) : activeTab.url === EXTENSIONS_URL ? (
            <ExtensionsPanel inline />
          ) : (
            <BuiltInAppView url={activeTab.url} />
          )}
        </div>
      ) : !isElectron && isActiveDesktop ? (
        <DesktopAppFallbackView tab={activeTab} />
      ) : !isElectron ? (
        <WebIframeFallback tab={activeTab} />
      ) : null}
    </main>
  );
}
