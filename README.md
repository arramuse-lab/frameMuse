# frameMuse — Browser-Frame App Container

`frameMuse` adalah aplikasi induk (*shell/frame*) modern bergaya browser minimalis yang memungkinkan pengguna membuka, mengelompokkan, dan berpindah antar aplikasi web (Docs, Mail, Portal Berita, Notes, SaaS, dashboard internal, PWA) sekaligus menjelajahi website umum di internet dalam satu jendela terpadu.

Aplikasi dibangun dengan **Desktop-first Electron + React 19 + TypeScript + Tailwind CSS v4 + Zustand**, serta dilengkapi **Web Fallback Mode** (`<iframe>` sandboxed + tautan buka di tab baru) agar dapat langsung dijalankan dan diuji melalui browser biasa.

## Struktur Folder

```text
frameMuse/
├── DESIGN.md                       # Spesifikasi visual Nordic (Light & Dark)
├── package.json                    # Script dev, build, typecheck, electron:dev/build
├── tsconfig.json                   # Konfigurasi TypeScript renderer
├── tsconfig.electron.json          # Konfigurasi TypeScript main & preload Electron
├── vite.config.ts                  # Konfigurasi Vite + Tailwind CSS v4
├── index.html                      # Entry HTML + CSP + tipografi
├── electron/
│   ├── main.ts                     # Main process: BrowserWindow, will-attach-webview lock,
│   │                               #   session partitions, download handler, tracker blocker,
│   │                               #   OAuth popup handler, certificate error, IPC
│   ├── preload.ts                  # contextBridge API (window.frameMuse) yang terketat
│   ├── security.ts                 # Validasi URL, blokir skema berbahaya, sanitasi partition
│   └── types.ts                    # Kontrak tipe IPC Electron
└── src/
    ├── main.tsx                    # Entry React
    ├── App.tsx                     # Shell utama aplikasi
    ├── index.css                   # Token tema Light, Dark, dan Incognito slate
    ├── vite-env.d.ts               # Tipe window.frameMuse & <webview>
    ├── types/browser.ts            # Tipe data tab, workspace, app, bookmark, history, download
    ├── data/seed.ts                # 4 aplikasi contoh lokal + bookmark & riwayat awal
    ├── store/useBrowserStore.ts    # Zustand store terpadu (non-persisting untuk incognito)
    ├── hooks/
    │   ├── useKeyboardShortcuts.ts # Pintasan Ctrl/Cmd + T, Shift+N, W, R, L, F, Tab, zoom
    │   ├── useThemeSync.ts         # Sinkronisasi tema sistem/terang/gelap & mode privat
    │   └── useElectronEvents.ts    # Listener IPC unduhan, popup tab, SSL error, tracker count
    ├── utils/
    │   ├── url.ts                  # Parser Omnibox 3-mode & klasifikasi keamanan URL
    │   ├── storage.ts              # Penyimpanan IndexedDB + fallback localStorage
    │   ├── runtime.ts              # Deteksi runtime Electron & wrapper aksi IPC/web
    │   └── shortcuts.ts            # Helper modifier lintas OS
    └── components/
        ├── TopBar.tsx              # Tab strip, drag & drop reorder, pin, mute, context menu
        ├── Omnibox.tsx             # Back/Forward/Reload/Home, autocomplete, SSL, zoom, menu
        ├── SidebarDock.tsx         # Workspace switcher (partition) & folder aplikasi
        ├── WebViewport.tsx         # Renderer dual-mode (<webview> / <iframe> / internal)
        ├── HomeLauncher.tsx        # Beranda Tab Baru dengan pencarian & grid akses cepat
        ├── BuiltInAppView.tsx      # 4 aplikasi dummy interaktif: Docs, Mail, Portal Berita, Notes
        ├── FindInPageBar.tsx       # Pencarian teks dalam halaman (next/prev/match case)
        ├── DownloadPanel.tsx       # Panel progres & riwayat unduhan
        ├── LibraryPanel.tsx        # Manajer Bookmark (folder) & Riwayat
        ├── SettingsPanel.tsx       # Tema, mesin pencari, UA, ad-blocker, manajemen sesi
        ├── AppEditorModal.tsx      # Tambah/edit aplikasi kustom di Dock
        ├── ErrorPage.tsx           # Halaman error DNS/offline/SSL/invalid/blocked
        ├── AppIcon.tsx             # Pemetaan ikon Lucide untuk aplikasi Dock
        └── ToastContainer.tsx      # Notifikasi status singkat
```

## Cara Kerja Mekanisme Frame & Batasan Teknis

1. **Mode Desktop (Electron `<webview>`)**
   - Setiap tab web eksternal dimuat di dalam elemen `<webview>` yang menggunakan proses Chromium terpisah (setara navigasi *top-level*), sehingga situs dengan header `X-Frame-Options: DENY/SAMEORIGIN` maupun `Content-Security-Policy: frame-ancestors` tetap dapat dimuat secara penuh.
   - Main process mengunci setiap `<webview>` melalui event `will-attach-webview`: memaksa `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, menghapus `preload` eksternal, dan memvalidasi URL serta nama `partition`.
   - **Isolasi Sesi Multi-Akun**: setiap workspace memiliki `partition` sendiri (`persist:ws-default`, `persist:ws-work`, `persist:ws-personal`). Tab Privat memakai partition memori tanpa prefiks `persist:` (`incognito-*`) sehingga cookies, cache, dan riwayat tidak pernah ditulis ke disk.
   - **Pop-up & OAuth**: `setWindowOpenHandler` mengarahkan tautan `target="_blank"` ke tab baru di dalam aplikasi, namun tetap mengizinkan popupLogin/OAuth (seperti Google, GitHub, Microsoft, Auth0, atau URL `client_id` + `redirect_uri`) sebagai jendela anak terisolasi agar callback `window.opener` berfungsi.
   - **Download & Tracker Blocker**: `session.on('will-download')` melacak progres unduhan dengan aksi pause/resume/cancel/buka file/tampilkan di folder. `webRequest.onBeforeRequest` memblokir sub-request ke daftar domain iklan/tracker dasar ketika diaktifkan.

2. **Mode Web Murni (`<iframe>` Fallback)**
   - Saat dibuka di browser biasa (tanpa Electron), aplikasi otomatis memakai `<iframe>` dengan atribut `sandbox` ketat dan banner informatif bila situs tujuan memblokir penyematan karena `X-Frame-Options` atau `CSP frame-ancestors`, lengkap dengan tombol **Buka di tab baru**.
   - Pada mode Web, manajemen cookies/cache lintas domain, download manager native, serta pemblokiran tracker tingkat jaringan dikelola oleh browser utama pengguna.

3. **Keamanan Inti**
   - Skema berbahaya (`javascript:`, `vbscript:`, `file:`, `data:`, `chrome:`, `electron:`) ditolak di parser Omnibox (`src/utils/url.ts`) maupun di main process (`electron/security.ts`).
   - Koneksi `http://` memunculkan strip peringatan amber di bawah bilah alamat.
   - Kesalahan sertifikat SSL dicegat oleh `certificate-error` dan ditampilkan di `ErrorPage`.

## Instalasi & Perintah Menjalankan

### Prasyarat
- Node.js `>= 20`
- npm `>= 10`

### 1. Instal dependensi
```bash
npm install
```

### 2. Jalankan Mode Web (Pengembangan Cepat)
```bash
npm run dev
```
Buka `http://localhost:5173`. Keempat aplikasi contoh (`Docs`, `Mail`, `Portal Berita`, `Notes`), tab, bookmark, riwayat, incognito, dan find-in-page langsung siap diuji.

### 3. Jalankan Mode Desktop Electron
```bash
# Pengembangan (Vite + Electron dengan live reload)
npm run electron:dev

# Atau jalankan dari hasil build lokal
npm run electron:start
```

### 4. Pemeriksaan Tipe & Build Produksi
```bash
# Typecheck renderer + Electron main/preload
npm run typecheck

# Build web bundle (dist/) dan kompilasi Electron (dist-electron/)
npm run build:all

# Kemas installer desktop (macOS DMG/ZIP, Windows NSIS/Portable, Linux AppImage/deb)
npm run electron:build
```

> Catatan npm 12+: bila peringatan `allowScripts` menahan postinstall `electron`, jalankan `npm install-scripts approve electron esbuild` lalu `npm rebuild electron esbuild` sebelum menjalankan `npm run electron:dev` atau `npm run electron:build`.

## Konfigurasi Awal (Seed Apps)

Saat pertama kali dijalankan, `frameMuse` memuat 3 profil workspace terisolasi dan 4 aplikasi internal interaktif yang langsung bekerja offline maupun online:

| Aplikasi | Rute Internal | Workspace Default | Fungsi |
| :--- | :--- | :--- | :--- |
| **Docs** | `framemuse://app/docs` | Utama (`persist:ws-default`) | Editor dokumen multi-halaman tersimpan otomatis |
| **Mail** | `framemuse://app/mail` | Kantor (`persist:ws-work`) | Kotak masuk, filter folder, pencarian, arsip, dan balasan |
| **Portal Berita** | `framemuse://app/news` | Utama (`persist:ws-default`) | Artikel teknologi & keamanan untuk menguji Find in Page |
| **Notes** | `framemuse://app/notes` | Pribadi (`persist:ws-personal`) | Catatan cepat & daftar tugas interaktif |

Bookmark bawaan juga menyertakan tautan web publik nyata (Wikipedia Bahasa Indonesia, MDN Web Docs, dan DuckDuckGo) untuk menguji penjelajahan internet langsung.

## Pintasan Keyboard

| Pintasan | Aksi |
| :--- | :--- |
| `Ctrl/Cmd + T` | Buka tab baru |
| `Ctrl/Cmd + Shift + N` | Buka tab privat (incognito) |
| `Ctrl/Cmd + W` | Tutup tab aktif |
| `Ctrl/Cmd + R` | Muat ulang halaman |
| `Ctrl/Cmd + L` | Fokus & sorot bilah alamat |
| `Ctrl/Cmd + F` | Cari teks di halaman |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Pindah tab berikutnya / sebelumnya |
| `Ctrl/Cmd + +` / `-` / `0` | Perbesar / perkecil / reset zoom |
| `Ctrl/Cmd + H` | Buka/tutup panel Riwayat |
| `Ctrl/Cmd + J` | Buka/tutup panel Unduhan |
| `Ctrl/Cmd + Shift + B` | Buka/tutup panel Bookmark |
| `Esc` | Tutup Find Bar, modal, panel, atau keluar dari mode fokus |
