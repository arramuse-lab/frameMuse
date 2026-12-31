import { useRef, useState } from 'react';
import { ExternalLink, Puzzle, RotateCw, X } from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import type { ElectronWebviewElement } from '../vite-env';
import { isElectronRuntime } from '../utils/runtime';

export function ExtensionSidePanel() {
  const sidePanel = useBrowserStore((s) => s.extensionSidePanel);
  const closeExtensionSidePanel = useBrowserStore((s) => s.closeExtensionSidePanel);
  const openTab = useBrowserStore((s) => s.openTab);

  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const [panelWidth, setPanelWidth] = useState(400);

  if (!sidePanel) {
    return null;
  }

  const isElectron = isElectronRuntime();

  const handleResizeMouseDown = (event: React.MouseEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = panelWidth;

    const onMove = (moveEvent: MouseEvent) => {
      const delta = startX - moveEvent.clientX;
      setPanelWidth(Math.min(640, Math.max(300, startWidth + delta)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <aside
      aria-label={`Side Panel ${sidePanel.name}`}
      style={{ width: `${panelWidth}px` }}
      className="fm-enter relative flex h-full max-w-[65vw] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
    >
      {/* Left resize drag handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Ubah lebar side panel"
        onMouseDown={handleResizeMouseDown}
        className="absolute bottom-0 left-0 top-0 z-10 w-1 cursor-col-resize hover:bg-[var(--accent)]/40"
      />

      <div className="flex h-[40px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          {sidePanel.iconDataUrl ? (
            <img
              src={sidePanel.iconDataUrl}
              alt=""
              className="h-4 w-4 shrink-0 rounded-[3px] object-cover"
            />
          ) : (
            <Puzzle className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
          )}
          <span className="truncate text-[12px] font-semibold text-[var(--fg-primary)]">
            {sidePanel.name}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Muat ulang side panel"
            aria-label="Muat ulang side panel"
            onClick={() => {
              try {
                webviewRef.current?.reload();
              } catch {
                // Ignore if guest is not mounted.
              }
            }}
            className="fm-transition flex h-6 w-6 items-center justify-center rounded text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Buka di tab penuh"
            aria-label="Buka side panel di tab penuh"
            onClick={() => {
              openTab({
                url: sidePanel.url,
                title: sidePanel.name,
                partition: sidePanel.partition,
              });
              closeExtensionSidePanel();
            }}
            className="fm-transition flex h-6 w-6 items-center justify-center rounded text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Tutup side panel"
            aria-label="Tutup side panel"
            onClick={closeExtensionSidePanel}
            className="fm-transition flex h-6 w-6 items-center justify-center rounded text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 bg-white">
        {isElectron ? (
          <webview
            key={`${sidePanel.extensionId}-${sidePanel.partition}-${sidePanel.url}`}
            ref={(node) => {
              webviewRef.current = node as unknown as ElectronWebviewElement | null;
            }}
            name="framemuse-extension-sidepanel"
            src={sidePanel.url}
            partition={sidePanel.partition}
            allowpopups
            className="h-full w-full border-0 bg-white"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[var(--bg-canvas)] p-6 text-center text-[12px] text-[var(--fg-muted)]">
            Side Panel Ekstensi Chrome memerlukan runtime Electron desktop.
          </div>
        )}
      </div>
    </aside>
  );
}
