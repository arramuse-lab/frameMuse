/// <reference types="vite/client" />
import type { FrameMuseBridge } from '../electron/types';
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

export interface ElectronWebviewElement extends HTMLElement {
  src: string;
  partition: string;
  useragent: string;
  loadURL: (url: string) => Promise<void>;
  reload: () => void;
  reloadIgnoringCache: () => void;
  stop: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  getURL: () => string;
  getTitle: () => string;
  isLoading: () => boolean;
  isAudioMuted: () => boolean;
  setAudioMuted: (muted: boolean) => void;
  isCurrentlyAudible: () => boolean;
  setZoomFactor: (factor: number) => void;
  getZoomFactor: () => number;
  setUserAgent: (userAgent: string) => void;
  findInPage: (
    text: string,
    options?: { forward?: boolean; findNext?: boolean; matchCase?: boolean }
  ) => number;
  stopFindInPage: (action: 'clearSelection' | 'keepSelection' | 'activateSelection') => void;
  openDevTools: () => void;
}

declare global {
  interface Window {
    frameMuse?: FrameMuseBridge;
  }

  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<HTMLAttributes<ElectronWebviewElement>, ElectronWebviewElement> & {
        src?: string;
        partition?: string;
        useragent?: string;
        allowpopups?: string;
        webpreferences?: string;
      };
    }
  }
}

export {};
