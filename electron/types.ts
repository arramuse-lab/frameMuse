export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted' | 'paused';

export interface ElectronDownloadEvent {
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

export interface ClearSiteDataPayload {
  partition: string;
  origin?: string;
}

export interface CertificateErrorEvent {
  url: string;
  error: string;
  webContentsId: number;
}

export interface OpenUrlInTabEvent {
  url: string;
  partition: string;
  isIncognito: boolean;
}

export interface PlatformInfo {
  isElectron: true;
  platform: NodeJS.Platform;
  appVersion: string;
  electronVersion: string;
  chromiumVersion: string;
}

export type WindowControlAction = 'minimize' | 'maximize' | 'close' | 'toggle-fullscreen';
export type DownloadAction = 'pause' | 'resume' | 'cancel' | 'open' | 'show-in-folder';

export interface FrameMuseBridge {
  getPlatformInfo: () => Promise<PlatformInfo>;
  openExternal: (url: string) => Promise<{ ok: boolean; error?: string }>;
  setAdBlockEnabled: (enabled: boolean) => Promise<boolean>;
  getBlockedCount: (partition?: string) => Promise<number>;
  clearSiteData: (payload: ClearSiteDataPayload) => Promise<{ ok: boolean; error?: string }>;
  clearPartitionData: (partition: string) => Promise<{ ok: boolean; error?: string }>;
  downloadAction: (id: string, action: DownloadAction, savePath?: string) => Promise<{ ok: boolean; error?: string }>;
  windowControl: (action: WindowControlAction) => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onDownloadUpdated: (listener: (event: ElectronDownloadEvent) => void) => () => void;
  onOpenUrlInTab: (listener: (event: OpenUrlInTabEvent) => void) => () => void;
  onCertificateError: (listener: (event: CertificateErrorEvent) => void) => () => void;
  onWindowMaximizedChange: (listener: (maximized: boolean) => void) => () => void;
}
