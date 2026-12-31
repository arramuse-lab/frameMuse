import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  FileText,
  Mail,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { SEED_NEWS_ARTICLES } from '../data/seed';
import { useBrowserStore } from '../store/useBrowserStore';
import { formatRelativeTime } from '../utils/runtime';
import { getInternalRouteKey } from '../utils/url';

function DocsApp() {
  const docs = useBrowserStore((s) => s.docs);
  const createDoc = useBrowserStore((s) => s.createDoc);
  const updateDoc = useBrowserStore((s) => s.updateDoc);
  const deleteDoc = useBrowserStore((s) => s.deleteDoc);
  const [selectedId, setSelectedId] = useState<string>(docs[0]?.id ?? '');

  const currentDoc = docs.find((d) => d.id === selectedId) ?? docs[0] ?? null;

  return (
    <div className="flex h-full min-h-[540px] flex-col md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 md:w-[260px] md:border-b-0 md:border-r">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--fg-primary)]">
            <FileText className="w-4 h-4 text-[var(--accent)]" />
            Docs
          </div>
          <button
            type="button"
            onClick={() => setSelectedId(createDoc())}
            className="fm-transition inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Baru
          </button>
        </div>

        <ul className="flex flex-col gap-1">
          {docs.map((doc) => {
            const active = doc.id === currentDoc?.id;
            return (
              <li key={doc.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedId(doc.id)}
                  className={`fm-transition min-w-0 flex-1 rounded-[7px] px-2.5 py-2 text-left ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--fg-primary)]'
                      : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="block truncate text-[13px] font-medium">
                    {doc.title || 'Dokumen Tanpa Judul'}
                  </span>
                  <span className="tabular-nums mt-0.5 block font-mono text-[10px] text-[var(--fg-muted)]">
                    Diperbarui {formatRelativeTime(doc.updatedAt)}
                  </span>
                </button>
                {docs.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => deleteDoc(doc.id)}
                    aria-label={`Hapus ${doc.title}`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] opacity-0 hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] group-hover:opacity-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)] p-5 sm:p-8">
        {currentDoc ? (
          <div className="mx-auto flex w-full max-w-[740px] flex-1 flex-col rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-[var(--shadow-sm)]">
            <label htmlFor="doc-title-input" className="sr-only">
              Judul dokumen
            </label>
            <input
              id="doc-title-input"
              type="text"
              value={currentDoc.title}
              onChange={(e) => updateDoc(currentDoc.id, { title: e.target.value })}
              className="font-display -mx-2 w-[calc(100%+1rem)] rounded-[6px] border-b border-[var(--border-hairline)] bg-transparent px-2 pb-3 pt-1 text-[22px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)] focus:border-[var(--accent)] focus:outline-offset-2"
            />
            <label htmlFor="doc-content-input" className="sr-only">
              Isi dokumen
            </label>
            <textarea
              id="doc-content-input"
              value={currentDoc.content}
              onChange={(e) => updateDoc(currentDoc.id, { content: e.target.value })}
              placeholder="Mulai menulis catatan atau spesifikasi..."
              className="-mx-2 mt-4 min-h-[340px] w-[calc(100%+1rem)] flex-1 resize-none rounded-[6px] bg-transparent px-2 py-2 text-[14px] leading-[1.7] text-[var(--fg-secondary)] focus:outline-offset-2"
            />
            <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-[11px] text-[var(--fg-muted)]">
              <span>Tersimpan otomatis secara lokal</span>
              <span className="tabular-nums font-mono">
                {currentDoc.content.trim() ? currentDoc.content.trim().split(/\s+/).length : 0} kata
              </span>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function MailApp() {
  const mail = useBrowserStore((s) => s.mail);
  const markMailRead = useBrowserStore((s) => s.markMailRead);
  const archiveMail = useBrowserStore((s) => s.archiveMail);
  const sendReplyMail = useBrowserStore((s) => s.sendReplyMail);

  const [folder, setFolder] = useState<'inbox' | 'sent' | 'archive'>('inbox');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(mail[0]?.id ?? '');
  const [reply, setReply] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mail.filter(
      (m) =>
        m.folder === folder &&
        (!q ||
          m.subject.toLowerCase().includes(q) ||
          m.sender.toLowerCase().includes(q) ||
          m.body.toLowerCase().includes(q))
    );
  }, [mail, folder, search]);

  const current = filtered.find((m) => m.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="flex h-full min-h-[540px] flex-col md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] md:w-[320px] md:border-b-0 md:border-r">
        <div className="border-b border-[var(--border-hairline)] p-3">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--fg-primary)]">
              <Mail className="w-4 h-4 text-[var(--accent)]" />
              Mail
            </span>
            <span className="tabular-nums font-mono text-[11px] text-[var(--fg-muted)]">
              {mail.filter((m) => m.folder === 'inbox' && m.unread).length} belum dibaca
            </span>
          </div>

          <div className="mb-2 flex gap-1">
            {(
              [
                ['inbox', 'Kotak Masuk'],
                ['sent', 'Terkirim'],
                ['archive', 'Arsip'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFolder(key)}
                className={`fm-transition flex-1 rounded-[6px] py-1 text-[11px] font-medium ${
                  folder === key
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5">
            <Search className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
            <label htmlFor="mail-search-input" className="sr-only">
              Cari surel
            </label>
            <input
              id="mail-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari pesan..."
              className="w-full bg-transparent text-[12px] focus:outline-none"
            />
          </div>
        </div>

        <ul className="fm-scrollbar min-h-0 flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto">
          {filtered.length === 0 ? (
            <li className="p-6 text-center text-[12px] text-[var(--fg-muted)]">
              Tidak ada pesan di folder ini.
            </li>
          ) : (
            filtered.map((item) => {
              const active = item.id === current?.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      if (item.unread) {
                        markMailRead(item.id, false);
                      }
                    }}
                    className={`fm-transition w-full p-3 text-left ${
                      active ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-subtle)]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[13px] ${
                          item.unread ? 'font-semibold text-[var(--fg-primary)]' : 'font-medium text-[var(--fg-secondary)]'
                        }`}
                      >
                        {item.sender}
                      </span>
                      <span className="tabular-nums shrink-0 font-mono text-[10px] text-[var(--fg-muted)]">
                        {item.receivedAt}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[12px] font-medium text-[var(--fg-primary)]">
                      {item.subject}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[12px] text-[var(--fg-muted)]">
                      {item.preview}
                    </p>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)] p-5 sm:p-8">
        {current ? (
          <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <h1 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
                  {current.subject}
                </h1>
                <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
                  {current.sender} &lt;{current.senderEmail}&gt; · {current.receivedAt}
                </p>
              </div>
              {current.folder === 'inbox' ? (
                <button
                  type="button"
                  onClick={() => archiveMail(current.id)}
                  className="fm-transition inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] px-2.5 py-1 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Arsipkan
                </button>
              ) : null}
            </div>

            <div className="whitespace-pre-line text-[14px] leading-[1.65] text-[var(--fg-secondary)]">
              {current.body}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (reply.trim()) {
                  sendReplyMail(current, reply);
                  setReply('');
                }
              }}
              className="mt-2 border-t border-[var(--border-hairline)] pt-4"
            >
              <label htmlFor="mail-reply-input" className="mb-1.5 block text-[12px] font-medium text-[var(--fg-secondary)]">
                Balas pesan
              </label>
              <textarea
                id="mail-reply-input"
                rows={3}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={`Tulis balasan untuk ${current.sender}...`}
                className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[13px] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="submit"
                  className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent-fg)] hover:opacity-92"
                >
                  <Send className="w-3.5 h-3.5" />
                  Kirim balasan
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--fg-muted)]">
            Pilih pesan untuk membaca isi surel.
          </div>
        )}
      </section>
    </div>
  );
}

function NewsPortalApp() {
  const [category, setCategory] = useState('Semua');
  const [selectedId, setSelectedId] = useState(SEED_NEWS_ARTICLES[0].id);

  const categories = ['Semua', ...Array.from(new Set(SEED_NEWS_ARTICLES.map((a) => a.category)))];
  const visible =
    category === 'Semua'
      ? SEED_NEWS_ARTICLES
      : SEED_NEWS_ARTICLES.filter((a) => a.category === category);
  const activeArticle = visible.find((a) => a.id === selectedId) ?? visible[0];

  return (
    <div className="mx-auto w-full max-w-[1040px] px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fg-muted)]">
            Portal Berita Contoh
          </p>
          <h1 className="font-display mt-1 text-[28px] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--fg-primary)]">
            Ringkasan Teknologi & Rekayasa Web
          </h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`fm-transition rounded-[6px] px-2.5 py-1 text-[12px] font-medium ${
                category === cat
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </header>

      <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <article className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--accent)]">
            {activeArticle.category}
          </p>
          <h2 className="font-display mt-2 text-[24px] font-semibold leading-[1.18] tracking-[-0.02em] text-[var(--fg-primary)]">
            {activeArticle.title}
          </h2>
          <p className="mt-2 font-mono text-[11px] text-[var(--fg-muted)]">
            {activeArticle.source} · {activeArticle.publishedAt} · {activeArticle.readTime}
          </p>
          <p className="mt-5 max-w-[64ch] text-[15px] font-medium leading-[1.6] text-[var(--fg-primary)]">
            {activeArticle.summary}
          </p>
          <p className="mt-4 max-w-[64ch] text-[14px] leading-[1.7] text-[var(--fg-secondary)]">
            {activeArticle.body}
          </p>
        </article>

        <div className="flex flex-col divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {visible.map((article) => {
            const isSelected = article.id === activeArticle.id;
            return (
              <button
                key={article.id}
                type="button"
                onClick={() => setSelectedId(article.id)}
                className={`fm-transition py-4 text-left px-3 -mx-3 rounded-[8px] ${
                  isSelected ? 'bg-[var(--bg-surface)]' : 'hover:bg-[var(--bg-subtle)]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                  <span>{article.category}</span>
                  <span>{article.readTime}</span>
                </div>
                <h3 className="mt-1 text-[14px] font-semibold leading-[1.35] text-[var(--fg-primary)]">
                  {article.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-[12px] leading-[1.5] text-[var(--fg-secondary)]">
                  {article.summary}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function NotesApp() {
  const notes = useBrowserStore((s) => s.notes);
  const addNote = useBrowserStore((s) => s.addNote);
  const toggleNoteDone = useBrowserStore((s) => s.toggleNoteDone);
  const deleteNote = useBrowserStore((s) => s.deleteNote);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tag, setTag] = useState('Umum');

  return (
    <div className="mx-auto w-full max-w-[820px] px-5 py-8 sm:px-8">
      <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
        Notes & Daftar Tugas
      </h1>
      <p className="mt-1 text-[13px] text-[var(--fg-secondary)]">
        Semua catatan disimpan secara lokal di IndexedDB browser atau aplikasi desktop.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() || body.trim()) {
            addNote({ title, body, tag });
            setTitle('');
            setBody('');
          }
        }}
        className="mt-6 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)]"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="note-title-input" className="sr-only">
            Judul catatan
          </label>
          <input
            id="note-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Judul catatan..."
            className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] focus:border-[var(--accent)] focus:outline-none"
          />
          <label htmlFor="note-tag-select" className="sr-only">
            Tag catatan
          </label>
          <select
            id="note-tag-select"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
          >
            <option value="Umum">Umum</option>
            <option value="QA">QA</option>
            <option value="UI">UI</option>
            <option value="Rilis">Rilis</option>
          </select>
        </div>
        <label htmlFor="note-body-input" className="sr-only">
          Detail catatan
        </label>
        <textarea
          id="note-body-input"
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Detail atau langkah tindak lanjut..."
          className="mt-2.5 w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[13px] focus:border-[var(--accent)] focus:outline-none"
        />
        <div className="mt-2.5 flex justify-end">
          <button
            type="submit"
            className="fm-transition fm-pressable inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent-fg)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Simpan catatan
          </button>
        </div>
      </form>

      <ul className="mt-6 flex flex-col gap-2.5">
        {notes.map((note) => (
          <li
            key={note.id}
            className="flex items-start gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
          >
            <button
              type="button"
              onClick={() => toggleNoteDone(note.id)}
              aria-label={note.done ? 'Tandai belum selesai' : 'Tandai selesai'}
              className={`fm-transition mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border ${
                note.done
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
              }`}
            >
              {note.done ? <Check className="w-3 h-3" /> : null}
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[14px] font-semibold ${
                    note.done ? 'line-through text-[var(--fg-muted)]' : 'text-[var(--fg-primary)]'
                  }`}
                >
                  {note.title}
                </span>
                <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--fg-secondary)]">
                  {note.tag}
                </span>
              </div>
              {note.body ? (
                <p className="mt-1 text-[13px] leading-[1.55] text-[var(--fg-secondary)]">
                  {note.body}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => deleteNote(note.id)}
              aria-label={`Hapus catatan ${note.title}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BuiltInAppView({ url }: { url: string }) {
  switch (getInternalRouteKey(url)) {
    case 'app/docs':
      return <DocsApp />;
    case 'app/mail':
      return <MailApp />;
    case 'app/news':
      return <NewsPortalApp />;
    case 'app/notes':
    default:
      return <NotesApp />;
  }
}
