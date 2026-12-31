import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';

export function FindInPageBar() {
  const find = useBrowserStore((s) => s.find);
  const setFindQuery = useBrowserStore((s) => s.setFindQuery);
  const stepFind = useBrowserStore((s) => s.stepFind);
  const toggleFindMatchCase = useBrowserStore((s) => s.toggleFindMatchCase);
  const closeFindBar = useBrowserStore((s) => s.closeFindBar);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (find.isOpen) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [find.isOpen]);

  if (!find.isOpen) {
    return null;
  }

  return (
    <div
      role="search"
      aria-label="Cari di halaman"
      className="fm-enter absolute right-4 top-3 z-30 flex items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 shadow-[var(--shadow-md)]"
    >
      <label htmlFor="find-in-page-input" className="sr-only">
        Cari teks di halaman
      </label>
      <input
        ref={inputRef}
        id="find-in-page-input"
        type="text"
        value={find.query}
        onChange={(e) => setFindQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            stepFind(!e.shiftKey);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            closeFindBar();
          }
        }}
        placeholder="Cari di halaman..."
        className="w-44 bg-transparent px-1 py-0.5 text-[13px] text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none sm:w-52"
      />

      <span className="tabular-nums min-w-[42px] text-center font-mono text-[11px] text-[var(--fg-muted)]">
        {find.query
          ? find.totalMatches > 0
            ? `${find.activeMatch}/${find.totalMatches}`
            : '0/0'
          : ''}
      </span>

      <button
        type="button"
        onClick={toggleFindMatchCase}
        title="Cocokkan huruf besar/kecil"
        aria-pressed={find.matchCase}
        className={`fm-transition h-7 rounded-[5px] px-1.5 font-mono text-[11px] font-medium ${
          find.matchCase
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
        }`}
      >
        Aa
      </button>

      <button
        type="button"
        onClick={() => stepFind(false)}
        aria-label="Hasil sebelumnya"
        disabled={!find.query || find.totalMatches === 0}
        className="fm-transition flex h-7 w-7 items-center justify-center rounded-[5px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
      >
        <ChevronUp className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => stepFind(true)}
        aria-label="Hasil berikutnya"
        disabled={!find.query || find.totalMatches === 0}
        className="fm-transition flex h-7 w-7 items-center justify-center rounded-[5px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
      >
        <ChevronDown className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={closeFindBar}
        aria-label="Tutup bilah cari"
        className="fm-transition flex h-7 w-7 items-center justify-center rounded-[5px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
