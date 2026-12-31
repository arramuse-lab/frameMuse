import { create } from 'zustand';
import type {
  CursorAgentStateSnapshot,
  DesktopAppSessionInfo,
  ExtensionTabGroupEvent,
  InstalledExtensionInfo,
} from '../../electron/types';
import {
  DEFAULT_SETTINGS,
  HOME_URL,
  SEED_BOOKMARK_FOLDERS,
  SEED_BOOKMARKS,
  SEED_DOCS,
  SEED_HISTORY,
  SEED_MAIL,
  SEED_NOTES,
  SEED_PINNED_APPS,
  SEED_WORKSPACES,
} from '../data/seed';
import type {
  ActivePanel,
  Bookmark,
  DocDocument,
  DownloadRecord,
  ExtensionSidePanelState,
  FindState,
  HistoryEntry,
  MailMessage,
  NoteItem,
  PersistedState,
  PinnedApp,
  Settings,
  Tab,
  TabError,
  ToastItem,
  UserAgentMode,
  Workspace,
} from '../types/browser';
import {
  DEFAULT_WEB_AGENT_STATE,
  disposeDesktopSession,
  notifyExtensionSidePanelClosed,
  setElectronAdBlock,
  undockAllDesktopWindows,
} from '../utils/runtime';
import {
  clearPersistedState,
  loadPersistedState,
  schedulePersistState,
} from '../utils/storage';
import {
  buildDesktopAppUrl,
  type DesktopAppUrlParams,
  getInternalTitle,
  isDesktopAppUrl,
  isInternalUrl,
  parseOmniboxInput,
} from '../utils/url';

const STORAGE_VERSION = 1;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.1;

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeTab(params: {
  url: string;
  workspaceId: string;
  partition: string;
  title?: string;
  isIncognito?: boolean;
  isPinned?: boolean;
  userAgentMode?: UserAgentMode;
  extensionCreateRequestId?: string;
}): Tab {
  const url = params.url || HOME_URL;
  const resolvedTitle =
    params.title ?? (isInternalUrl(url) ? getInternalTitle(url) : url.replace(/^https?:\/\//, ''));
  return {
    id: createId('tab'),
    title: resolvedTitle,
    url,
    isPinned: params.isPinned ?? false,
    isIncognito: params.isIncognito ?? false,
    isLoading: !isInternalUrl(url) || isDesktopAppUrl(url),
    isMuted: false,
    isAudible: false,
    zoom: 1,
    userAgentMode: params.userAgentMode ?? 'desktop',
    workspaceId: params.workspaceId,
    partition: params.partition,
    historyStack: [url],
    historyIndex: 0,
    lastActiveAt: Date.now(),
    error: null,
    reloadToken: 0,
    extensionCreateRequestId: params.extensionCreateRequestId,
  };
}

function sortTabsWithPinnedFirst(tabs: Tab[]): Tab[] {
  const pinned = tabs.filter((t) => t.isPinned);
  const regular = tabs.filter((t) => !t.isPinned);
  return [...pinned, ...regular];
}

function extractPersistedSnapshot(state: BrowserStoreState): PersistedState {
  // Never persist incognito tabs or ephemeral runtime Electron handles to disk.
  const nonIncognitoTabs = state.settings.restoreSession
    ? state.tabs
        .filter((t) => !t.isIncognito)
        .map((t) => ({
          ...t,
          isLoading: false,
          error: null,
          webContentsId: undefined,
          extensionCreateRequestId: undefined,
          desktopSessionId: undefined,
          desktopFrameUrl: undefined,
          tabGroup: undefined,
        }))
    : [];
  const activeTab = nonIncognitoTabs.find((t) => t.id === state.activeTabId);

  return {
    version: STORAGE_VERSION,
    settings: state.settings,
    workspaces: state.workspaces,
    activeWorkspaceId: state.activeWorkspaceId,
    pinnedApps: state.pinnedApps,
    bookmarkFolders: state.bookmarkFolders,
    bookmarks: state.bookmarks,
    history: state.history.slice(0, 400),
    downloads: state.downloads.filter((d) => !d.isIncognito).slice(0, 120),
    tabs: nonIncognitoTabs,
    activeTabId: activeTab ? activeTab.id : nonIncognitoTabs[0]?.id ?? null,
    docs: state.docs,
    notes: state.notes,
    mail: state.mail,
  };
}

interface BrowserStoreState {
  hydrated: boolean;
  settings: Settings;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  pinnedApps: PinnedApp[];
  bookmarkFolders: { id: string; name: string }[];
  bookmarks: Bookmark[];
  history: HistoryEntry[];
  downloads: DownloadRecord[];
  tabs: Tab[];
  activeTabId: string;
  focusMode: boolean;
  activePanel: ActivePanel;
  appModalOpen: boolean;
  editingAppId: string | null;
  omniboxFocusTick: number;
  find: FindState;
  toasts: ToastItem[];
  docs: DocDocument[];
  notes: NoteItem[];
  mail: MailMessage[];
  blockedTrackerCount: number;
  extensions: InstalledExtensionInfo[];
  extensionSidePanel: ExtensionSidePanelState | null;
  desktopSessions: Record<string, DesktopAppSessionInfo>;
  cursorAgentState: CursorAgentStateSnapshot;

  hydrate: () => Promise<void>;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  setActivePanel: (panel: ActivePanel) => void;
  togglePanel: (panel: Exclude<ActivePanel, 'none'>) => void;
  toggleSidebar: () => void;
  toggleFocusMode: () => void;
  setFocusMode: (enabled: boolean) => void;
  requestOmniboxFocus: () => void;
  openAppModal: (appId?: string | null) => void;
  closeAppModal: () => void;

  // Extensions & Desktop App Sessions
  setExtensions: (extensions: InstalledExtensionInfo[]) => void;
  setExtensionSidePanel: (panel: ExtensionSidePanelState | null) => void;
  closeExtensionSidePanel: () => void;
  upsertDesktopSession: (session: DesktopAppSessionInfo) => void;
  setCursorAgentState: (agentState: CursorAgentStateSnapshot) => void;
  setTabWebContentsId: (tabId: string, webContentsId: number) => void;
  setTabDesktopSession: (tabId: string, sessionId: string, frameUrl: string) => void;
  activateTabByWebContentsId: (webContentsId: number) => void;
  closeTabByWebContentsId: (webContentsId: number) => void;
  setTabPinnedByWebContentsId: (webContentsId: number, pinned: boolean) => void;
  applyExtensionTabGroup: (event: ExtensionTabGroupEvent) => void;
  openDesktopAppTab: (config: DesktopAppUrlParams & { workspaceId?: string }) => string;

  // Tabs & Navigation
  openTab: (options?: {
    url?: string;
    title?: string;
    workspaceId?: string;
    partition?: string;
    isIncognito?: boolean;
    isPinned?: boolean;
    activate?: boolean;
    extensionCreateRequestId?: string;
  }) => string;
  openIncognitoTab: (url?: string) => string;
  closeTab: (tabId: string) => void;
  activateTab: (tabId: string) => void;
  cycleTab: (direction: 1 | -1) => void;
  duplicateTab: (tabId: string) => void;
  reorderTabs: (sourceId: string, targetId: string) => void;
  togglePinTab: (tabId: string) => void;
  toggleMuteTab: (tabId: string) => void;
  navigateTab: (tabId: string, rawInput: string) => void;
  goBack: (tabId: string) => void;
  goForward: (tabId: string) => void;
  reloadTab: (tabId: string) => void;
  stopTab: (tabId: string) => void;
  setTabLoading: (tabId: string, isLoading: boolean) => void;
  setTabMeta: (
    tabId: string,
    meta: { title?: string; url?: string; favicon?: string; recordInHistory?: boolean }
  ) => void;
  setTabAudible: (tabId: string, isAudible: boolean) => void;
  setTabError: (tabId: string, error: TabError | null) => void;
  setTabZoom: (tabId: string, zoom: number) => void;
  stepTabZoom: (tabId: string, delta: 1 | -1) => void;
  resetTabZoom: (tabId: string) => void;
  setTabUserAgent: (tabId: string, mode: UserAgentMode) => void;

  // Find in Page
  openFindBar: () => void;
  closeFindBar: () => void;
  setFindQuery: (query: string) => void;
  stepFind: (forward: boolean) => void;
  toggleFindMatchCase: () => void;
  setFindMatches: (activeMatch: number, totalMatches: number) => void;

  // Workspaces & Apps
  setActiveWorkspace: (workspaceId: string) => void;
  addWorkspace: (input: { name: string; color: string; description: string }) => Workspace;
  deleteWorkspace: (workspaceId: string) => void;
  addPinnedApp: (app: Omit<PinnedApp, 'id'>) => void;
  updatePinnedApp: (id: string, patch: Partial<Omit<PinnedApp, 'id'>>) => void;
  deletePinnedApp: (id: string) => void;

  // Bookmarks & History
  toggleBookmark: (url: string, title: string, folderId?: string) => void;
  addBookmark: (input: { title: string; url: string; folderId: string }) => void;
  updateBookmark: (id: string, patch: Partial<Omit<Bookmark, 'id'>>) => void;
  deleteBookmark: (id: string) => void;
  addBookmarkFolder: (name: string) => void;
  deleteBookmarkFolder: (folderId: string) => void;
  recordHistory: (url: string, title: string, workspaceId: string, isIncognito: boolean) => void;
  deleteHistoryItem: (id: string) => void;
  clearHistory: () => void;

  // Downloads
  upsertDownload: (record: DownloadRecord) => void;
  removeDownload: (id: string) => void;
  clearCompletedDownloads: () => void;

  // Settings & Security
  updateSettings: (patch: Partial<Settings>) => void;
  setBlockedTrackerCount: (count: number) => void;
  resetAllLocalData: () => Promise<void>;

  // Built-in Demo Apps State
  createDoc: () => string;
  updateDoc: (id: string, patch: Partial<Pick<DocDocument, 'title' | 'content'>>) => void;
  deleteDoc: (id: string) => void;
  addNote: (input: { title: string; body: string; tag: string }) => void;
  toggleNoteDone: (id: string) => void;
  deleteNote: (id: string) => void;
  markMailRead: (id: string, unread?: boolean) => void;
  archiveMail: (id: string) => void;
  sendReplyMail: (original: MailMessage, replyText: string) => void;
}

const initialTab = makeTab({
  url: HOME_URL,
  workspaceId: SEED_WORKSPACES[0].id,
  partition: SEED_WORKSPACES[0].partition,
  title: 'Tab Baru',
});

function persistAfterUpdate(get: () => BrowserStoreState): void {
  const snapshot = extractPersistedSnapshot(get());
  schedulePersistState(snapshot);
}

export const useBrowserStore = create<BrowserStoreState>((set, get) => ({
  hydrated: false,
  settings: DEFAULT_SETTINGS,
  workspaces: SEED_WORKSPACES,
  activeWorkspaceId: SEED_WORKSPACES[0].id,
  pinnedApps: SEED_PINNED_APPS,
  bookmarkFolders: SEED_BOOKMARK_FOLDERS,
  bookmarks: SEED_BOOKMARKS,
  history: SEED_HISTORY,
  downloads: [],
  tabs: [initialTab],
  activeTabId: initialTab.id,
  focusMode: false,
  activePanel: 'none',
  appModalOpen: false,
  editingAppId: null,
  omniboxFocusTick: 0,
  find: {
    isOpen: false,
    query: '',
    activeMatch: 0,
    totalMatches: 0,
    requestId: 0,
    forward: true,
    matchCase: false,
  },
  toasts: [],
  docs: SEED_DOCS,
  notes: SEED_NOTES,
  mail: SEED_MAIL,
  blockedTrackerCount: 0,
  extensions: [],
  extensionSidePanel: null,
  desktopSessions: {},
  cursorAgentState: DEFAULT_WEB_AGENT_STATE,

  hydrate: async () => {
    const saved = await loadPersistedState();
    if (!saved) {
      set({ hydrated: true });
      return;
    }

    const settings: Settings = { ...DEFAULT_SETTINGS, ...saved.settings };
    const workspaces =
      saved.workspaces && saved.workspaces.length > 0 ? saved.workspaces : SEED_WORKSPACES;
    const activeWorkspaceId = workspaces.some((w) => w.id === saved.activeWorkspaceId)
      ? (saved.activeWorkspaceId as string)
      : workspaces[0].id;
    const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

    let tabs: Tab[] = [];
    if (settings.restoreSession && saved.tabs && saved.tabs.length > 0) {
      tabs = saved.tabs
        .filter((t) => !t.isIncognito)
        .map((t) => ({
          ...t,
          isLoading: false,
          error: null,
          isAudible: false,
          webContentsId: undefined,
          extensionCreateRequestId: undefined,
          desktopSessionId: undefined,
          desktopFrameUrl: undefined,
        }));
    }
    if (tabs.length === 0) {
      tabs = [
        makeTab({
          url: HOME_URL,
          workspaceId: activeWs.id,
          partition: activeWs.partition,
          userAgentMode: settings.defaultUserAgent,
        }),
      ];
    }
    const activeTabId = tabs.some((t) => t.id === saved.activeTabId)
      ? (saved.activeTabId as string)
      : tabs[0].id;

    set({
      hydrated: true,
      settings,
      workspaces,
      activeWorkspaceId,
      pinnedApps: saved.pinnedApps && saved.pinnedApps.length > 0 ? saved.pinnedApps : SEED_PINNED_APPS,
      bookmarkFolders:
        saved.bookmarkFolders && saved.bookmarkFolders.length > 0
          ? saved.bookmarkFolders
          : SEED_BOOKMARK_FOLDERS,
      bookmarks: saved.bookmarks ?? SEED_BOOKMARKS,
      history: saved.history ?? SEED_HISTORY,
      downloads: saved.downloads ?? [],
      tabs: sortTabsWithPinnedFirst(tabs),
      activeTabId,
      docs: saved.docs && saved.docs.length > 0 ? saved.docs : SEED_DOCS,
      notes: saved.notes && saved.notes.length > 0 ? saved.notes : SEED_NOTES,
      mail: saved.mail && saved.mail.length > 0 ? saved.mail : SEED_MAIL,
    });

    void setElectronAdBlock(settings.adBlockEnabled);
  },

  pushToast: (message, tone = 'info') => {
    const id = createId('toast');
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, message, tone }],
    }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3200);
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  setActivePanel: (panel) => {
    if (panel !== 'none') {
      undockAllDesktopWindows();
    }
    set({ activePanel: panel });
  },

  togglePanel: (panel) => {
    const next = get().activePanel === panel ? 'none' : panel;
    if (next !== 'none') {
      undockAllDesktopWindows();
    }
    set({ activePanel: next });
  },

  toggleSidebar: () => {
    set((state) => ({
      settings: { ...state.settings, showSidebar: !state.settings.showSidebar },
    }));
    persistAfterUpdate(get);
  },

  toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
  setFocusMode: (enabled) => set({ focusMode: enabled }),
  requestOmniboxFocus: () =>
    set((state) => ({
      focusMode: false,
      omniboxFocusTick: state.omniboxFocusTick + 1,
    })),

  openAppModal: (appId = null) => {
    undockAllDesktopWindows();
    set({ appModalOpen: true, editingAppId: appId });
  },
  closeAppModal: () => set({ appModalOpen: false, editingAppId: null }),

  setExtensions: (extensions) => set({ extensions }),

  setExtensionSidePanel: (panel) => {
    if (panel) {
      undockAllDesktopWindows();
    }
    set({ extensionSidePanel: panel });
  },

  closeExtensionSidePanel: () => {
    const current = get().extensionSidePanel;
    if (current) {
      void notifyExtensionSidePanelClosed({
        extensionId: current.extensionId,
        partition: current.partition,
      });
    }
    set({ extensionSidePanel: null });
  },

  upsertDesktopSession: (session) => {
    set((state) => ({
      desktopSessions: {
        ...state.desktopSessions,
        [session.sessionId]: session,
      },
      tabs: state.tabs.map((t) =>
        t.desktopSessionId === session.sessionId
          ? {
              ...t,
              title: session.windowTitle || session.name || t.title,
              isLoading: session.status === 'launching',
            }
          : t
      ),
    }));
  },

  setCursorAgentState: (agentState) => {
    set({ cursorAgentState: agentState });
  },

  setTabWebContentsId: (tabId, webContentsId) => {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, webContentsId, extensionCreateRequestId: undefined } : t
      ),
    }));
  },

  setTabDesktopSession: (tabId, sessionId, frameUrl) => {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? { ...t, desktopSessionId: sessionId, desktopFrameUrl: frameUrl, isLoading: false }
          : t
      ),
    }));
  },

  activateTabByWebContentsId: (webContentsId) => {
    const match = get().tabs.find((t) => t.webContentsId === webContentsId);
    if (match) {
      get().activateTab(match.id);
    }
  },

  closeTabByWebContentsId: (webContentsId) => {
    const match = get().tabs.find((t) => t.webContentsId === webContentsId);
    if (match) {
      get().closeTab(match.id);
    }
  },

  setTabPinnedByWebContentsId: (webContentsId, pinned) => {
    set((state) => ({
      tabs: sortTabsWithPinnedFirst(
        state.tabs.map((t) => (t.webContentsId === webContentsId ? { ...t, isPinned: pinned } : t))
      ),
    }));
    persistAfterUpdate(get);
  },

  applyExtensionTabGroup: (event) => {
    const memberSet = new Set(event.webContentsIds);
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (event.removed && t.tabGroup?.id === event.groupId) {
          return { ...t, tabGroup: undefined };
        }
        if (t.webContentsId !== undefined && memberSet.has(t.webContentsId)) {
          return {
            ...t,
            tabGroup: {
              id: event.groupId,
              title: event.title,
              color: event.color,
            },
          };
        }
        if (t.tabGroup?.id === event.groupId && (t.webContentsId === undefined || !memberSet.has(t.webContentsId))) {
          return { ...t, tabGroup: undefined };
        }
        return t;
      }),
    }));
  },

  openDesktopAppTab: (config) => {
    const url = buildDesktopAppUrl(config);
    const state = get();
    const existing = state.tabs.find(
      (t) =>
        !t.isIncognito &&
        isDesktopAppUrl(t.url) &&
        (t.url === url ||
          (config.hwnd && t.url.includes(`hwnd=${encodeURIComponent(config.hwnd)}`)) ||
          (config.executablePath &&
            t.url.toLowerCase().includes(encodeURIComponent(config.executablePath).toLowerCase())))
    );
    if (existing) {
      get().activateTab(existing.id);
      return existing.id;
    }
    return get().openTab({
      url,
      title: config.name || config.windowTitleHint || 'Aplikasi Desktop',
      workspaceId: config.workspaceId,
    });
  },

  openTab: (options = {}) => {
    undockAllDesktopWindows();
    const state = get();
    const isIncognito = Boolean(options.isIncognito);
    const workspace =
      state.workspaces.find((w) => w.id === (options.workspaceId ?? state.activeWorkspaceId)) ??
      state.workspaces[0];
    const partition = isIncognito
      ? `incognito-${createId('s')}`
      : options.partition ?? workspace.partition;
    const targetUrl = options.url ?? HOME_URL;

    const parsed = parseOmniboxInput(targetUrl, state.settings.searchEngine);
    const resolvedUrl =
      targetUrl === 'about:blank'
        ? 'about:blank'
        : parsed.mode === 'blocked' || parsed.mode === 'invalid'
        ? targetUrl
        : parsed.url;

    const tab = makeTab({
      url: resolvedUrl,
      title: options.title ?? (parsed.mode === 'desktop-app' ? parsed.displayLabel : undefined),
      workspaceId: workspace.id,
      partition,
      isIncognito,
      isPinned: options.isPinned,
      userAgentMode: state.settings.defaultUserAgent,
      extensionCreateRequestId: options.extensionCreateRequestId,
    });

    if (targetUrl !== 'about:blank' && (parsed.mode === 'blocked' || parsed.mode === 'invalid')) {
      tab.isLoading = false;
      tab.error = {
        code: parsed.mode === 'blocked' ? 'blocked-scheme' : 'invalid-url',
        title:
          parsed.mode === 'blocked'
            ? 'Skema URL diblokir demi keamanan'
            : 'Alamat URL tidak valid',
        description:
          parsed.reason ?? 'Periksa kembali alamat yang dimasukkan sebelum membuka halaman.',
        url: targetUrl,
      };
    }

    set((prev) => ({
      tabs: sortTabsWithPinnedFirst([...prev.tabs, tab]),
      activeTabId: options.activate === false ? prev.activeTabId : tab.id,
      activeWorkspaceId: workspace.id,
      find: { ...prev.find, isOpen: false },
    }));

    if ((isInternalUrl(tab.url) || isDesktopAppUrl(tab.url)) && tab.url !== HOME_URL) {
      get().recordHistory(tab.url, tab.title, workspace.id, isIncognito);
    }
    persistAfterUpdate(get);
    return tab.id;
  },

  openIncognitoTab: (url = HOME_URL) => {
    const id = get().openTab({ url, isIncognito: true, title: url === HOME_URL ? 'Tab Privat' : undefined });
    get().pushToast('Tab Privat dibuka. Riwayat dan cookies tidak disimpan.', 'info');
    return id;
  },

  closeTab: (tabId) => {
    const state = get();
    const index = state.tabs.findIndex((t) => t.id === tabId);
    if (index === -1) {
      return;
    }

    const closing = state.tabs[index];
    if (closing.desktopSessionId) {
      disposeDesktopSession(closing.desktopSessionId);
    }
    undockAllDesktopWindows();

    const remaining = state.tabs.filter((t) => t.id !== tabId);
    if (remaining.length === 0) {
      const ws =
        state.workspaces.find((w) => w.id === state.activeWorkspaceId) ?? state.workspaces[0];
      const replacement = makeTab({
        url: HOME_URL,
        workspaceId: ws.id,
        partition: ws.partition,
        userAgentMode: state.settings.defaultUserAgent,
      });
      set({ tabs: [replacement], activeTabId: replacement.id, find: { ...state.find, isOpen: false } });
      persistAfterUpdate(get);
      return;
    }

    const nextActiveId =
      state.activeTabId === tabId
        ? remaining[Math.min(index, remaining.length - 1)].id
        : state.activeTabId;

    set({ tabs: remaining, activeTabId: nextActiveId, find: { ...state.find, isOpen: false } });
    persistAfterUpdate(get);
  },

  activateTab: (tabId) => {
    const target = get().tabs.find((t) => t.id === tabId);
    if (!target) {
      return;
    }
    if (get().activeTabId !== tabId) {
      undockAllDesktopWindows();
    }
    set((state) => ({
      activeTabId: tabId,
      activeWorkspaceId: target.workspaceId,
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, lastActiveAt: Date.now() } : t)),
      find: { ...state.find, activeMatch: 0, totalMatches: 0 },
    }));
    persistAfterUpdate(get);
  },

  cycleTab: (direction) => {
    const state = get();
    if (state.tabs.length <= 1) {
      return;
    }
    const currentIndex = state.tabs.findIndex((t) => t.id === state.activeTabId);
    const nextIndex = (currentIndex + direction + state.tabs.length) % state.tabs.length;
    get().activateTab(state.tabs[nextIndex].id);
  },

  duplicateTab: (tabId) => {
    const source = get().tabs.find((t) => t.id === tabId);
    if (!source) {
      return;
    }
    get().openTab({
      url: source.url,
      title: source.title,
      workspaceId: source.workspaceId,
      partition: source.isIncognito ? undefined : source.partition,
      isIncognito: source.isIncognito,
    });
  },

  reorderTabs: (sourceId, targetId) => {
    if (sourceId === targetId) {
      return;
    }
    set((state) => {
      const next = [...state.tabs];
      const sourceIndex = next.findIndex((t) => t.id === sourceId);
      const targetIndex = next.findIndex((t) => t.id === targetId);
      if (sourceIndex === -1 || targetIndex === -1) {
        return state;
      }
      const [moved] = next.splice(sourceIndex, 1);
      // Preserve pinned zone boundary cleanly.
      moved.isPinned = next[targetIndex]?.isPinned ?? moved.isPinned;
      next.splice(targetIndex, 0, moved);
      return { tabs: sortTabsWithPinnedFirst(next) };
    });
    persistAfterUpdate(get);
  },

  togglePinTab: (tabId) => {
    set((state) => ({
      tabs: sortTabsWithPinnedFirst(
        state.tabs.map((t) => (t.id === tabId ? { ...t, isPinned: !t.isPinned } : t))
      ),
    }));
    persistAfterUpdate(get);
  },

  toggleMuteTab: (tabId) => {
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isMuted: !t.isMuted } : t)),
    }));
    persistAfterUpdate(get);
  },

  navigateTab: (tabId, rawInput) => {
    const state = get();
    const target = state.tabs.find((t) => t.id === tabId);
    if (!target) {
      return;
    }

    const parsed = parseOmniboxInput(rawInput, state.settings.searchEngine);
    if (parsed.mode === 'blocked' || parsed.mode === 'invalid') {
      set((prev) => ({
        tabs: prev.tabs.map((t) =>
          t.id === tabId
            ? {
                ...t,
                url: rawInput.trim(),
                title: parsed.mode === 'blocked' ? 'Akses diblokir' : 'URL tidak valid',
                isLoading: false,
                error: {
                  code: parsed.mode === 'blocked' ? 'blocked-scheme' : 'invalid-url',
                  title:
                    parsed.mode === 'blocked'
                      ? 'Skema URL diblokir demi keamanan'
                      : 'Alamat URL tidak valid',
                  description:
                    parsed.reason ?? 'Gunakan alamat http://, https://, path aplikasi lokal, atau kata kunci pencarian.',
                  url: rawInput.trim(),
                },
              }
            : t
        ),
      }));
      return;
    }

    if (target.desktopSessionId && target.url !== parsed.url) {
      disposeDesktopSession(target.desktopSessionId);
    }

    const nextHistory = target.historyStack.slice(0, target.historyIndex + 1);
    if (nextHistory[nextHistory.length - 1] !== parsed.url) {
      nextHistory.push(parsed.url);
    }
    const nextTitle =
      parsed.mode === 'internal' || parsed.mode === 'desktop-app'
        ? parsed.displayLabel
        : parsed.mode === 'search'
        ? rawInput.trim()
        : parsed.displayLabel;

    set((prev) => ({
      tabs: prev.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              url: parsed.url,
              title: nextTitle,
              favicon: undefined,
              isLoading: !isInternalUrl(parsed.url) || parsed.mode === 'desktop-app',
              error: null,
              historyStack: nextHistory,
              historyIndex: nextHistory.length - 1,
              lastActiveAt: Date.now(),
              reloadToken: t.reloadToken + 1,
              desktopSessionId: parsed.url === t.url ? t.desktopSessionId : undefined,
              desktopFrameUrl: parsed.url === t.url ? t.desktopFrameUrl : undefined,
            }
          : t
      ),
    }));

    if (parsed.url !== HOME_URL) {
      get().recordHistory(parsed.url, nextTitle, target.workspaceId, target.isIncognito);
    }
    persistAfterUpdate(get);
  },

  goBack: (tabId) => {
    const target = get().tabs.find((t) => t.id === tabId);
    if (!target || target.historyIndex <= 0) {
      return;
    }
    const nextIndex = target.historyIndex - 1;
    const nextUrl = target.historyStack[nextIndex];
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              url: nextUrl,
              title: isInternalUrl(nextUrl) ? getInternalTitle(nextUrl) : nextUrl.replace(/^https?:\/\//, ''),
              historyIndex: nextIndex,
              error: null,
              isLoading: !isInternalUrl(nextUrl),
            }
          : t
      ),
    }));
    persistAfterUpdate(get);
  },

  goForward: (tabId) => {
    const target = get().tabs.find((t) => t.id === tabId);
    if (!target || target.historyIndex >= target.historyStack.length - 1) {
      return;
    }
    const nextIndex = target.historyIndex + 1;
    const nextUrl = target.historyStack[nextIndex];
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              url: nextUrl,
              title: isInternalUrl(nextUrl) ? getInternalTitle(nextUrl) : nextUrl.replace(/^https?:\/\//, ''),
              historyIndex: nextIndex,
              error: null,
              isLoading: !isInternalUrl(nextUrl),
            }
          : t
      ),
    }));
    persistAfterUpdate(get);
  },

  reloadTab: (tabId) => {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              error: null,
              isLoading: !isInternalUrl(t.url),
              reloadToken: t.reloadToken + 1,
            }
          : t
      ),
    }));
  },

  stopTab: (tabId) => {
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isLoading: false } : t)),
    }));
  },

  setTabLoading: (tabId, isLoading) => {
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isLoading } : t)),
    }));
  },

  setTabMeta: (tabId, meta) => {
    const target = get().tabs.find((t) => t.id === tabId);
    if (!target) {
      return;
    }
    const nextUrl = meta.url ?? target.url;
    const nextTitle = meta.title?.trim() || target.title;

    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId) {
          return t;
        }
        let historyStack = t.historyStack;
        let historyIndex = t.historyIndex;
        if (meta.url && meta.url !== t.url && meta.url !== t.historyStack[t.historyIndex]) {
          historyStack = [...t.historyStack.slice(0, t.historyIndex + 1), meta.url];
          historyIndex = historyStack.length - 1;
        }
        return {
          ...t,
          url: nextUrl,
          title: nextTitle,
          favicon: meta.favicon ?? t.favicon,
          historyStack,
          historyIndex,
        };
      }),
    }));

    if (meta.recordInHistory && nextUrl !== HOME_URL) {
      get().recordHistory(nextUrl, nextTitle, target.workspaceId, target.isIncognito);
    }
    persistAfterUpdate(get);
  },

  setTabAudible: (tabId, isAudible) => {
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, isAudible } : t)),
    }));
  },

  setTabError: (tabId, error) => {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId ? { ...t, error, isLoading: false } : t
      ),
    }));
  },

  setTabZoom: (tabId, zoom) => {
    const clamped = Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 10) / 10;
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, zoom: clamped } : t)),
    }));
    persistAfterUpdate(get);
  },

  stepTabZoom: (tabId, delta) => {
    const target = get().tabs.find((t) => t.id === tabId);
    if (!target) {
      return;
    }
    get().setTabZoom(tabId, target.zoom + delta * ZOOM_STEP);
  },

  resetTabZoom: (tabId) => {
    get().setTabZoom(tabId, 1);
  },

  setTabUserAgent: (tabId, mode) => {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              userAgentMode: mode,
              reloadToken: t.reloadToken + 1,
            }
          : t
      ),
    }));
    get().pushToast(
      `User-Agent tab diubah ke mode ${mode === 'mobile' ? 'Mobile' : 'Desktop'}.`,
      'info'
    );
    persistAfterUpdate(get);
  },

  openFindBar: () =>
    set((state) => ({
      find: { ...state.find, isOpen: true },
    })),

  closeFindBar: () =>
    set((state) => ({
      find: {
        ...state.find,
        isOpen: false,
        activeMatch: 0,
        totalMatches: 0,
      },
    })),

  setFindQuery: (query) =>
    set((state) => ({
      find: {
        ...state.find,
        query,
        forward: true,
        requestId: state.find.requestId + 1,
      },
    })),

  stepFind: (forward) =>
    set((state) => ({
      find: {
        ...state.find,
        forward,
        requestId: state.find.requestId + 1,
      },
    })),

  toggleFindMatchCase: () =>
    set((state) => ({
      find: {
        ...state.find,
        matchCase: !state.find.matchCase,
        requestId: state.find.requestId + 1,
      },
    })),

  setFindMatches: (activeMatch, totalMatches) =>
    set((state) => ({
      find: { ...state.find, activeMatch, totalMatches },
    })),

  setActiveWorkspace: (workspaceId) => {
    const exists = get().workspaces.some((w) => w.id === workspaceId);
    if (!exists) {
      return;
    }
    set({ activeWorkspaceId: workspaceId });
    persistAfterUpdate(get);
  },

  addWorkspace: ({ name, color, description }) => {
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 18) || 'profil';
    const ws: Workspace = {
      id: createId('ws'),
      name: name.trim(),
      partition: `persist:ws-${slug}-${Math.random().toString(36).slice(2, 5)}`,
      color,
      description: description.trim() || 'Profil sesi terpisah.',
    };
    set((state) => ({ workspaces: [...state.workspaces, ws] }));
    persistAfterUpdate(get);
    get().pushToast(`Workspace "${ws.name}" dibuat dengan sesi terpisah.`, 'success');
    return ws;
  },

  deleteWorkspace: (workspaceId) => {
    const state = get();
    const target = state.workspaces.find((w) => w.id === workspaceId);
    if (!target || target.isDefault || state.workspaces.length <= 1) {
      return;
    }
    const fallback = state.workspaces.find((w) => w.isDefault) ?? state.workspaces[0];
    set({
      workspaces: state.workspaces.filter((w) => w.id !== workspaceId),
      activeWorkspaceId:
        state.activeWorkspaceId === workspaceId ? fallback.id : state.activeWorkspaceId,
      pinnedApps: state.pinnedApps.map((app) =>
        app.workspaceId === workspaceId ? { ...app, workspaceId: fallback.id } : app
      ),
    });
    persistAfterUpdate(get);
    get().pushToast(`Workspace "${target.name}" dihapus.`, 'info');
  },

  addPinnedApp: (app) => {
    const created: PinnedApp = { ...app, id: createId('app') };
    set((state) => ({ pinnedApps: [...state.pinnedApps, created] }));
    persistAfterUpdate(get);
    get().pushToast(`Aplikasi "${created.name}" ditambahkan ke Dock.`, 'success');
  },

  updatePinnedApp: (id, patch) => {
    set((state) => ({
      pinnedApps: state.pinnedApps.map((app) => (app.id === id ? { ...app, ...patch } : app)),
    }));
    persistAfterUpdate(get);
    get().pushToast('Perubahan aplikasi disimpan.', 'success');
  },

  deletePinnedApp: (id) => {
    const target = get().pinnedApps.find((a) => a.id === id);
    set((state) => ({ pinnedApps: state.pinnedApps.filter((a) => a.id !== id) }));
    persistAfterUpdate(get);
    if (target) {
      get().pushToast(`"${target.name}" dihapus dari Dock.`, 'info');
    }
  },

  toggleBookmark: (url, title, folderId = 'folder-web') => {
    const state = get();
    const existing = state.bookmarks.find((b) => b.url === url);
    if (existing) {
      set({ bookmarks: state.bookmarks.filter((b) => b.id !== existing.id) });
      persistAfterUpdate(get);
      get().pushToast('Bookmark dihapus.', 'info');
      return;
    }
    const targetFolder = state.bookmarkFolders.some((f) => f.id === folderId)
      ? folderId
      : state.bookmarkFolders[0]?.id ?? 'folder-web';
    const created: Bookmark = {
      id: createId('bm'),
      title: title || url,
      url,
      folderId: targetFolder,
      createdAt: Date.now(),
    };
    set({ bookmarks: [created, ...state.bookmarks] });
    persistAfterUpdate(get);
    get().pushToast('Bookmark disimpan.', 'success');
  },

  addBookmark: (input) => {
    const created: Bookmark = {
      id: createId('bm'),
      title: input.title.trim() || input.url,
      url: input.url.trim(),
      folderId: input.folderId,
      createdAt: Date.now(),
    };
    set((state) => ({ bookmarks: [created, ...state.bookmarks] }));
    persistAfterUpdate(get);
    get().pushToast('Bookmark baru ditambahkan.', 'success');
  },

  updateBookmark: (id, patch) => {
    set((state) => ({
      bookmarks: state.bookmarks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
    persistAfterUpdate(get);
  },

  deleteBookmark: (id) => {
    set((state) => ({ bookmarks: state.bookmarks.filter((b) => b.id !== id) }));
    persistAfterUpdate(get);
  },

  addBookmarkFolder: (name) => {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    set((state) => ({
      bookmarkFolders: [...state.bookmarkFolders, { id: createId('folder'), name: trimmed }],
    }));
    persistAfterUpdate(get);
  },

  deleteBookmarkFolder: (folderId) => {
    const state = get();
    if (state.bookmarkFolders.length <= 1) {
      return;
    }
    const fallbackId = state.bookmarkFolders.find((f) => f.id !== folderId)?.id ?? '';
    set({
      bookmarkFolders: state.bookmarkFolders.filter((f) => f.id !== folderId),
      bookmarks: state.bookmarks.map((b) =>
        b.folderId === folderId ? { ...b, folderId: fallbackId } : b
      ),
    });
    persistAfterUpdate(get);
  },

  recordHistory: (url, title, workspaceId, isIncognito) => {
    if (isIncognito || !url || url === HOME_URL) {
      return;
    }
    set((state) => {
      const latest = state.history[0];
      if (latest && latest.url === url && Date.now() - latest.visitedAt < 10000) {
        return state;
      }
      const entry: HistoryEntry = {
        id: createId('hist'),
        title: title || url,
        url,
        visitedAt: Date.now(),
        workspaceId,
      };
      return { history: [entry, ...state.history].slice(0, 400) };
    });
    persistAfterUpdate(get);
  },

  deleteHistoryItem: (id) => {
    set((state) => ({ history: state.history.filter((h) => h.id !== id) }));
    persistAfterUpdate(get);
  },

  clearHistory: () => {
    set({ history: [] });
    persistAfterUpdate(get);
    get().pushToast('Seluruh riwayat penjelajahan telah dihapus.', 'info');
  },

  upsertDownload: (record) => {
    set((state) => {
      const exists = state.downloads.some((d) => d.id === record.id);
      const next = exists
        ? state.downloads.map((d) => (d.id === record.id ? record : d))
        : [record, ...state.downloads];
      return { downloads: next.slice(0, 120) };
    });
    if (!record.isIncognito) {
      persistAfterUpdate(get);
    }
  },

  removeDownload: (id) => {
    set((state) => ({ downloads: state.downloads.filter((d) => d.id !== id) }));
    persistAfterUpdate(get);
  },

  clearCompletedDownloads: () => {
    set((state) => ({
      downloads: state.downloads.filter((d) => d.state === 'progressing' || d.state === 'paused'),
    }));
    persistAfterUpdate(get);
  },

  updateSettings: (patch) => {
    set((state) => ({ settings: { ...state.settings, ...patch } }));
    if (patch.adBlockEnabled !== undefined) {
      void setElectronAdBlock(patch.adBlockEnabled);
    }
    persistAfterUpdate(get);
  },

  setBlockedTrackerCount: (count) => set({ blockedTrackerCount: count }),

  resetAllLocalData: async () => {
    await clearPersistedState();
    const ws = SEED_WORKSPACES[0];
    const homeTab = makeTab({
      url: HOME_URL,
      workspaceId: ws.id,
      partition: ws.partition,
    });
    set({
      settings: DEFAULT_SETTINGS,
      workspaces: SEED_WORKSPACES,
      activeWorkspaceId: ws.id,
      pinnedApps: SEED_PINNED_APPS,
      bookmarkFolders: SEED_BOOKMARK_FOLDERS,
      bookmarks: SEED_BOOKMARKS,
      history: SEED_HISTORY,
      downloads: [],
      tabs: [homeTab],
      activeTabId: homeTab.id,
      docs: SEED_DOCS,
      notes: SEED_NOTES,
      mail: SEED_MAIL,
    });
    get().pushToast('Data lokal dikembalikan ke konfigurasi awal.', 'info');
  },

  createDoc: () => {
    const created: DocDocument = {
      id: createId('doc'),
      title: 'Dokumen Tanpa Judul',
      content: '',
      updatedAt: Date.now(),
    };
    set((state) => ({ docs: [created, ...state.docs] }));
    persistAfterUpdate(get);
    return created.id;
  },

  updateDoc: (id, patch) => {
    set((state) => ({
      docs: state.docs.map((doc) =>
        doc.id === id ? { ...doc, ...patch, updatedAt: Date.now() } : doc
      ),
    }));
    persistAfterUpdate(get);
  },

  deleteDoc: (id) => {
    set((state) => ({ docs: state.docs.filter((doc) => doc.id !== id) }));
    persistAfterUpdate(get);
  },

  addNote: ({ title, body, tag }) => {
    const created: NoteItem = {
      id: createId('note'),
      title: title.trim() || 'Catatan baru',
      body: body.trim(),
      tag: tag.trim() || 'Umum',
      done: false,
      updatedAt: Date.now(),
    };
    set((state) => ({ notes: [created, ...state.notes] }));
    persistAfterUpdate(get);
  },

  toggleNoteDone: (id) => {
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, done: !n.done, updatedAt: Date.now() } : n
      ),
    }));
    persistAfterUpdate(get);
  },

  deleteNote: (id) => {
    set((state) => ({ notes: state.notes.filter((n) => n.id !== id) }));
    persistAfterUpdate(get);
  },

  markMailRead: (id, unread = false) => {
    set((state) => ({
      mail: state.mail.map((m) => (m.id === id ? { ...m, unread } : m)),
    }));
    persistAfterUpdate(get);
  },

  archiveMail: (id) => {
    set((state) => ({
      mail: state.mail.map((m) =>
        m.id === id ? { ...m, folder: 'archive', unread: false } : m
      ),
    }));
    persistAfterUpdate(get);
    get().pushToast('Pesan diarsipkan.', 'info');
  },

  sendReplyMail: (original, replyText) => {
    const trimmed = replyText.trim();
    if (!trimmed) {
      return;
    }
    const sent: MailMessage = {
      id: createId('mail'),
      sender: 'Anda',
      senderEmail: 'anda@framemuse.local',
      subject: original.subject.startsWith('Re:') ? original.subject : `Re: ${original.subject}`,
      preview: trimmed.slice(0, 90),
      body: `${trimmed}\n\n---\nMenanggapi ${original.sender}:\n${original.body}`,
      receivedAt: 'Baru saja',
      folder: 'sent',
      unread: false,
    };
    set((state) => ({ mail: [sent, ...state.mail] }));
    persistAfterUpdate(get);
    get().pushToast('Balasan disimpan ke folder Terkirim.', 'success');
  },
}));
