import type { AgentMemorySkill, WindowsSkillDefinition } from './types';

/**
 * Built-in Master Windows OS, Daily User & Expert Domain Skill Library (22 Modules).
 * Research-backed Windows shortcuts, non-destructive professional workflows, deterministic
 * CLI commands, pitfalls/traps, and expert quality gates across:
 * - Windows 11 Daily Operations & Diagnostics
 * - Expert Programming & Software Engineering (VS Code, Cursor, Git, Terminal)
 * - Expert Graphic Design & UI/UX (Figma, Illustrator, Typography, 8pt Grid, WCAG)
 * - Expert Adobe Photoshop (Non-Destructive Masks, Smart Objects, Contextual Task Bar, Camera Raw)
 * - Expert Canva (Magic Shortcuts, Primitives, Layers, Tidy Up, Brand Kit, Print/PNG Export)
 * - Expert CapCut Desktop (Ripple Q/W, Blade-Trap Recovery, Lock A2 Music, Auto-Captions SRT, Proxy)
 * - Expert Multimedia, Video & Audio Production (Premiere Pro, DaVinci Resolve, OBS, vMix, FFmpeg, LUFS)
 */
export const BUILTIN_WINDOWS_SKILLS: WindowsSkillDefinition[] = [
  // ── 1. CORE WINDOWS OS & DAILY USER MASTERY ─────────────────────────────────
  {
    id: 'win-os-core',
    name: 'Windows 11 OS & Window Navigation',
    category: 'os',
    skillTier: 'core',
    appPatterns: ['windows', 'desktop', 'explorer', 'shell', 'taskbar', 'start', 'layar penuh', 'settings'],
    intentKeywords: [
      'windows', 'desktop', 'jendela', 'window', 'snap', 'taskbar', 'start',
      'settings', 'pengaturan', 'screenshot', 'clipboard', 'tutup', 'minimize', 'maximize',
    ],
    shortcuts: [
      'Win+E (File Explorer)',
      'Win+I (Windows Settings)',
      'Win+R (Run Dialog)',
      'Win+D (Show Desktop)',
      'Alt+Tab (Switch App)',
      'Alt+F4 (Close Active Window)',
      'Win+Left/Right (Snap Window)',
      'Win+V (Clipboard History)',
      'Win+Shift+S (Snipping Tool)',
      'Ctrl+Shift+Esc (Task Manager)',
    ],
    procedure: [
      'Gunakan launch_app untuk membuka aplikasi baru atau switch_window untuk berpindah ke aplikasi yang sudah terbuka.',
      'Gunakan window_control (maximize/snap_left/snap_right/minimize/close) daripada mengklik tombol kecil di pojok kanan atas jendela.',
      'Saat memindahkan teks panjang antar-aplikasi, gunakan clipboard_read / clipboard_write atau Ctrl+C / Ctrl+V.',
    ],
    pitfalls: [
      'Jangan menebak posisi ikon taskbar jika launch_app atau switch_window tersedia.',
      'Jika jendela tidak merespons klik, pastikan tidak ada dialog modal/UAC yang menghalangi.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-daily-user-ops',
    name: 'Daily Computer User Mastery (Rapikan File, Setup Workspace, Tugas Harian)',
    category: 'daily',
    skillTier: 'expert',
    appPatterns: ['windows', 'explorer', 'downloads', 'desktop', 'documents', 'layar penuh'],
    intentKeywords: [
      'harian', 'daily', 'rapikan', 'organisir', 'bereskan', 'downloads', 'desktop',
      'workspace', 'split screen', 'bagi layar', 'rutinitas', 'pagi', 'kerja', 'arsip', 'zip', 'ekstrak', 'rename massal',
    ],
    shortcuts: [
      'Win+Left / Win+Right (Split-Screen 50/50)',
      'Win+Ctrl+D (Virtual Desktop Baru)',
      'Win+Ctrl+Left/Right (Pindah Virtual Desktop)',
      'Ctrl+Shift+N (Folder Baru)',
      'F2 (Rename Cepat)',
    ],
    procedure: [
      'Untuk tugas merapikan folder (Downloads/Desktop): inspeksi isi folder dulu dengan run_command (Get-ChildItem + Group-Object Extension), tampilkan rencana pengelompokan (Dokumen, Gambar, Video, Arsip, Installer), lalu eksekusi pemindahan rapi setelah persetujuan jika memodifikasi banyak file.',
      'Untuk setup workspace split-screen harian: launch_app/switch_window aplikasi 1 -> window_control(snap_left) -> launch_app/switch_window aplikasi 2 -> window_control(snap_right).',
      'Untuk arsip/ekstrak ZIP: gunakan PowerShell Compress-Archive / Expand-Archive (dengan konfirmasi) agar bebas klik berulang.',
    ],
    pitfalls: [
      'Jangan pernah menghapus file di Downloads/Desktop secara permanen saat diminta "rapikan" — pindahkan ke subfolder kategori atau folder Arsip.',
    ],
    qualityChecks: [
      'Verifikasi daftar file/folder akhir lewat Get-ChildItem agar tidak ada file penting yang salah pindah atau hilang.',
      'Pastikan kedua jendela split-screen benar-benar terlihat sejajar tanpa saling menutupi.',
    ],
    deterministicCommands: [
      'Get-ChildItem "$env:USERPROFILE\\Downloads" -File | Group-Object Extension | Select-Object Name,Count | Sort-Object Count -Descending',
      'Get-ChildItem "$env:USERPROFILE\\Desktop" | Select-Object Name,Length,LastWriteTime',
    ],
    source: 'builtin',
  },
  {
    id: 'win-pc-diagnostics',
    name: 'PC Health, Performa, Storage & Troubleshooting Windows',
    category: 'daily',
    skillTier: 'expert',
    appPatterns: ['taskmgr', 'settings', 'powershell', 'windows', 'system', 'layar penuh'],
    intentKeywords: [
      'lemot', 'lambat', 'lag', 'hang', 'ram', 'cpu', 'memori', 'disk', 'storage', 'penuh',
      'baterai', 'wifi', 'internet', 'ip', 'jaringan', 'performa', 'kesehatan pc', 'diagnosa', 'cek pc', 'cek laptop', 'temp', 'cache',
    ],
    shortcuts: [
      'Ctrl+Shift+Esc (Task Manager)',
      'Win+I (Settings -> System -> Storage)',
      'Win+X (Quick Link Power User Menu)',
    ],
    procedure: [
      'Jalankan diagnosa deterministik read-only lewat run_command: cek Top 10 proses berdasarkan CPU & RAM (WorkingSet64), kapasitas drive (Get-PSDrive / Get-Volume), dan status jaringan (Get-NetIPAddress / Test-Connection).',
      'Analisis akar masalah secara konkret (mis. browser makan 6GB RAM, drive C sisa <10%, atau proses zombie) dan sampaikan rekomendasi aman sebelum menutup proses atau membersihkan temp.',
      'Wajib ask_user sebelum menjalankan Stop-Process atau membersihkan folder Temp/Recycle Bin.',
    ],
    pitfalls: [
      'Jangan pernah mematikan proses sistem inti Windows (svchost, csrss, lsass, explorer, dwm).',
    ],
    qualityChecks: [
      'Laporkan angka nyata (GB tersisa, % pemakaian RAM/Disk, nama proses terberat) langsung dari output sistem — dilarang menebak.',
    ],
    deterministicCommands: [
      'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name,Id,@{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}},CPU',
      'Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter,FileSystemLabel,@{N="Free_GB";E={[math]::Round($_.SizeRemaining/1GB,2)}},@{N="Total_GB";E={[math]::Round($_.Size/1GB,2)}}',
    ],
    source: 'builtin',
  },
  {
    id: 'win-file-explorer',
    name: 'Windows File Explorer & Manajemen Berkas',
    category: 'os',
    skillTier: 'core',
    appPatterns: ['explorer', 'file explorer', 'folder', 'berkas', 'downloads', 'documents'],
    intentKeywords: [
      'file', 'folder', 'berkas', 'direktori', 'rename', 'salin', 'pindah',
      'cari file', 'explorer', 'downloads', 'dokumen', 'copy', 'move',
    ],
    shortcuts: [
      'Ctrl+L / Alt+D (Fokus Address Bar Path)',
      'Ctrl+Shift+N (Buat Folder Baru)',
      'F2 (Rename File/Folder)',
      'Ctrl+F (Cari di Folder Aktif)',
      'Alt+Up (Naik ke Parent Folder)',
      'Ctrl+C / Ctrl+X / Ctrl+V (Copy/Cut/Paste)',
      'Enter (Buka File/Folder Terpilih)',
    ],
    procedure: [
      'Untuk inspeksi daftar file/folder secara instan dan akurat 100%, utamakan run_command (PowerShell Get-ChildItem / Test-Path) sebelum membuka GUI File Explorer.',
      'Di GUI File Explorer, tekan Ctrl+L lalu ketik path lengkap + Enter (bisa dalam satu batch_actions) daripada klik folder satu per satu.',
      'Minta konfirmasi ask_user sebelum menghapus file atau folder permanen.',
    ],
    pitfalls: [
      'Path Windows >260 karakter bisa gagal di dialog klasik; gunakan path singkat jika memungkinkan.',
    ],
    source: 'builtin',
  },

  // ── 2. EXPERT PROGRAMMING & SOFTWARE ENGINEERING ────────────────────────────
  {
    id: 'win-programming-expert',
    name: 'Ahli Pemrograman & Software Engineering (VS Code / Cursor / Git / Terminal)',
    category: 'dev',
    skillTier: 'expert',
    appPatterns: [
      'code', 'vscode', 'visual studio', 'cursor', 'windsurf', 'windowsterminal',
      'wt', 'powershell', 'cmd', 'git', 'postman', 'docker', 'pycharm', 'idea', 'webstorm',
    ],
    intentKeywords: [
      'kode', 'code', 'coding', 'program', 'pemrograman', 'vscode', 'cursor', 'terminal',
      'git', 'commit', 'push', 'pull', 'branch', 'debug', 'bug', 'error', 'fix', 'refactor',
      'test', 'build', 'compile', 'npm', 'python', 'typescript', 'javascript', 'react', 'api', 'script', 'repo',
    ],
    shortcuts: [
      'Ctrl+P (Quick Open File)',
      'Ctrl+Shift+P (Command Palette)',
      'Ctrl+` (Toggle Integrated Terminal)',
      'Ctrl+Shift+F (Global Search Across Repo)',
      'F12 (Go to Definition) / Shift+F12 (Find References)',
      'F2 (Safe Symbol Rename Across Files)',
      'Ctrl+. (Quick Fix / Auto-Import)',
      'Ctrl+D (Multi-Cursor Select Next Match)',
      'Ctrl+B (Toggle Sidebar) / Ctrl+\\ (Split Editor)',
      'Ctrl+S / Ctrl+K S (Save / Save All)',
    ],
    procedure: [
      'Ikuti siklus Senior Engineer: (1) Pahami struktur repo & git status via run_command, (2) Reproduksi bug/error dan baca stack trace utuh, (3) Edit terarah tanpa merusak modul lain, (4) Verifikasi deterministik lewat typecheck/lint/unit test/build.',
      'Di VS Code / Cursor: gunakan Ctrl+P untuk loncat ke file dan Ctrl+G (line:col) untuk langsung menuju baris error daripada scroll manual.',
      'Gunakan F2 untuk rename simbol lintas file secara aman (AST-aware) dan Ctrl+. untuk quick-fix import/typing.',
      'Untuk membaca file kode, mencari simbol, atau cek git diff/log, utamakan run_command (Get-Content, Select-String, git status, git diff) agar 10x lebih cepat dan 100% akurat.',
    ],
    pitfalls: [
      'Jangan pernah menjalankan git push --force, git reset --hard, atau menghapus branch/database tanpa konfirmasi ask_user.',
      'Jangan mengklaim bug selesai sebelum build/typecheck/test benar-benar lolos tanpa error.',
    ],
    qualityChecks: [
      'Pastikan file tersimpan (tidak ada indikator dot unsaved di tab editor).',
      'Jalankan verifikasi build/typecheck/test atau eksekusi skrip dan pastikan exit code 0.',
      'Periksa git status / git diff agar tidak ada kode debug/secret yang tertinggal.',
    ],
    deterministicCommands: [
      'git status -sb',
      'git diff --stat',
      'Get-ChildItem -Depth 2 -Name',
    ],
    source: 'builtin',
  },

  // ── 3. EXPERT GRAPHIC DESIGN, UI/UX & CREATIVE TOOLS ────────────────────────
  {
    id: 'win-design-uiux-expert',
    name: 'Ahli Desain Grafis & UI/UX (Figma / Illustrator / Sistem Desain & Tipografi)',
    category: 'design',
    skillTier: 'expert',
    appPatterns: ['figma', 'illustrator', 'xd', 'affinity', 'coreldraw', 'inkscape', 'penpot', 'framer'],
    intentKeywords: [
      'desain', 'design', 'ui', 'ux', 'figma', 'illustrator', 'wireframe', 'prototype',
      'layout', 'tipografi', 'font', 'warna', 'palet', 'kontras', 'wcag', 'grid', 'poster',
      'logo', 'branding', 'landing page', 'mockup', 'komponen', 'auto layout',
    ],
    shortcuts: [
      'F (Figma Frame) / R (Rectangle) / T (Text) / P (Pen)',
      'Shift+A (Add Auto Layout di Figma)',
      'Ctrl+Alt+K (Create Component) / Ctrl+Alt+B (Detach)',
      'K (Scale Tool proporsional) / V (Move Tool)',
      'Ctrl+D (Duplicate with Smart Spacing)',
      'Ctrl+G (Group) / Ctrl+Shift+G (Ungroup)',
      'Alt+H / Alt+V (Align Horizontal / Vertical Center)',
      'Ctrl+Shift+E (Export Assets)',
      'Shift+1 (Zoom to Fit) / Shift+2 (Zoom to Selection)',
    ],
    procedure: [
      'Terapkan prinsip Senior Creative Director & UI/UX: gunakan grid kelipatan 8pt (padding/gap 8, 16, 24, 32, 48px), hierarki tipografi tegas (Display/H1 -> H2 -> Body -> Caption, maksimal 2 keluarga font), dan aturan warna 60-30-10 (60% netral/kanvas, 30% sekunder, 10% aksen CTA).',
      'Pastikan kontras teks memenuhi standar WCAG AA (>=4.5:1 untuk body text, >=3:1 untuk teks besar/ikon UI) dan beri whitespace lega agar desain tidak sesak.',
      'Di Figma: bungkus elemen berulang dengan Shift+A (Auto Layout) daripada posisi manual agar responsif saat teks berubah; gunakan Component (Ctrl+Alt+K) untuk tombol/kartu berulang.',
      'Untuk vektor/logo di Illustrator/Figma: pastikan stroke & corner radius konsisten, gunakan Align Tools daripada menggeser mata.',
    ],
    pitfalls: [
      'Hindari mencampur >2 jenis font, memakai teks rata tengah untuk paragraf panjang, atau menempelkan teks langsung di atas foto ramai tanpa overlay gelap/scrim.',
      'Jangan merenggangkan gambar/logo secara tidak proporsional — selalu tahan Shift atau pakai Scale Tool (K).',
    ],
    qualityChecks: [
      'Periksa visual alignment (rata kiri/tengah konsisten), margin tepi aman (safe area), dan keterbacaan teks pada ukuran 100% zoom.',
      'Pastikan tidak ada elemen bertumpuk tidak sengaja, teks terpotong (clipping), atau kontras pudar.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-photoshop-expert',
    name: 'Ahli Adobe Photoshop (Non-Destructive Retouch, Masking, Camera Raw & Export)',
    category: 'design',
    skillTier: 'expert',
    appPatterns: ['photoshop', 'adobe photoshop', 'psd', 'psb'],
    intentKeywords: [
      'photoshop', 'psd', 'retouch', 'hapus background', 'remove background', 'masking',
      'layer mask', 'smart object', 'camera raw', 'curves', 'levels', 'color grading',
      'generative fill', 'seleksi', 'select subject', 'crop', 'resize', 'export png', 'edit foto', 'manipulasi foto',
    ],
    shortcuts: [
      'Ctrl+J (Duplicate Layer / Selection ke Layer Baru)',
      'Ctrl+T (Free Transform) / Ctrl+Shift+T (Transform Again)',
      'Ctrl+Shift+A (Camera Raw Filter)',
      'Ctrl+M (Curves) / Ctrl+L (Levels) / Ctrl+U (Hue/Saturation)',
      'Ctrl+Alt+G (Create/Release Clipping Mask)',
      'Ctrl+D (Deselect) / Ctrl+Shift+I (Invert Selection)',
      'Ctrl+] / Ctrl+[ (Geser Layer Naik/Turun)',
      'Ctrl+Shift+C (Copy Merged)',
      'Ctrl+Alt+I (Image Size) / Ctrl+Alt+C (Canvas Size)',
      'Ctrl+Alt+Shift+W (Export As PNG/JPG/WebP)',
      'V (Move) | W (Object/Quick Selection) | B (Brush) | C (Crop) | T (Type) | Z (Zoom)',
    ],
    procedure: [
      'PRINSIP NON-DESTRUKTIF WAJIB: selalu duplikasi layer Background (Ctrl+J) atau ubah menjadi Smart Object (Klik kanan layer -> Convert to Smart Object) sebelum menerapkan filter, scaling, atau Camera Raw.',
      'Untuk seleksi subjek & hapus background super cepat: gunakan Contextual Task Bar (Window > Contextual Task Bar) -> klik "Select Subject" atau "Remove Background" (otomatis membuat Layer Mask non-destruktif) atau "Generative Fill".',
      'Untuk memperbaiki tepi rambut/objek halus: buka Select and Mask, aktifkan Refine Hair / Decontaminate Colors, lalu output sebagai Layer Mask — JANGAN pernah menghapus piksel permanen dengan Eraser Tool.',
      'Untuk koreksi warna pro: gunakan Adjustment Layers (Curves Ctrl+M, Levels Ctrl+L, Hue/Saturation) + Clipping Mask (Ctrl+Alt+G) ke layer target, atau Camera Raw Filter (Ctrl+Shift+A) pada Smart Object.',
      'Sebelum ekspor: cek Image Size (Ctrl+Alt+I) — 72 PPI sRGB untuk web/sosmed, 300 PPI CMYK untuk cetak. Ekspor web via Ctrl+Alt+Shift+W (Export As: PNG-24 transparan atau JPG 85% Convert to sRGB) dan simpan master .PSD (Ctrl+S).',
    ],
    pitfalls: [
      'Jika shortcut huruf (V/B/T/W) tidak bekerja, pastikan Caps Lock mati dan kamu tidak sedang di mode edit Type Tool (tekan Ctrl+Enter atau Escape untuk commit/keluar teks).',
      'Jangan merge/flatten semua layer sebelum menyimpan salinan master .PSD.',
    ],
    qualityChecks: [
      'Pastikan pinggiran masking bersih (tidak ada halo putih/hijau saat dites di atas background kontras).',
      'Verifikasi file master .PSD tersimpan dan file ekspor (PNG/JPG) ada di folder tujuan dengan dimensi & profil warna sRGB yang benar.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-canva-expert',
    name: 'Ahli Canva Desktop & Web (Magic Shortcuts, Layers, Tidy Up & Brand Export)',
    category: 'design',
    skillTier: 'expert',
    appPatterns: ['canva', 'canva.com'],
    intentKeywords: [
      'canva', 'feed ig', 'instagram', 'reels cover', 'story', 'thumbnail youtube',
      'poster', 'flyer', 'banner', 'slide canva', 'presentasi canva', 'konten sosmed', 'infografis', 'template',
    ],
    shortcuts: [
      '/ atau Ctrl+E (Magic Shortcuts / Quick Actions Search)',
      'T (Tambah Teks) | R (Persegi) | L (Garis) | C (Lingkaran)',
      'Alt+1 (Buka Panel Layers untuk Seleksi Elemen Bertumpuk)',
      'Alt+Shift+T (Tidy Up — Rapikan Jarak & Alignment Otomatis)',
      'Ctrl+D (Duplikasi Elemen) | Ctrl+G / Ctrl+Shift+G (Group/Ungroup)',
      'Alt+Shift+L (Lock/Unlock Elemen Background)',
      'Ctrl+] / Ctrl+[ (Layer Maju/Mundur) | Ctrl+Alt+] / [ (Ke Depan/Belakang)',
      'Ctrl+Shift+L / C / R (Rata Kiri / Tengah / Kanan Teks)',
      'Ctrl+Shift+, / . (Kecilkan / Besarkan Ukuran Font)',
      'Ctrl+Alt+C / Ctrl+Alt+V (Salin & Tempel Style Teks)',
      'Ctrl+Enter (Tambah Halaman Baru) | Ctrl+F (Find & Replace Teks)',
      'Shift+Arrow (Geser 10px) | Arrow (Geser 1px) | Ctrl+Alt+0 (Fit Page)',
    ],
    procedure: [
      'Tentukan ukuran kanvas tepat sejak awal: IG Feed Portrait 1080x1350 (optimal engagement), IG Story/Reels/TikTok 1080x1920, YouTube Thumbnail 1280x720, Slide Presentasi 1920x1080.',
      'Gunakan shortcut 1-tombol (T, R, L, C) atau Magic Shortcuts (/) untuk menambahkan elemen, grafik, dan frame secara instan tanpa berburu menu.',
      'Saat mengedit elemen yang bertumpuk di belakang teks/gambar, JANGAN klik berulang secara acak — tekan Alt+1 untuk membuka Layers Panel dan pilih layer secara deterministik.',
      'Kunci background (Alt+Shift+L) agar tidak ikut tergeser; pilih beberapa kartu/ikon lalu tekan Alt+Shift+T (Tidy Up) agar jarak dan alignment simetris 100%.',
      'Gunakan Ctrl+Alt+C dan Ctrl+Alt+V untuk menyalin style font/warna antar-heading agar konsisten di semua halaman, dan Ctrl+F untuk Find & Replace teks massal.',
      'Ekspor via Share -> Download: pilih PNG (centang Transparent Background untuk aset/logo), JPG kualitas tinggi untuk foto web, atau PDF Print (CMYK + Crop Marks & Bleed) untuk percetakan.',
    ],
    pitfalls: [
      'Saat kursor sedang di dalam kotak teks, tombol T/R/L/C akan mengetik huruf — tekan Escape dulu untuk keluar dari edit teks sebelum memakai single-key shortcuts.',
      'Periksa elemen bertanda mahkota Pro jika akun pengguna gratis agar tidak terkena watermark saat Download.',
    ],
    qualityChecks: [
      'Zoom ke Fit Page (Ctrl+Alt+0) dan pastikan teks judul terbaca jelas bahkan dalam ukuran kecil (thumbnail check).',
      'Pastikan tidak ada teks terpotong, font acak-acakan, atau jarak antar-elemen miring (gunakan Tidy Up).',
    ],
    source: 'builtin',
  },

  // ── 4. EXPERT MULTIMEDIA, VIDEO & AUDIO PRODUCTION ──────────────────────────
  {
    id: 'win-capcut-creative-template-mastery',
    name: 'CapCut Creative Template Mastery (Foundation & Evolving)',
    category: 'multimedia',
    skillTier: 'expert',
    appPatterns: ['capcut', 'capcut desktop', 'capcut.exe'],
    intentKeywords: [
      'template capcut', 'capcut template', 'kreatif', 'beat sync', 'keyframe',
      'graphs', 'smooth', 'ease in', 'ease out', 'velocity', 'speed curve',
      'optical flow', 'slow motion', 'slowmo', 'masking', 'mask', 'motion blur',
      'hsl', 'color grading', 'background removal', 'overlay', 'placeholder',
      'post as template', 'jedag jedug', 'jedag-jedug', 'aesthetic vlog', 'cinematic',
      'whoosh', 'beat drop', '9:16', '16:9', '1:1',
    ],
    shortcuts: [
      'Ctrl+B (Split presisi buang jeda kosong)',
      'M (Tambah Beat Marker sinkronisasi musik)',
      'Alt+K / ikon berlian (Tambah Keyframe Position/Scale/Rotate/Opacity)',
      'Ctrl+E (Export 1080p/60fps & Post as Template)',
      'V / B (Select Mode vs Blade/Split Mode)',
      'Ctrl+Z / Ctrl+Shift+Z (Undo / Redo cepat)',
    ],
    procedure: [
      '1) Atur Rasio Aspek sesuai target platform: 9:16 (TikTok/Reels/Shorts), 16:9 (YouTube), atau 1:1 (Instagram Feed).',
      '2) Impor audio/lagu tren terlebih dahulu, aktifkan Beat Sync / tandai ketukan beat, lalu impor klip dan potong presisi (Split Ctrl+B) membuang seluruh jeda kosong.',
      '3) Terapkan Keyframe (Position/Scale/Rotate/Opacity) lalu wajib buka menu Graphs di antara 2 keyframe dan pilih Smooth atau Ease In/Out agar gerakan tidak kaku.',
      '4) Untuk Velocity/Slow-Mo, buka Speed -> Curve (tarik atas cepat, bawah lambat) dan WAJIB aktifkan Optical Flow pada slow-motion ekstrem agar frame tetap mulus.',
      '5) Buat transisi rapi (bawaan 0,3-0,6 detik) atau transisi manual kustom memakai Motion Blur (Pan/Zoom) dan Mask (garis/lingkaran/persegi) yang dianimasikan dengan keyframe.',
      '6) Lakukan Visual Polish & Color Grading via Adjust (Contrast, Saturation, HSL, Vignette) untuk menyatukan warna antar klip; gunakan Background Removal & Overlay bila butuh kedalaman visual.',
      '7) Tambahkan Auto-Caption (WAJIB koreksi ejaan manual) + teks animasi ringan + SFX transisi (whoosh / beat drop).',
      '8) Jaga durasi template 15-30 detik, hindari tumpukan efek berlebihan, tandai Klip Placeholder yang dapat diganti pengguna lain, lalu Export / Post as Template dengan judul & tagar relevan.',
    ],
    pitfalls: [
      'Membiarkan gerakan keyframe linear tanpa Graphs (Smooth / Ease In-Out) sehingga animasi terasa kaku/robotik.',
      'Membuat slow-motion ekstrem tanpa mengaktifkan Optical Flow sehingga video patah-patah.',
      'Durasi transisi terlalu panjang (>0.6 detik) atau efek menumpuk berlebihan sehingga template sulit dipersonalisasi pengguna lain.',
      'Lupa mengoreksi typo pada hasil Auto-Caption atau lupa menandai Klip Placeholder sebelum Post as Template.',
    ],
    qualityChecks: [
      'Rasio aspek cocok dengan target platform (9:16, 16:9, atau 1:1).',
      'Seluruh perpindahan klip tepat pada ketukan beat tanpa jeda kosong.',
      'Keyframe memakai kurva Graphs (Smooth/Ease) dan slow-mo memakai Optical Flow.',
      'Durasi template berada di kisaran 15-30 detik dengan warna konsisten (Adjust/HSL) dan ejaan Auto-Caption sudah dikoreksi.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-capcut-expert',
    name: 'Ahli CapCut Desktop Windows (Pro Timeline, Ripple Cut, Auto-Captions & Export)',
    category: 'multimedia',
    skillTier: 'expert',
    appPatterns: ['capcut', 'capcut desktop'],
    intentKeywords: [
      'capcut', 'edit video', 'potong video', 'cut video', 'subtitle', 'caption',
      'auto caption', 'srt', 'reels', 'tiktok', 'shorts', 'transisi', 'audio video', 'render capcut', 'export video',
    ],
    shortcuts: [
      'Ctrl+B (Split Klip Terpilih di Playhead — Tetap di Mode Select)',
      'Ctrl+Shift+B (Split Semua Track Tidak Terkunci di Playhead)',
      'B (Blade/Split Mode) -> WAJIB tekan A segera setelah selesai agar kembali ke Select Arrow!',
      'Q (Ripple Trim Kiri Playhead) | W (Ripple Trim Kanan Playhead)',
      'Ctrl+Shift+D (Hapus Klip & Tutup Celah / Ripple Delete)',
      'Space (Play/Pause) | Left/Right (1 Frame) | Shift+Left/Right (5 Frame)',
      'Up/Down (Lompat ke Titik Cut Sebelumnya/Berikutnya)',
      'Shift+Z (Fit Seluruh Timeline) | Ctrl+Plus / Ctrl+Minus (Zoom Timeline)',
      'P (Toggle Main Track Magnet) | N (Toggle Auto Snapping)',
      'Ctrl+I (Import Media) | Ctrl+N (Proyek Baru) | Ctrl+T (Tambah Teks Manual)',
      'Enter (Split Blok Caption) | Ctrl+Enter (Baris Baru Dalam Caption)',
    ],
    procedure: [
      'PREP PROYEK PRO: Import media (Ctrl+I), atur rasio aspek (9:16 Reels/TikTok/Shorts atau 16:9 YouTube), dan aktifkan Proxy di Project Settings jika mengedit footage 4K agar playback mulus.',
      'LOCK MUSIK SEBELUM RIPPLE EDIT: Sebelum memotong jeda/diam pada A-roll (V1) menggunakan Q, W, atau Ctrl+Shift+D, KUNCI (Lock) track musik latar (A2) agar lagu tidak ikut terpotong dan ritme tetap utuh.',
      'POTONG PRESISI: Gunakan Ctrl+B (split tunggal tanpa pindah tool) atau Q/W (ripple trim kilat) dan panah Left/Right (1 frame) untuk memotong tepat sebelum suku kata dimulai.',
      'AUDIO BERSIH: Terapkan Reduce Noise / Enhance Voice HANYA pada klip dialog/A-roll (bukan pada musik/SFX/ambient), lalu aktifkan Loudness Normalization pada track dialog agar volume rata.',
      'AUTO CAPTIONS & SRT: Buka Text -> Auto Captions (pilih bahasa yang tepat, mis. Indonesian/English) -> hasil masuk ke track T1 -> rapikan typo & pecah baris panjang dengan Enter/Ctrl+Enter. Untuk ekspor file .SRT terpisah: buka Export -> centang Caption Export (SRT) dan matikan Video Export.',
      'EXPORT OPTIMAL: Klik Export -> atur resolusi (1080p atau 4K), Frame Rate sesuai footage (30fps/60fps), Codec H.264 (kompatibilitas universal) atau HEVC (ukuran lebih hemat), Bitrate Recommended/Higher, lalu verifikasi folder output.',
    ],
    pitfalls: [
      'JEBAKAN BLADE MODE (B): Setelah menekan B, setiap klik akan memotong klip — segera tekan A untuk kembali ke Select Tool!',
      'JEBAKAN FOKUS TEKS: Jika Ctrl+B tiba-tiba tidak memotong klip, kursor biasanya terjebak di kotak edit teks/caption — tekan Escape lalu klik klip di timeline sekali lagi.',
      'Jika Main Track Magnet (P) aktif saat ingin memberi jarak/celah manual, matikan dulu dengan P.',
    ],
    qualityChecks: [
      'Putar preview pada titik transisi/cut utama untuk memastikan tidak ada frame hitam (flash frame), audio klik/pop, atau caption keluar dari safe zone TikTok/Reels.',
      'Verifikasi file MP4/SRT hasil export benar-benar tercipta di folder tujuan dengan ukuran >0 KB.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-multimedia-pro',
    name: 'Ahli Multimedia, Video, Audio & Broadcast (Premiere / DaVinci Resolve / OBS / vMix / FFmpeg)',
    category: 'multimedia',
    skillTier: 'expert',
    appPatterns: [
      'premiere', 'adobe premiere', 'resolve', 'davinci', 'afterfx', 'after effects',
      'audition', 'audacity', 'obs', 'obs64', 'vmix', 'vlc', 'blender', 'handbrake', 'ffmpeg',
    ],
    intentKeywords: [
      'premiere', 'davinci', 'resolve', 'after effects', 'obs', 'vmix', 'stream', 'streaming',
      'record', 'rekam layar', 'audio', 'podcast', 'lufs', 'ffmpeg', 'konversi video', 'kompres video',
      'mp4', 'mp3', 'wav', 'mkv', 'color grading', 'lut', 'timeline', 'render', 'multimedia', 'blender', '3d',
    ],
    shortcuts: [
      'J / K / L (Shuttle Mundur / Stop / Maju Cepat — Premiere & DaVinci Resolve)',
      'I / O (Mark In / Mark Out)',
      'Premiere: C (Razor) | V (Selection) | Ctrl+K (Cut at Playhead) | Ctrl+M (Export)',
      'DaVinci Resolve: A (Selection) | B (Blade) | T (Trim) | Ctrl+\\ (Split at Playhead)',
      'Shift+Z (Zoom to Fit Timeline di DaVinci Resolve) | \\ (Zoom to Fit di Premiere)',
      'Space (Play/Pause) | Ctrl+S (Save Project)',
    ],
    procedure: [
      'PILIH JALUR TERCEPAT: Untuk konversi format (MKV->MP4), ekstraksi audio (MP4->MP3/WAV), potong tanpa re-encode (lossless trim), kompres ukuran file, atau resize video batch, gunakan FFmpeg lewat run_command (dengan konfirmasi jika menulis file baru) — 20x lebih cepat daripada membuka NLE!',
      'STANDAR AUDIO PRO: Targetkan loudness -14 LUFS untuk YouTube/Spotify/Web, -16 LUFS untuk mobile/podcast, true peak <= -1.0 dBTP, dan dialog utama di -12 sampai -6 dBFS dengan musik latar di -24 sampai -18 dBFS.',
      'DI PREMIERE / DAVINCI RESOLVE: Gunakan J/K/L untuk scrubbing cepat, I/O untuk range, Ctrl+K (Premiere) atau Ctrl+\\ (Resolve) untuk cut presisi, dan selalu cek Audio Meter agar tidak clipping merah (0 dB).',
      'DI OBS STUDIO / VMIX: Verifikasi Active Scene, Audio Mixer (Mic tidak mute & tidak clipping), serta Output Recording/Streaming path sebelum aksi live. WAJIB ask_user sebelum klik Start Streaming atau Go Live!',
    ],
    pitfalls: [
      'Jangan pernah menekan Start Streaming / Publish / Go Live tanpa konfirmasi eksplisit ask_user.',
      'Saat memotong video dengan FFmpeg -c copy, pastikan posisi keyframe atau gunakan re-encode ringan jika butuh akurasi frame tepat.',
    ],
    qualityChecks: [
      'Periksa hasil media dengan ffprobe (resolusi, fps, codec, durasi, audio stream) atau preview visual untuk memastikan audio sinkron dan tidak bisu.',
    ],
    deterministicCommands: [
      'where.exe ffmpeg ffprobe',
      'ffprobe -v error -show_entries format=duration,size,bit_rate -show_entries stream=codec_type,codec_name,width,height,r_frame_rate -of default=noprint_wrappers=1 "input.mp4"',
    ],
    source: 'builtin',
  },

  // ── 5. BROWSER, RESEARCH, OFFICE & COMMUNICATION ────────────────────────────
  {
    id: 'win-browser',
    name: 'Browser Web & Riset Cepat (Chrome / Edge / Firefox / Brave)',
    category: 'browser',
    skillTier: 'core',
    appPatterns: ['chrome', 'msedge', 'edge', 'firefox', 'brave', 'tab web', 'browser', 'youtube', 'google'],
    intentKeywords: [
      'web', 'browser', 'situs', 'url', 'link', 'cari', 'search', 'riset', 'research',
      'rangkum', 'tab', 'download', 'unduh', 'halaman', 'youtube', 'gmail', 'http',
    ],
    shortcuts: [
      'Ctrl+L (Fokus Address Bar)',
      'Ctrl+T (Tab Baru) | Ctrl+W (Tutup Tab) | Ctrl+Shift+T (Reopen Tab)',
      'Ctrl+Tab / Ctrl+1..8 (Pindah Tab)',
      'Ctrl+F (Cari Teks di Halaman)',
      'F5 / Ctrl+R (Reload) | Alt+Left (Back)',
      'Ctrl+J (Daftar Unduhan)',
    ],
    procedure: [
      'Untuk membuka URL baru, gunakan open_url atau batch_actions: press_key(Ctrl+L) -> type_text(url) -> press_key(Enter).',
      'Untuk mencari di halaman panjang, gunakan Ctrl+F lalu ketik kata kunci daripada scroll berulang.',
      'Jika diminta riset lalu merangkum: kumpulkan poin fakta kunci ke remember_key/remember_value atau clipboard_write, lalu susun ringkasan rapi di target (Notepad/Word/Chat).',
      'Jika muncul CAPTCHA, login 2FA/MFA, atau verifikasi pembayaran, segera panggil ask_user.',
    ],
    pitfalls: [
      'Jangan klik berulang kali pada tab browser kecil jika Ctrl+Tab atau Ctrl+1..8 bisa langsung berpindah.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-excel',
    name: 'Microsoft Excel & Analisis Data Spreadsheet',
    category: 'office',
    skillTier: 'expert',
    appPatterns: ['excel', 'xlsx', 'csv', 'spreadsheet', 'libreoffice calc'],
    intentKeywords: [
      'excel', 'sheet', 'sel', 'cell', 'rumus', 'formula', 'tabel', 'baris', 'kolom',
      'xlsx', 'csv', 'pivot', 'hitung', 'vlookup', 'xlookup', 'sumif', 'laporan keuangan',
    ],
    shortcuts: [
      'Escape (Keluar dari Cell Edit Mode)',
      'Ctrl+G / F5 (Go To Cell, mis. A1 atau D10)',
      'F2 (Edit Sel Aktif)',
      'Ctrl+Home (Ke Sel A1) | Ctrl+Arrow (Lompat ke Ujung Data)',
      'Alt+= (AutoSum Cepat)',
      'Ctrl+Shift+L (Toggle Filter Header)',
      'Ctrl+T (Format as Structured Table)',
      'Ctrl+S (Simpan Workbook) | Ctrl+Z (Undo)',
    ],
    procedure: [
      'Gunakan Ctrl+G lalu ketik alamat sel (mis. "B5") + Enter untuk berpindah sel secara deterministik tanpa menebak koordinat grid.',
      'Jika tombol ribbon/shortcut tidak merespons, tekan Escape dulu karena Excel kemungkinan sedang berada di Cell Edit Mode.',
      'Periksa bar kuning Protected View; klik Enable Editing jika file berasal dari sumber aman.',
      'Gunakan formula dinamis (SUM, XLOOKUP/VLOOKUP, SUMIFS, IFERROR) dan jangan menimpa sel yang sudah berisi formula (=...) kecuali diminta eksplisit.',
    ],
    pitfalls: [
      'Angka berawalan nol (nomor HP/NIK) akan terpotong jika tidak diawali tanda petik tunggal (\') atau format Text.',
      'Perhatikan pemisah argumen formula regional Windows Indonesia (titik koma ";" vs koma ",").',
    ],
    qualityChecks: [
      'Periksa tidak ada sel error (#REF!, #DIV/0!, #VALUE!, #NAME?) sebelum menyimpan (Ctrl+S).',
    ],
    source: 'builtin',
  },
  {
    id: 'win-word',
    name: 'Microsoft Word & Pengolah Dokumen Profesional',
    category: 'office',
    skillTier: 'core',
    appPatterns: ['winword', 'word', 'docx', 'dokumen', 'writer'],
    intentKeywords: ['word', 'dokumen', 'surat', 'laporan', 'paragraf', 'docx', 'ketik', 'pdf', 'export', 'cetak'],
    shortcuts: [
      'Ctrl+N (Dokumen Baru) | Ctrl+S (Simpan) | F12 (Save As)',
      'Ctrl+H (Find & Replace)',
      'Ctrl+B / Ctrl+I / Ctrl+U (Bold/Italic/Underline)',
      'Ctrl+Alt+1 / 2 / 3 (Heading 1 / 2 / 3)',
      'Ctrl+A (Pilih Semua) | Ctrl+P (Print / Save as PDF)',
    ],
    procedure: [
      'Jika Word membuka layar Start/Backstage, klik "Blank document" atau tekan Enter untuk membuat dokumen kosong.',
      'Untuk mengetik teks panjang/multi-paragraf, gunakan clipboard_write + press_key(Ctrl+V) atau type_text (otomatis fast-paste).',
      'Gunakan Heading styles (Ctrl+Alt+1/2) agar struktur laporan rapi dan mudah diekspor ke PDF via F12 -> Save as type PDF.',
    ],
    pitfalls: [
      'Pastikan kursor sudah fokus di kanvas halaman (bukan di Ribbon atau panel Document Recovery) sebelum mengetik.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-powerpoint',
    name: 'Microsoft PowerPoint & Presentasi Eksekutif',
    category: 'office',
    skillTier: 'core',
    appPatterns: ['powerpnt', 'powerpoint', 'ppt', 'pptx', 'slide'],
    intentKeywords: ['powerpoint', 'ppt', 'slide', 'presentasi', 'deck', 'judul slide'],
    shortcuts: [
      'Ctrl+M (Tambah Slide Baru) | Ctrl+D (Duplikasi Slide/Objek)',
      'F5 (Mulai Slideshow) | Shift+F5 (Slideshow dari Slide Aktif)',
      'Escape (Keluar Slideshow / Keluar Edit Kotak Teks)',
      'Ctrl+S (Simpan)',
    ],
    procedure: [
      'Klik placeholder judul/konten berdasarkan UIA element_id atau area kotak teks sebelum mengetik.',
      'Batasi 1 ide utama per slide (maks 3-5 poin ringkas) agar presentasi bersih dan mudah dibaca.',
    ],
    pitfalls: [
      'Periksa screenshot setelah mengetik teks panjang agar teks tidak meluap keluar slide.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-outlook',
    name: 'Microsoft Outlook & Email Desktop',
    category: 'communication',
    skillTier: 'core',
    appPatterns: ['outlook', 'olk', 'mail', 'thunderbird'],
    intentKeywords: ['email', 'outlook', 'kirim email', 'balas', 'reply', 'inbox', 'lampiran', 'draft'],
    shortcuts: [
      'Ctrl+N (Email Baru) | Ctrl+R (Reply) | Ctrl+Shift+R (Reply All)',
      'Ctrl+F (Forward) | Ctrl+E (Cari Email)',
    ],
    procedure: [
      'Verifikasi kolom To, Cc, Subject, dan isi pesan sebelum mengirim.',
      'WAJIB panggil ask_user sebelum menekan Send pada email ke pihak eksternal atau email penting.',
    ],
    pitfalls: [
      'Hindari menekan Ctrl+Enter secara tidak sengaja karena langsung mengirim email.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-chat-collab',
    name: 'Aplikasi Chat & Kolaborasi (WhatsApp / Teams / Slack / Discord / Telegram)',
    category: 'communication',
    skillTier: 'core',
    appPatterns: ['whatsapp', 'teams', 'ms-teams', 'slack', 'discord', 'telegram'],
    intentKeywords: ['chat', 'pesan', 'kirim pesan', 'whatsapp', 'wa', 'teams', 'slack', 'discord', 'telegram', 'balas chat'],
    shortcuts: [
      'Ctrl+F / Ctrl+K (Cari Kontak / Channel)',
      'Shift+Enter (Baris Baru Tanpa Mengirim)',
      'Escape (Tutup Pencarian / Modal)',
    ],
    procedure: [
      'Gunakan Ctrl+F atau Ctrl+K untuk mencari kontak/grup secara deterministik.',
      'Verifikasi nama penerima di header chat sebelum mengetik pesan.',
      'WAJIB panggil ask_user sebelum mengirim pesan ke orang/grup eksternal jika pengguna belum memberi konfirmasi eksplisit.',
    ],
    pitfalls: [
      'Menekan Enter langsung mengirim pesan; gunakan Shift+Enter untuk baris baru.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-notepad-text',
    name: 'Notepad & Editor Teks Ringan',
    category: 'utility',
    skillTier: 'core',
    appPatterns: ['notepad', 'notepad++', 'sublime'],
    intentKeywords: ['notepad', 'catatan', 'teks', 'txt', 'tulis', 'ketik', 'simpan teks'],
    shortcuts: [
      'Ctrl+N (Tab/Dokumen Baru) | Ctrl+S (Simpan) | Ctrl+Shift+S (Save As)',
      'Ctrl+A (Pilih Semua) | Ctrl+H (Replace)',
    ],
    procedure: [
      'Buka dengan launch_app("notepad"), tunggu jendela fokus, lalu langsung ketik teks dengan type_text.',
      'Untuk menyimpan, tekan Ctrl+S lalu ketik nama file + Enter di dialog Save As.',
    ],
    pitfalls: [
      'Notepad Windows 11 mendukung multi-tab dan memulihkan sesi lama; gunakan Ctrl+N jika ingin kanvas benar-benar kosong.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-calculator',
    name: 'Windows Calculator',
    category: 'utility',
    skillTier: 'core',
    appPatterns: ['calc', 'calculator', 'calculatorapp', 'kalkulator'],
    intentKeywords: ['hitung', 'kalkulator', 'calculator', 'kali', 'bagi', 'tambah', 'kurang', 'persen'],
    shortcuts: [
      'Escape (Clear / C) | Enter (Sama Dengan / =)',
      'Ctrl+C (Salin Hasil ke Clipboard)',
      'Alt+1 (Standard) | Alt+2 (Scientific) | Alt+3 (Graphing)',
    ],
    procedure: [
      'Jangan klik tombol angka satu per satu! Gunakan batch_actions: press_key(Escape) -> type_text("125*8") -> press_key(Enter).',
      'Gunakan press_key(Ctrl+C) lalu clipboard_read jika perlu membaca hasil perhitungan secara pasti.',
    ],
    pitfalls: [
      'Pastikan jendela Calculator fokus sebelum mengetik ekspresi matematika.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-shell-automation',
    name: 'Windows PowerShell & Inspeksi Sistem Deterministik',
    category: 'automation',
    skillTier: 'expert',
    appPatterns: ['windows', 'system', 'filesystem', 'powershell', 'cmd', 'layar penuh'],
    intentKeywords: [
      'cek', 'daftar file', 'isi file', 'baca file', 'kapasitas', 'disk', 'proses',
      'cpu', 'ram', 'ip', 'jaringan', 'sistem', 'versi windows', 'clipboard', 'buat folder', 'cari berkas',
    ],
    shortcuts: [],
    procedure: [
      'Untuk membaca informasi file, daftar direktori, proses berjalan, atau info sistem Windows, gunakan aksi run_command (PowerShell aman) agar 10x lebih cepat dan 100% akurat dibanding klik GUI.',
      'Contoh aman: Get-ChildItem "$env:USERPROFILE\\Desktop", Get-Content path, Get-Process | Select -First 15 Name,CPU, Get-Date.',
      'Perintah yang mengubah/menghapus file penting atau sistem akan otomatis meminta persetujuan pengguna.',
    ],
    pitfalls: [
      'Jangan gunakan run_command untuk tugas yang memang meminta interaksi visual di aplikasi tertentu (mis. menggambar di Paint/Photoshop atau klik tombol di website).',
    ],
    source: 'builtin',
  },
  {
    id: 'win-dialog-recovery',
    name: 'Pemulihan Dialog Windows (Save As / Open / Popup / Hang)',
    category: 'recovery',
    skillTier: 'core',
    appPatterns: ['dialog', 'save as', 'open', 'error', 'warning', 'not responding', 'popup'],
    intentKeywords: ['simpan', 'save', 'open', 'buka file', 'dialog', 'popup', 'error', 'macet', 'hang', 'stuck', 'tidak merespons'],
    shortcuts: [
      'Alt+N (Fokus File Name di Dialog Save/Open Windows)',
      'Alt+D / Ctrl+L (Fokus Folder Path di Dialog Save/Open)',
      'Alt+S (Tombol Save) | Alt+O (Tombol Open)',
      'Escape (Tutup Dialog / Batal) | Enter (Konfirmasi Tombol Default)',
    ],
    procedure: [
      'Di dialog Save As / Open Windows, tekan Alt+N untuk langsung fokus ke kolom File name, ketik path lengkap (mis. C:\\Users\\...\\file.txt), lalu tekan Enter.',
      'Jika klik di jendela utama tidak mengubah layar, periksa apakah ada dialog modal tersembunyi atau tekan Escape.',
    ],
    pitfalls: [
      'Jangan mengklik tombol Save berulang kali jika muncul dialog konfirmasi "Confirm Save As / Replace file" — baca teks dialog dulu.',
    ],
    source: 'builtin',
  },
];

/**
 * Zero-Trust PowerShell command safety classifier.
 * - `safe`: read-only / inspection / developer-read / media-probe queries executed deterministically.
 * - `needs_approval`: write/modify/process/network/build operations that require HITL confirmation.
 * - `blocked`: dangerous destructive/system/security commands strictly forbidden.
 */
export function classifyPowerShellSafety(command: string): {
  level: 'safe' | 'needs_approval' | 'blocked';
  reason: string;
} {
  const cmd = command.trim();
  if (!cmd) {
    return { level: 'blocked', reason: 'Perintah kosong.' };
  }

  // Hard blocklist: catastrophic system, disk, credential, or remote-code-execution vectors
  const blockedPatterns: Array<[RegExp, string]> = [
    [/\b(format-volume|clear-disk|diskpart|bcdedit|cipher\s+\/w|sdelete)\b/i, 'Operasi disk/partisi destruktif dilarang.'],
    [/\b(shutdown|restart-computer|stop-computer|logoff)\b/i, 'Mematikan/restart komputer secara otonom dilarang.'],
    [/\b(remove-item|rm|del|erase|rd|rmdir)\b[^\n]*(-recurse|-force|\/s|\/q|\*)/i, 'Penghapusan rekursif/paksa dilarang demi keamanan.'],
    [/\b(invoke-expression|iex\b|downloadstring|encodedcommand|-enc\b)/i, 'Eksekusi skrip dinamis/terenkode dilarang.'],
    [/\b(net\s+user|net\s+localgroup|add-localgroupmember|set-executionpolicy|reg\s+delete)\b/i, 'Perubahan akun/keamanan/registry sistem dilarang.'],
    [/\b(mimikatz|lsass|sam\b|credential|get-credential|convertfrom-securestring)\b/i, 'Akses kredensial sistem dilarang.'],
    [/\bgit\s+(?:push\s+.*--force|reset\s+--hard|clean\s+-[a-z]*f)/i, 'Perintah Git destruktif (force push / hard reset) dilarang secara otonom.'],
  ];
  for (const [re, reason] of blockedPatterns) {
    if (re.test(cmd)) {
      return { level: 'blocked', reason };
    }
  }

  // Mutation / side-effect signals always require user confirmation
  const mutationSignals =
    /\b(remove-item|rm\b|del\b|erase|rmdir|set-content|add-content|out-file|new-item|copy-item|move-item|rename-item|stop-process|kill\b|taskkill|start-process|invoke-webrequest|invoke-restmethod|curl\b|wget\b|set-itemproperty|new-itemproperty|clear-content|compress-archive|expand-archive|reg\s+add|mkdir|md\b|ni\b|sc\b)\b|[>]{1,2}\s*[^\s]/i;

  if (mutationSignals.test(cmd)) {
    return {
      level: 'needs_approval',
      reason: 'Perintah mengubah file, proses, atau jaringan sehingga memerlukan konfirmasi pengguna.',
    };
  }

  const safeReadStarters =
    /^(?:Get-ChildItem|dir|ls|Get-Content|cat|type|Get-Item|Get-ItemProperty|Test-Path|Resolve-Path|Get-Location|pwd|Get-Process|Get-Service|Get-Date|Get-Clipboard|Get-ComputerInfo|Get-Volume|Get-PSDrive|Get-NetIPAddress|Select-String|Measure-Object|hostname|whoami|where\.exe|systeminfo|\[Environment\]::GetFolderPath|\$env:|git\s+(?:status|diff|log|branch|rev-parse)\b|ffprobe\b|ffmpeg\s+-version\b|node\s+(?:-v|--version)\b|npm\s+(?:-v|--version)\b|python(?:3)?\s+--version\b)/i;

  if (safeReadStarters.test(cmd) && !/[;&`]\s*(?:rm|del|remove-item|stop-process|start-process|iex|move-item|copy-item)/i.test(cmd)) {
    return {
      level: 'safe',
      reason: 'Perintah inspeksi read-only Windows/Dev/Media yang aman.',
    };
  }

  return {
    level: 'needs_approval',
    reason: 'Perintah umum memerlukan persetujuan pengguna sebelum dijalankan.',
  };
}

/**
 * Detects if a user prompt is directly teaching the agent a new skill
 * (e.g. "Pelajari skill: cara export PDF di Word adalah tekan Ctrl+P lalu pilih Print to PDF").
 */
export function parseTeachSkillMessage(message: string): {
  isTeach: boolean;
  appContext?: string;
  skillName?: string;
  procedure?: string;
} {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 1200) {
    return { isTeach: false };
  }

  const teachRe =
    /^(?:(?:muse|agen|tolong|please)[, ]+)*(?:pelajari\s+skill|ajari\s+skill|simpan\s+skill|tambah\s+skill|learn\s+skill|teach\s+skill|ingat\s+cara|pelajari\s+cara)\s*[:\-]?\s*(.+)$/is;
  const match = teachRe.exec(trimmed);
  if (!match?.[1]) {
    return { isTeach: false };
  }

  const body = match[1].trim();
  if (body.length < 8) {
    return { isTeach: false };
  }

  let appContext = 'Windows';
  let skillName = body.slice(0, 90);
  let procedure = body;

  const arrowParts = body.split(/\s*(?:=>|->|adalah|:)\s*/i);
  if (arrowParts.length >= 2 && arrowParts[0].length >= 3 && arrowParts[0].length <= 100) {
    skillName = arrowParts[0].trim();
    procedure = arrowParts.slice(1).join(' -> ').trim();
  }

  const appMatch =
    /\b(?:di|pada|untuk|in|on|for)\s+(excel|word|powerpoint|outlook|chrome|edge|firefox|notepad|explorer|file explorer|vscode|vs code|cursor|calculator|kalkulator|capcut|obs|vmix|whatsapp|teams|slack|discord|powershell|terminal|paint|photoshop|canva|figma|illustrator|premiere|davinci|resolve|blender|ffmpeg|git|windows)\b/i.exec(
      body
    );
  if (appMatch?.[1]) {
    appContext = appMatch[1].trim();
  }

  return {
    isTeach: true,
    appContext,
    skillName,
    procedure,
  };
}

/**
 * Detects if a user prompt is explicitly asking the agent to remember a fact/path/rule
 * (e.g. "Ingat bahwa folder laporan ada di D:\Laporan").
 */
export function parseRememberFactMessage(message: string): {
  isRemember: boolean;
  topic?: string;
  fact?: string;
} {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 800) {
    return { isRemember: false };
  }
  const remRe =
    /^(?:(?:muse|agen|tolong|please)[, ]+)*(?:ingat\s+bahwa|ingat\s+ya|simpan\s+ke\s+memori|catat\s+ke\s+memori|remember\s+that|save\s+to\s+memory)\s*[:\-]?\s*(.+)$/is;
  const match = remRe.exec(trimmed);
  if (!match?.[1]) {
    return { isRemember: false };
  }
  const fact = match[1].trim();
  if (fact.length < 5) {
    return { isRemember: false };
  }
  const topicWords = fact
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  return {
    isRemember: true,
    topic: topicWords || 'Fakta Pengguna',
    fact,
  };
}

/**
 * Selects the most relevant built-in Windows & Expert Domain skills for the active app + user intent
 * so the agent always has deep, actionable expertise (shortcuts, procedures, pitfalls, quality gates)
 * in context without token bloat.
 */
export function selectRelevantWindowsSkills(
  activeAppContext: string,
  intent: string,
  extraSkills: AgentMemorySkill[] = [],
  maxBuiltin = 3
): {
  selected: WindowsSkillDefinition[];
  promptBlock: string;
} {
  const appLower = activeAppContext.toLowerCase();
  const intentLower = intent.toLowerCase();
  const combined = `${appLower} ${intentLower}`;

  const scored = BUILTIN_WINDOWS_SKILLS.map((skill) => {
    let score = 0;
    for (const pat of skill.appPatterns) {
      if (appLower.includes(pat)) score += 6;
      else if (intentLower.includes(pat)) score += 4.5;
    }
    for (const kw of skill.intentKeywords) {
      if (combined.includes(kw)) score += 1.6;
    }
    // Slight preference for expert-tier domain modules once matched
    if (score >= 3 && skill.skillTier === 'expert') {
      score += 1.2;
    }
    if (skill.id === 'win-os-core') score += 0.6;
    return { skill, score };
  })
    .filter((entry) => entry.score >= 1.5)
    .sort((a, b) => b.score - a.score);

  const selected = scored.slice(0, maxBuiltin).map((s) => s.skill);
  if (selected.length === 0) {
    selected.push(BUILTIN_WINDOWS_SKILLS[0]);
  }

  const lines: string[] = ['PENGETAHUAN SKILL WINDOWS & KEAHLIAN DOMAIN AKTIF:'];
  for (const sk of selected) {
    const tierTag = sk.skillTier === 'expert' ? ' [EXPERT]' : '';
    lines.push(`• [${sk.name}]${tierTag}`);
    if (sk.shortcuts.length > 0) {
      lines.push(`  Shortcut: ${sk.shortcuts.slice(0, 7).join(' | ')}`);
    }
    lines.push(`  Prosedur Ahli: ${sk.procedure.join(' ')}`);
    if (sk.pitfalls.length > 0) {
      lines.push(`  Waspada/Jebakan: ${sk.pitfalls.join(' ')}`);
    }
    if (sk.qualityChecks && sk.qualityChecks.length > 0) {
      lines.push(`  Standar Kualitas (Verifikasi sebelum done): ${sk.qualityChecks.join(' ')}`);
    }
    if (sk.deterministicCommands && sk.deterministicCommands.length > 0) {
      lines.push(`  Perintah CLI Deterministik: ${sk.deterministicCommands.slice(0, 2).join(' ; ')}`);
    }
  }

  const verifiedCustom = extraSkills
    .filter((s) => s.status === 'verified' && s.procedureSummary)
    .slice(0, 2);
  if (verifiedCustom.length > 0) {
    lines.push('SKILL WINDOWS HASIL BELAJAR MANDIRI (TERVERIFIKASI):');
    for (const sk of verifiedCustom) {
      lines.push(`• (${sk.appContext}) ${sk.intent}: ${sk.procedureSummary}`);
    }
  }

  return {
    selected,
    promptBlock: lines.join('\n'),
  };
}
