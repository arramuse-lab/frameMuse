import { X } from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';

export function ToastContainer() {
  const toasts = useBrowserStore((s) => s.toasts);
  const dismissToast = useBrowserStore((s) => s.dismissToast);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="fm-enter pointer-events-auto flex max-w-[340px] items-center justify-between gap-3 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[13px] text-[var(--fg-primary)] shadow-[var(--shadow-md)]"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor:
                toast.tone === 'success'
                  ? 'var(--success)'
                  : toast.tone === 'warning'
                  ? 'var(--warning)'
                  : toast.tone === 'error'
                  ? 'var(--danger)'
                  : 'var(--accent)',
            }}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Tutup notifikasi"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
