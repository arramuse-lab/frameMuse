import type {
  Bookmark,
  BookmarkFolder,
  DocDocument,
  HistoryEntry,
  MailMessage,
  NoteItem,
  PinnedApp,
  Settings,
  Workspace,
} from '../types/browser';

export const HOME_URL = 'framemuse://home';
export const SETTINGS_URL = 'framemuse://settings';

export const DEFAULT_SETTINGS: Settings = {
  searchEngine: 'google',
  theme: 'system',
  defaultUserAgent: 'desktop',
  adBlockEnabled: true,
  restoreSession: true,
  showSidebar: true,
  homeShowsRecent: true,
};

export const SEED_WORKSPACES: Workspace[] = [
  {
    id: 'ws-default',
    name: 'Utama',
    partition: 'persist:ws-default',
    color: '#1d4ed8',
    description: 'Sesi kerja harian untuk aplikasi inti dan penjelajahan umum.',
    isDefault: true,
  },
  {
    id: 'ws-work',
    name: 'Kantor',
    partition: 'persist:ws-work',
    color: '#0f766e',
    description: 'Cookie dan sesi akun perusahaan terpisah dari profil pribadi.',
  },
  {
    id: 'ws-personal',
    name: 'Pribadi',
    partition: 'persist:ws-personal',
    color: '#b45309',
    description: 'Profil isolasi untuk akun pribadi, bacaan, dan riset.',
  },
];

export const SEED_PINNED_APPS: PinnedApp[] = [
  {
    id: 'app-docs',
    name: 'Docs',
    url: 'framemuse://app/docs',
    icon: 'file-text',
    color: '#1d4ed8',
    folder: 'Produktivitas',
    workspaceId: 'ws-default',
    description: 'Editor dokumen lokal tersimpan otomatis di perangkat.',
    isBuiltIn: true,
  },
  {
    id: 'app-mail',
    name: 'Mail',
    url: 'framemuse://app/mail',
    icon: 'mail',
    color: '#0f766e',
    folder: 'Komunikasi',
    workspaceId: 'ws-work',
    description: 'Kotak masuk contoh untuk menguji pencarian, filter, dan balasan.',
    isBuiltIn: true,
  },
  {
    id: 'app-news',
    name: 'Portal Berita',
    url: 'framemuse://app/news',
    icon: 'newspaper',
    color: '#334155',
    folder: 'Bacaan',
    workspaceId: 'ws-default',
    description: 'Ringkasan berita teknologi & desain untuk menguji Find in Page.',
    isBuiltIn: true,
  },
  {
    id: 'app-notes',
    name: 'Notes',
    url: 'framemuse://app/notes',
    icon: 'check-square',
    color: '#b45309',
    folder: 'Produktivitas',
    workspaceId: 'ws-personal',
    description: 'Catatan cepat dan daftar periksa harian.',
    isBuiltIn: true,
  },
];

export const SEED_BOOKMARK_FOLDERS: BookmarkFolder[] = [
  { id: 'folder-apps', name: 'Aplikasi Inti' },
  { id: 'folder-web', name: 'Web Publik' },
  { id: 'folder-ref', name: 'Dokumentasi' },
];

export const SEED_BOOKMARKS: Bookmark[] = [
  {
    id: 'bm-1',
    title: 'Docs — Draf Produk',
    url: 'framemuse://app/docs',
    folderId: 'folder-apps',
    createdAt: Date.now() - 86400000 * 5,
  },
  {
    id: 'bm-2',
    title: 'Portal Berita',
    url: 'framemuse://app/news',
    folderId: 'folder-apps',
    createdAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'bm-3',
    title: 'Wikipedia Bahasa Indonesia',
    url: 'https://id.wikipedia.org/wiki/Halaman_Utama',
    folderId: 'folder-web',
    createdAt: Date.now() - 86400000 * 3,
  },
  {
    id: 'bm-4',
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/',
    folderId: 'folder-ref',
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'bm-5',
    title: 'DuckDuckGo',
    url: 'https://duckduckgo.com/',
    folderId: 'folder-web',
    createdAt: Date.now() - 86400000,
  },
];

export const SEED_HISTORY: HistoryEntry[] = [
  {
    id: 'hist-1',
    title: 'Docs — Rencana Rilis Kuartal I',
    url: 'framemuse://app/docs',
    visitedAt: Date.now() - 1000 * 60 * 18,
    workspaceId: 'ws-default',
  },
  {
    id: 'hist-2',
    title: 'Portal Berita — Ringkasan Harian',
    url: 'framemuse://app/news',
    visitedAt: Date.now() - 1000 * 60 * 52,
    workspaceId: 'ws-default',
  },
  {
    id: 'hist-3',
    title: 'Mail — Kotak Masuk',
    url: 'framemuse://app/mail',
    visitedAt: Date.now() - 1000 * 60 * 125,
    workspaceId: 'ws-work',
  },
];

export const SEED_DOCS: DocDocument[] = [
  {
    id: 'doc-1',
    title: 'Rencana Rilis Kuartal I — frameMuse',
    updatedAt: Date.now() - 1000 * 60 * 40,
    content: [
      'Catatan arsitektur untuk peluncuran internal aplikasi container desktop.',
      '',
      '1. Prioritas Keamanan',
      '- Pastikan contextIsolation tetap aktif pada semua jendela host.',
      '- Tolak nodeIntegration dan preload kustom pada konten eksternal di event will-attach-webview.',
      '- Blokir skema javascript:, vbscript:, data:, dan file: sebelum navigasi.',
      '',
      '2. Pengujian Multi-Akun',
      '- Buka Mail pada profil Kantor (persist:ws-work) dan Notes pada profil Pribadi (persist:ws-personal).',
      '- Buka tab Privat (Ctrl/Cmd + Shift + N) dan pastikan riwayat tidak tersimpan di panel Riwayat.',
    ].join('\n'),
  },
  {
    id: 'doc-2',
    title: 'Daftar Periksa Desain Antarmuka',
    updatedAt: Date.now() - 1000 * 60 * 60 * 19,
    content: [
      'Prinsip visual ruang kerja tenang:',
      '- Dominasi warna netral >= 90%, gunakan satu warna aksen cobalt untuk indikator aktif.',
      '- Pastikan kontras teks minimal 4.5:1 pada Light Mode maupun Dark Mode.',
      '- Semua ikon dan tombol memiliki target klik yang nyaman dan fokus keyboard yang jelas.',
    ].join('\n'),
  },
];

export const SEED_MAIL: MailMessage[] = [
  {
    id: 'mail-1',
    sender: 'Raka Pratama',
    senderEmail: 'raka.pratama@timproduk.id',
    subject: 'Tinjauan isolasi sesi untuk profil Kantor',
    preview: 'Pengujian dua akun pada partition terpisah sudah berjalan tanpa konflik cookie.',
    body: [
      'Halo tim,',
      '',
      'Hasil uji coba pagi ini menunjukkan sesi persist:ws-work dan persist:ws-personal benar-benar terpisah untuk localStorage, cookies, dan cache. Saat tombol Hapus Data Situs ditekan pada satu workspace, sesi lain tetap aktif.',
      '',
      'Langkah berikutnya: verifikasi popup OAuth di Electron dengan window.opener agar alur login SSO berjalan lancar.',
      '',
      'Salam,',
      'Raka',
    ].join('\n'),
    receivedAt: '09:42',
    folder: 'inbox',
    unread: true,
  },
  {
    id: 'mail-2',
    sender: 'Dina Larasati',
    senderEmail: 'dina.larasati@desain.id',
    subject: 'Penyesuaian kontras bilah alamat pada mode gelap',
    preview: 'Sudah diperiksa ulang rasio kontras ikon gembok dan teks URL di kanvas gelap.',
    body: [
      'Hai,',
      '',
      'Teks sekunder pada omnibox sudah dinaikkan agar tetap nyaman dibaca di ruang redup. Tombol Zoom, Download, dan Fokus sekarang memakai border hairline tipis supaya tidak ramai.',
      '',
      'Terima kasih,',
      'Dina',
    ].join('\n'),
    receivedAt: 'Kemarin',
    folder: 'inbox',
    unread: false,
  },
  {
    id: 'mail-3',
    sender: 'Arif Nugroho',
    senderEmail: 'arif.nugroho@infra.id',
    subject: 'Pembaruan daftar domain tracker dasar',
    preview: 'Daftar pemblokiran sub-request analytics telah diringkas agar tidak mengganggu situs kerja.',
    body: [
      'Catatan rilis:',
      '',
      'Blocker hanya membatalkan sub-request (bukan mainFrame) yang cocok dengan daftar domain iklan dan tracker dasar. Pengguna tetap dapat menonaktifkannya kapan saja dari menu Pengaturan.',
    ].join('\n'),
    receivedAt: '28 Des',
    folder: 'inbox',
    unread: false,
  },
];

export const SEED_NOTES: NoteItem[] = [
  {
    id: 'note-1',
    title: 'Uji pintasan keyboard omnibox',
    body: 'Tekan Ctrl/Cmd + L untuk langsung menyorot bilah alamat dan mengetik kata kunci pencarian.',
    tag: 'QA',
    done: false,
    updatedAt: Date.now() - 1000 * 60 * 35,
  },
  {
    id: 'note-2',
    title: 'Verifikasi mode fokus layar penuh',
    body: 'Sembunyikan header atas dan sidebar untuk membaca dokumentasi panjang dengan ruang lebih lega.',
    tag: 'UI',
    done: true,
    updatedAt: Date.now() - 1000 * 60 * 140,
  },
  {
    id: 'note-3',
    title: 'Siapkan paket rilis Linux & macOS',
    body: 'Jalankan npm run electron:build setelah memastikan seluruh tipe TypeScript bersih.',
    tag: 'Rilis',
    done: false,
    updatedAt: Date.now() - 1000 * 60 * 60 * 6,
  },
];

export interface NewsArticle {
  id: string;
  category: string;
  title: string;
  source: string;
  publishedAt: string;
  readTime: string;
  summary: string;
  body: string;
}

export const SEED_NEWS_ARTICLES: NewsArticle[] = [
  {
    id: 'news-1',
    category: 'Arsitektur Web',
    title: 'Mengapa Browser Container Desktop Masih Membutuhkan Isolasi Partition',
    source: 'Jurnal Rekayasa Antarmuka',
    publishedAt: '31 Des 2026',
    readTime: '4 mnt baca',
    summary:
      'Pemisahan cookies dan cache per workspace mencegah kebocoran sesi lintas akun ketika pengguna membuka layanan SaaS yang sama secara paralel.',
    body:
      'Pada aplikasi browser modern berbasis Chromium dan Electron, session.fromPartition memungkinkan setiap ruang kerja memiliki penyimpanan terpisah sepenuhnya. Tanpa prefiks persist:, sesi hanya hidup di memori sehingga ideal untuk mode privat atau pengujian bersih. Ketika digabungkan dengan pembatasan will-attach-webview, risiko eksekusi skrip tidak sah di konteks Node dapat ditekan secara drastis.',
  },
  {
    id: 'news-2',
    category: 'Keamanan',
    title: 'Memahami X-Frame-Options dan CSP frame-ancestors pada Web Modern',
    source: 'Catatan Keamanan Aplikasi',
    publishedAt: '30 Des 2026',
    readTime: '5 mnt baca',
    summary:
      'Banyak situs populer menolak dimuat di dalam iframe demi mencegah clickjacking. Shell desktop native mengatasi kendala ini tanpa mematikan isolasi proses.',
    body:
      'Header X-Frame-Options: DENY atau SAMEORIGIN serta direktif Content-Security-Policy frame-ancestors dirancang untuk browser web standar. Di dalam aplikasi Electron, tag <webview> atau WebContentsView bertindak sebagai konteks penjelajahan tingkat atas (top-level navigation), bukan iframe bersarang. Karena itu, situs publik dan portal login tetap berjalan wajar, sementara fallback mode web menyediakan tautan buka di tab atau jendela baru.',
  },
  {
    id: 'news-3',
    category: 'Desain Sistem',
    title: 'Menekan Kebisingan Visual pada Workspace Multi-Tab',
    source: 'Catatan Desain Produk',
    publishedAt: '29 Des 2026',
    readTime: '3 mnt baca',
    summary:
      'Dengan membatasi rasio warna aksen dan memanfaatkan garis batas 1px, pengguna dapat mengelola belasan tab aktif tanpa merasa kelelahan visual.',
    body:
      'Ketika sebuah aplikasi menampung dokumen, surel, papan tugas, dan halaman web sekaligus, antarmuka induk sebaiknya mundur ke latar belakang. Penggunaan tipografi sistem yang konsisten, indikator loading tipis di tepi bilah alamat, serta pintasan keyboard yang mudah diingat membuat perpindahan konteks terasa cepat dan tenang.',
  },
  {
    id: 'news-4',
    category: 'Produktivitas',
    title: 'Peran Omnibox Tiga Mode untuk Navigasi Cepat',
    source: 'Riset Interaksi Desktop',
    publishedAt: '28 Des 2026',
    readTime: '3 mnt baca',
    summary:
      'Menggabungkan navigasi URL, saran lokal, dan pencarian web dalam satu kolom mengurangi waktu pindah antara bilah tab dan mesin pencari.',
    body:
      'Pengguna umumnya tidak memikirkan perbedaan antara mengetik domain seperti developer.mozilla.org dan mengetik frasa pencarian. Parser omnibox yang baik memeriksa apakah masukan merupakan skema internal, URL lengkap, domain tanpa protokol, atau teks bebas, sambil menampilkan peringatan tegas terhadap skema berbahaya seperti javascript: atau file:.',
  },
];
