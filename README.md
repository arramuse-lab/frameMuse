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

1. **Mode Desktop (Electron 45 `<webview>`)**
   - Setiap tab web eksternal dimuat di dalam elemen `<webview>` yang menggunakan proses Chromium terpisah (setara navigasi *top-level*), sehingga situs dengan header `X-Frame-Options: DENY/SAMEORIGIN` maupun `Content-Security-Policy: frame-ancestors` tetap dapat dimuat secara penuh.
   - Main process mengunci setiap `<webview>` melalui event `will-attach-webview`: memaksa `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, menghapus `preload` eksternal, dan memvalidasi URL serta nama `partition`.
   - **Isolasi Sesi Multi-Akun**: setiap workspace memiliki `partition` sendiri (`persist:ws-default`, `persist:ws-work`, `persist:ws-personal`). Tab Privat memakai partition memori tanpa prefiks `persist:` (`incognito-*`) sehingga cookies, cache, dan riwayat tidak pernah ditulis ke disk.
   - **Pop-up & OAuth**: `setWindowOpenHandler` mengarahkan tautan `target="_blank"` ke tab baru di dalam aplikasi, namun tetap mengizinkan popup login/OAuth (Google, GitHub, Microsoft, Auth0, Meta/Muse, atau URL `client_id` + `redirect_uri`) sebagai jendela anak terisolasi agar callback `window.opener` berfungsi.
   - **Download & Tracker Blocker**: `session.on('will-download')` melacak progres unduhan dengan aksi pause/resume/cancel/buka file/tampilkan di folder. `webRequest` memblokir sub-request ke daftar domain iklan/tracker dasar sekaligus meneruskan event jaringan ke ekstensi Chrome (`declarativeNetRequest` / `webRequest`).

2. **Frame Aplikasi Desktop & Lokal (Jalankan & Kontrol Aplikasi Apa Pun di Dalam Tab)**
   - Mendukung penambahan dan pembukaan langsung path aplikasi lokal apa pun seperti `C:\Program Files (x86)\vMix\vMix64.exe`, `OBS`, `Notepad`, `Excel`, dll. (baik lewat dialog **Tambah Aplikasi Kustom**, **Panel Aplikasi Desktop**, maupun langsung di **Omnibox**), serta menautkan jendela desktop yang sedang terbuka di komputer.
   - **Mode Frame Interaktif (Default)**: Menjalankan aplikasi lokal dan menampilkannya langsung di dalam tab `<webview>` berbasis loopback lokal (`127.0.0.1`) melalui streaming jendela (`desktopCapturer` + fallback `PrintWindow` Windows), lengkap dengan **Per-Monitor DPI Awareness V2**, penerusan klik mouse (kiri/kanan/ganda/scroll), **geser (*drag*) untuk slider/fader**, penangkap ketikan & teks CDP (`Input.insertText` + `keydown` + tempel global), kontrol jendela (Fokus, Maximize, Minimize, Tutup, Mulai Ulang), serta kompatibel penuh dengan ekstensi Chrome (seperti agen AI **Muse dari Meta** yang dapat melihat dan mengontrol tab).
   - **Inspektor & Overlay Elemen UI Universal (Windows UI Automation)**: Tombol **Elemen UI** memindai tombol, menu, tab, slider, dan kolom input asli dari aplikasi desktop Windows apa pun melalui `UIAutomationClient`, menampilkannya dalam daftar pencarian maupun overlay hotspot transparan yang selaras dengan layar aplikasi sehingga **Muse dari Meta** dapat membaca label kontrol asli dan mengkliknya secara presisi.
   - **Mode Dock Native (Windows)**: Menyelaraskan posisi jendela aplikasi OS langsung ke area viewport tab secara otomatis dan melepasnya kembali dengan aman saat berpindah tab, membuka panel/modal, atau menutup aplikasi.

3. **Dukungan Ekstensi & Plugin Chrome (Manifest V3, CRX3, Side Panel)**
   - Ditenagai **Electron 45 (Chromium 156)** dan `@p2plabs/peersky-chrome-extensions` yang mendukung API ekstensi modern (`chrome.sidePanel`, `chrome.tabs`, `chrome.tabGroups`, `chrome.debugger`, `chrome.scripting`, `chrome.commands`, `chrome.declarativeNetRequest`, `chrome.storage`, `chrome.alarms`, `chrome.contextMenus`, `chrome.action`, `chrome.webNavigation`, `chrome.cookies`).
   - Dapat memasang langsung ekstensi dari tautan **Chrome Web Store** (termasuk **Muse dari Meta**: `https://chromewebstore.google.com/detail/jnakhhjmpmoohbjgfccbccfoifnmbdjd`) — otomatis mengunduh paket CRX3 resmi, mempertahankan ID ekstensi asli dari kunci publik tanda tangan CRX3, membukanya di **Extension Side Panel** bawaan `frameMuse` (termasuk pintasan `Alt+Shift+C`), serta mendukung instalasi berkas `.crx`/`.zip` dan folder *unpacked*.

4. **Agen Kursor AI Bawaan (Multi-Provider: Gemini API, ChatGPT / OpenAI, Ollama / Custom)**
   - Panel **Agen AI** (`Ctrl+Shift+A`) memungkinkan Anda memerintahkan kursor dan keyboard Windows secara langsung lewat prompt berbahasa Indonesia/Inggris menggunakan **Google Gemini API** (`@google/genai`, default `gemini-helium`), **OpenAI / ChatGPT API** (`gpt-4o`, `gpt-4.1`, dll.), atau **endpoint OpenAI-compatible** (Ollama lokal / OpenRouter).
   - Dapat membuka aplikasi Windows lain secara otomatis (`launch_app` mendukung nama aplikasi seperti `notepad`, `word`, `excel`, `calc`, `capcut`, `vmix`, pencarian shortcut Start Menu, maupun path `.exe`), beralih antar-jendela (`switch_window`), mengamati screenshot + daftar elemen tombol Windows UI Automation, serta mengeksekusi klik, double-click, klik kanan, drag, scroll, ketik teks, dan pintasan keyboard.
   - Dilengkapi enkripsi API Key lokal (`safeStorage`), mode **Konfirmasi Tiap Langkah**, log visual tangkapan layar per langkah, dan pintasan **Stop Darurat global (`Ctrl+Shift+Esc`)**.

5. **Mode Web Murni (`<iframe>` Fallback)**
   - Saat dibuka di browser biasa (tanpa Electron), aplikasi otomatis memakai `<iframe>` dengan atribut `sandbox` ketat dan banner informatif bila situs tujuan memblokir penyematan karena `X-Frame-Options` atau `CSP frame-ancestors`, lengkap dengan tombol **Buka di tab baru**.
   - Kontrol aplikasi lokal dan instalasi ekstensi Chrome tersedia penuh pada versi desktop Electron (`npm run electron:dev` atau installer Windows `.exe`).

6. **Keamanan Inti**
   - Skema web berbahaya (`javascript:`, `vbscript:`, `file:`, `data:`, `chrome:`, `electron:`) ditolak di parser Omnibox (`src/utils/url.ts`) maupun di main process (`electron/security.ts`). Halaman `chrome-extension://` hanya diizinkan untuk ekstensi yang benar-benar terpasang di sesi workspace aktif.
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

## Soul dan Memory lokal di Electron

**Memori → Belajar otomatis di perangkat ini** aktif sejak awal. Tulis preferensi biasa di Perintah Agen, misalnya “Saya suka desain minimalis” atau “Jawab lebih ringkas”. Pernyataan preferensi yang dikenali dan berdiri sendiri diproses tanpa API. Muse juga belajar dari jawaban klarifikasi saat menjalankan tugas.

- **Soul** menyimpan gaya, panjang, bahasa, dan format jawaban yang dikenali. Koreksi terbaru menggantikan preferensi sejenis. Mode ringkas melipat detail langkah yang sudah dijalankan.
- **Memory** menyimpan fakta singkat dan frekuensi pemakaian aplikasi yang dikenali setelah agen berhasil membuka atau beralih jendela. Aplikasi yang digunakan dalam dua tugas atau lebih dapat muncul di perintah cepat.
- **Hasil belajar** menampung hingga 40 catatan. Pilih **Lupakan**, hapus semua hasil belajar, atau jeda pembelajaran dan penggunaan catatan otomatis. Pembelajaran memakai aturan sederhana yang dapat melewatkan atau salah menafsirkan pesan. Tidak ada pemantauan latar belakang di luar tugas agen.

Profil tersimpan tanpa enkripsi di folder `userData` Electron sebagai `muse-memory.json` dan `muse-learning.json`. Jangan masukkan profil, cadangan, atau dokumen pribadi ke Git, log, dan paket distribusi. Di perangkat baru, pilih **Memori**, pilih dokumen **Soul** atau **Memory**, gunakan **Impor .md / .txt**, lalu **Simpan profil**. Dokumen manual tetap terpisah dari hasil belajar.

Konteks profil hanya disertakan untuk endpoint OpenAI-compatible lokal di `127.0.0.1` atau `[::1]`. Gunakan server inferensi lokal tepercaya yang tidak meneruskan permintaan. Penggunaan cuplikan dokumen manual harus diaktifkan tersendiri. Penyedia daring tetap menerima isi perintah tugas, jawaban klarifikasi, riwayat aksi tugas, dan gambar layar yang diperlukan agen. Jangan sertakan informasi sensitif dalam perintah atau area tangkapan layar.

Untuk menguji, jalankan `npm run build:electron` lalu `node --test tests/museAgent.test.mjs tests/museLearning.test.mjs tests/museMemory.test.mjs`. Tes memakai data sintetis di direktori sementara.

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

## Penyempurnaan Agen Windows Otonom (Genius & Evolving Edition)

Versi ini menyempurnakan `frameMuse` menjadi agen desktop Windows yang jauh lebih responsif, cerdas, dan terus berkembang dari setiap pengamatan:

1. **Pustaka 14 Skill Master Windows & Aplikasi (`electron/windowsSkills.ts`)**
   - Mencakup pengetahuan operasional deterministik untuk **Windows 11 OS Core, File Explorer, Browser (Chrome/Edge/Firefox/Brave), Microsoft Excel, Word, PowerPoint, Outlook, VS Code/Terminal, Notepad, Calculator, Aplikasi Kreatif (CapCut/OBS/vMix/Paint/Photoshop), Aplikasi Chat (WhatsApp/Teams/Slack/Discord), PowerShell Aman, dan Pemulihan Dialog Windows**.
   - Peluncur aplikasi pintar mendukung **45+ alias aplikasi Windows**, pencarian **Registry App Paths**, dan pemindaian **Start Menu**.

2. **Eksekusi Lebih Responsif & Cepat**
   - **Atomic Multi-Action Chaining (`batch_actions`)**: Menggabungkan hingga 4 aksi deterministik berurutan (mis. klik kolom → ketik teks → tekan Enter) dalam satu giliran API (3x–5x lebih cepat).
   - **Fast Clipboard Paste** otomatis untuk teks panjang/multi-baris, easing kursor Win32 lebih cepat (~30ms), *adaptive settle delay*, serta aksi **`window_control`** (maximize, minimize, snap kiri/kanan, tutup) dan **`clipboard_read` / `clipboard_write`**.
   - **Safe Windows PowerShell (`run_command`)** dengan klasifikasi keamanan **Zero-Trust** (`safe` read-only langsung jalan, mutasi meminta persetujuan HITL, perintah destruktif diblokir).

3. **Terus Belajar dari Pengamatan & Pembelajaran Skill Mandiri**
   - **Continuous Observation Learning**: Setiap langkah terverifikasi otomatis mempelajari **Jangkar UIA (`automationId` & posisi kontrol)** dan pola keberhasilan per aplikasi Windows.
   - **Goal DAG (`plan`)** & **Memori Semantik Tier 4 (`facts`)**: Agen memecah tugas kompleks menjadi rencana terstruktur, membaca fokus & nilai teks UIA (`[FOKUS]`, `val="..."`), dan menyimpan fakta lingkungan kerja (bebas password/PII).
   - **Ajari Skill & Fakta Langsung**: Ketik `Pelajari skill: ...` atau `Ingat bahwa ...` di kolom perintah, atau gunakan formulir **Ajari Skill Windows Baru** di tab **Memori**.
   - **Konsolidasi Otomatis**: Setiap 5 sesi terpelajari, episode berulang dipromosikan otomatis menjadi Skill Terverifikasi.

### Menjalankan & Menguji di Windows
```bash
npm install
npm run typecheck
npm run build:electron
node --test tests/museAgent.test.mjs tests/museLearning.test.mjs tests/museMemory.test.mjs tests/windowsSkills.test.mjs
npm run electron:dev
# Build installer Windows (.exe NSIS & Portable):
npm run electron:build:win
```

## Pembaruan v2: Daily Task Orchestrator & Skill Ahli Tingkat Mahir
- **Daily Task & Intent Orchestrator (`electron/dailyTaskEngine.ts`)**: Otomatis mengenali 12 arketipe tugas harian & domain ahli (Rapikan Downloads/Desktop, Diagnosa Performa PC, Split-Screen Workspace, Riset Web, Email/Chat, Pemrograman, Desain UI/UX, Photoshop, Canva, CapCut Desktop, Multimedia Pro) dan menyuntikkan Pre-Flight Expert Blueprint + Quality Gate sejak langkah 1.
- **19+ Modul Skill Windows & Keahlian Tingkat Mahir (`electron/windowsSkills.ts`)**:
  - **Pemrograman & Software Engineering**: VS Code/Cursor (`Ctrl+P`, `Ctrl+Shift+P`, `F2`, `F12`, `Ctrl+.`, `Ctrl+D`), Git aman (`git status`/`diff` read-only, blokir `--force`/`reset --hard`), siklus debug → fix → build/test.
  - **Desain Grafis & UI/UX**: Figma & Illustrator (8pt spacing grid, Auto Layout `Shift+A`, Component `Ctrl+Alt+K`, tipografi, 60-30-10, kontras WCAG ≥4.5:1).
  - **Adobe Photoshop**: Workflow non-destruktif Smart Object & Layer Mask, Contextual Task Bar (Select Subject, Remove Background, Generative Fill), Camera Raw (`Ctrl+Shift+A`), Curves (`Ctrl+M`), Export As (`Ctrl+Alt+Shift+W`).
  - **Canva Desktop & Web**: Magic Shortcuts (`/`), primitif (`T/R/L/C`), Layers Panel (`Alt+1`), Tidy Up (`Alt+Shift+T`), Lock (`Alt+Shift+L`), Copy/Paste Style (`Ctrl+Alt+C/V`), preset ukuran IG/YT/Slide & export transparan/PDF Print.
  - **CapCut Desktop Windows**: `Ctrl+B` split, `Q`/`W` ripple trim, pemulihan Blade Trap (`B` → `A`), Lock track musik A2 sebelum ripple cut V1, Proxy 4K, Auto Captions T1 & export SRT terpisah, Reduce Noise khusus dialog + Loudness Normalization.
  - **Multimedia, Video & Audio Pro**: Premiere Pro, DaVinci Resolve (`J/K/L`, `I/O`, `Ctrl+\`), OBS/vMix, standar loudness (-14 LUFS web / -16 LUFS mobile), dan jalur kilat FFmpeg/FFprobe CLI.
- **UI Peluncur 1-Klik (`CursorAgentPanel.tsx`)**: Tab tugas cepat berkategori (*Harian, Coding, Desain, Video*) dan badge Mode Ahli aktif.

## Pembaruan v3: Arsitektur Kognitif System-1/System-2 & Dynamic Prompt Compiler (Skala 1.000.000+ Baris Pengetahuan)
Alih-alih memasukkan 1.000.000 baris prompt statis sekaligus (yang akan menyebabkan error `context length exceeded` pada semua API LLM dan menurunkan akurasi penalaran), v3 menggunakan arsitektur **Dynamic Token-Budget Prompt Compiler + Indexed Knowledge Shards**:
- **Mesin Kognitif Adaptif (`electron/cognitiveEngine.ts`)**: Otomatis berpindah antara **System-1 Ultra-Fast** (tugas rutin cepat) dan **System-2 Deep Reasoning** (coding, desain/video pro, atau pemulihan otomatis saat layar tidak berubah), lengkap dengan `confidence_score`, `verification_check`, dan `fallback_plan`.
- **Failure-Mode Diagnostics**: Mendeteksi otomatis jebakan *Blade/Edit Mode* (CapCut/Photoshop/Canva/Excel), *Focus/Modal Trap*, dan *Strategy Exhaustion*, lalu menyuntikkan strategi pemulihan taktis.
- **Knowledge Shards Modular & Ekspansi Disk Tak Terbatas (`electron/megaKnowledgeBase.ts`)**: Menyediakan shard pengetahuan padat bawaan PLUS pemuat otomatis `userData/knowledge/*.md` yang dapat menampung **1.000.000+ baris SOP/playbook** di disk dan hanya mengompilasi shard paling relevan sesuai anggaran token provider (Gemini / OpenAI / Ollama).
- **Distilasi Makro Otonom**: Setiap eksekusi multi-langkah yang terverifikasi sukses otomatis disuling menjadi skill prosedural baru di memori jangka panjang agar agen terus berevolusi.
