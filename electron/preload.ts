import { contextBridge, ipcRenderer } from 'electron';
import type {
  CertificateErrorEvent,
  ClearSiteDataPayload,
  DownloadAction,
  ElectronDownloadEvent,
  FrameMuseBridge,
  OpenUrlInTabEvent,
  WindowControlAction,
} from './types';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => {
    listener(payload);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const bridge: FrameMuseBridge = {
  getPlatformInfo: () => ipcRenderer.invoke('fm:get-platform-info'),
  openExternal: (url: string) => ipcRenderer.invoke('fm:open-external', url),
  setAdBlockEnabled: (enabled: boolean) => ipcRenderer.invoke('fm:set-adblock', Boolean(enabled)),
  getBlockedCount: (partition?: string) => ipcRenderer.invoke('fm:get-blocked-count', partition),
  clearSiteData: (payload: ClearSiteDataPayload) => ipcRenderer.invoke('fm:clear-site-data', payload),
  clearPartitionData: (partition: string) => ipcRenderer.invoke('fm:clear-partition-data', partition),
  downloadAction: (id: string, action: DownloadAction, savePath?: string) =>
    ipcRenderer.invoke('fm:download-action', { id, action, savePath }),
  windowControl: (action: WindowControlAction) => ipcRenderer.invoke('fm:window-control', action),
  isWindowMaximized: () => ipcRenderer.invoke('fm:is-window-maximized'),
  onDownloadUpdated: (listener: (event: ElectronDownloadEvent) => void) =>
    subscribe<ElectronDownloadEvent>('fm:download-updated', listener),
  onOpenUrlInTab: (listener: (event: OpenUrlInTabEvent) => void) =>
    subscribe<OpenUrlInTabEvent>('fm:open-url-in-tab', listener),
  onCertificateError: (listener: (event: CertificateErrorEvent) => void) =>
    subscribe<CertificateErrorEvent>('fm:certificate-error', listener),
  onWindowMaximizedChange: (listener: (maximized: boolean) => void) =>
    subscribe<boolean>('fm:window-maximized', listener),
};

contextBridge.exposeInMainWorld('frameMuse', bridge);
