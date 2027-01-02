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
      className="pointer-events-none fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="liquid-glass-capsule fm-enter pointer-events-auto flex max-w-[440px] items-center justify-between gap-3 rounded-full px-4 py-2 text-[12px] font-medium text-[var(--fg-primary)]"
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
          <span className="min-w-0 flex-1 truncate">{toast.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Tutup notifikasi"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
