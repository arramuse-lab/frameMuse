import {
  AlertTriangle,
  ExternalLink,
  Home,
  RotateCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import type { TabError } from '../types/browser';
import { openExternalUrl } from '../utils/runtime';
import { canOpenExternally } from '../utils/url';

interface ErrorPageProps {
  error: TabError;
  onRetry: () => void;
  onGoHome: () => void;
}

export function ErrorPage({ error, onRetry, onGoHome }: ErrorPageProps) {
  const isSecurity = error.code === 'ssl' || error.code === 'blocked-scheme';
  const isOffline = error.code === 'offline' || error.code === 'dns';
  const externalAllowed = canOpenExternally(error.url);

  return (
    <section
      aria-label="Halaman kesalahan"
      className="flex h-full w-full items-center justify-center overflow-y-auto bg-[var(--bg-canvas)] p-6"
    >
      <div className="fm-enter w-full max-w-[520px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-sm)]">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--fg-primary)]">
          {isSecurity ? (
            <ShieldAlert className="w-5 h-5 text-[var(--danger)]" />
          ) : isOffline ? (
            <WifiOff className="w-5 h-5 text-[var(--warning)]" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-[var(--warning)]" />
          )}
        </div>

        <h1 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
          {error.title}
        </h1>
        <p className="mt-2 max-w-[60ch] text-[14px] leading-[1.6] text-[var(--fg-secondary)]">
          {error.description}
        </p>

        <div className="mt-4 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[12px] text-[var(--fg-muted)] break-all">
          {error.url}
          {error.detail ? <div className="mt-1 text-[11px]">{error.detail}</div> : null}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          {error.code !== 'blocked-scheme' && error.code !== 'invalid-url' ? (
            <button
              type="button"
              onClick={onRetry}
              className="fm-transition fm-pressable inline-flex items-center gap-2 rounded-[6px] bg-[var(--accent)] px-3.5 py-2 text-[13px] font-medium text-[var(--accent-fg)] hover:opacity-92"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Coba muat ulang
            </button>
          ) : null}

          {externalAllowed ? (
            <button
              type="button"
              onClick={() => void openExternalUrl(error.url)}
              className="fm-transition fm-pressable inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka di browser eksternal
            </button>
          ) : null}

          <button
            type="button"
            onClick={onGoHome}
            className="fm-transition fm-pressable inline-flex items-center gap-2 rounded-[6px] px-3 py-2 text-[13px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            <Home className="w-3.5 h-3.5" />
            Kembali ke beranda
          </button>
        </div>
      </div>
    </section>
  );
}
