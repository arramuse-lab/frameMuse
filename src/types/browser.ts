import type {
  DesktopAppViewMode,
  DownloadState,
} from '../../electron/types';

export type SearchEngine = 'google' | 'duckduckgo' | 'bing';
export type ThemeMode = 'system' | 'light' | 'dark';
export type UserAgentMode = 'desktop' | 'mobile';
export type SecurityStatus =
  | 'internal'
  | 'desktop-app'
  | 'extension'
  | 'secure'
  | 'insecure'
  | 'blocked'
  | 'invalid';
export type ActivePanel =
  | 'none'
  | 'downloads'
  | 'history'
  | 'bookmarks'
  | 'settings'
  | 'extensions'
  | 'desktop-apps'
  | 'cursor-agent';

export type TabErrorCode =
  | 'offline'
  | 'dns'
  | 'ssl'
  | 'invalid-url'
  | 'blocked-scheme'
  | 'frame-blocked'
  | 'load-failed';

export interface TabError {
  code: TabErrorCode;
  title: string;
  description: string;
  url: string;
  detail?: string;
}

export interface TabGroupMeta {
  id: number;
  title: string;
  color: string;
}

export interface Tab {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  isPinned: boolean;
  isIncognito: boolean;
  isLoading: boolean;
  isMuted: boolean;
  isAudible: boolean;
  zoom: number;
  userAgentMode: UserAgentMode;
  workspaceId: string;
  partition: string;
  historyStack: string[];
  historyIndex: number;
  lastActiveAt: number;
  error: TabError | null;
  frameHintShown?: boolean;
  reloadToken: number;
  webContentsId?: number;
  extensionCreateRequestId?: string;
  desktopSessionId?: string;
  desktopFrameUrl?: string;
  tabGroup?: TabGroupMeta;
}

export interface ExtensionSidePanelState {
  extensionId: string;
  name: string;
  iconDataUrl?: string;
  url: string;
  partition: string;
}

export interface Workspace {
  id: string;
  name: string;
  partition: string;
  color: string;
  description: string;
  isDefault?: boolean;
}

export type AppIconKey =
  | 'file-text'
  | 'mail'
  | 'newspaper'
  | 'check-square'
  | 'globe'
  | 'code'
  | 'book-open'
  | 'compass'
  | 'layers'
  | 'calendar'
  | 'message-square'
  | 'database'
  | 'monitor'
  | 'app-window'
  | 'terminal';

export interface PinnedApp {
  id: string;
  name: string;
  url: string;
  icon: AppIconKey;
  color: string;
  folder: string;
  workspaceId: string;
  description?: string;
  isBuiltIn?: boolean;
  appType?: 'web' | 'desktop-app';
  executablePath?: string;
  launchArgs?: string;
  windowTitleHint?: string;
  desktopMode?: DesktopAppViewMode;
  autoLaunch?: boolean;
}

export interface BookmarkFolder {
  id: string;
  name: string;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  folderId: string;
  createdAt: number;
}

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
  workspaceId: string;
}

export interface DownloadRecord {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  state: DownloadState;
  startedAt: number;
  updatedAt: number;
  isIncognito: boolean;
  partition: string;
  canResume: boolean;
}

export interface Settings {
  searchEngine: SearchEngine;
  theme: ThemeMode;
  defaultUserAgent: UserAgentMode;
  adBlockEnabled: boolean;
  restoreSession: boolean;
  showSidebar: boolean;
  homeShowsRecent: boolean;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface FindState {
  isOpen: boolean;
  query: string;
  activeMatch: number;
  totalMatches: number;
  requestId: number;
  forward: boolean;
  matchCase: boolean;
}

export interface DocDocument {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export interface MailMessage {
  id: string;
  sender: string;
  senderEmail: string;
  subject: string;
  preview: string;
  body: string;
  receivedAt: string;
  folder: 'inbox' | 'sent' | 'archive';
  unread: boolean;
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  tag: string;
  done: boolean;
  updatedAt: number;
}

export interface PersistedState {
  version: number;
  settings: Settings;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  pinnedApps: PinnedApp[];
  bookmarkFolders: BookmarkFolder[];
  bookmarks: Bookmark[];
  history: HistoryEntry[];
  downloads: DownloadRecord[];
  tabs: Tab[];
  activeTabId: string | null;
  docs: DocDocument[];
  notes: NoteItem[];
  mail: MailMessage[];
}
