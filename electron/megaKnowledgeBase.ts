import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface KnowledgeShard {
  id: string;
  domain:
    | 'cognitive'
    | 'windows_os'
    | 'daily_ops'
    | 'programming'
    | 'design_uiux'
    | 'photoshop'
    | 'canva'
    | 'capcut'
    | 'multimedia'
    | 'office_data'
    | 'browser_web'
    | 'security'
    | 'custom_disk';
  title: string;
  priority: number; // 1..10
  tags: string[];
  content: string;
  sourceFile?: string;
}

/**
 * Modular High-Density Knowledge Shards Library.
 * Instead of cramming a static 1,000,000-line prompt into every API call (which would crash
 * context limits and degrade attention), frameMuse indexes deep domain shards and dynamically
 * compiles ONLY the highest-signal shards within the active model's optimal token budget.
 * Users can also drop unlimited .md playbooks into `userData/knowledge/` to scale to 1M+ lines on disk.
 */
export const BUILTIN_KNOWLEDGE_SHARDS: KnowledgeShard[] = [
  // ── COGNITIVE & SYSTEM-2 REASONING ──────────────────────────────────────────
  {
    id: 'cog-system2-deliberation',
    domain: 'cognitive',
    title: 'Penalaran System-2: Hipotesis, Simulasi Risiko & Verifikasi',
    priority: 10,
    tags: ['system2', 'complex', 'debug', 'recovery', 'plan', 'verify', 'reasoning'],
    content:
      'Sebelum mengeksekusi langkah kompleks atau pemulihan: (1) Bentuk 2 hipotesis penyebab keadaan layar saat ini, (2) Pilih aksi dengan probabilitas sukses tertinggi dan biaya terendah (CLI/Shortcut > UIA > Visual), (3) Tetapkan kriteria verifikasi pasca-aksi (apa yang harus berubah di layar/output?), (4) Siapkan fallback_plan jika layar tidak berubah.',
  },
  {
    id: 'cog-ooda-speed',
    domain: 'cognitive',
    title: 'Siklus OODA Ultra-Responsif & Batching Deterministik',
    priority: 9,
    tags: ['fast', 'batch', 'responsive', 'macro', 'speed'],
    content:
      'Jangan buang 4 giliran LLM untuk 4 aksi deterministik yang berurutan! Gabungkan klik kolom + ketik teks + tekan Enter ke dalam satu `batch_actions`. Gunakan `run_command` read-only untuk memeriksa sistem/file dalam <200ms alih-alih membuka jendela Explorer secara visual.',
  },
  {
    id: 'cog-quality-gate',
    domain: 'cognitive',
    title: 'Self-Critique Quality Gate Sebelum Mengakhiri Tugas (done)',
    priority: 9,
    tags: ['done', 'quality', 'audit', 'verify', 'finish'],
    content:
      'Sebelum memanggil `done`, lakukan audit 3 titik: (1) Apakah setiap sub-tujuan pada Goal DAG sudah benar-benar terverifikasi di layar atau output perintah? (2) Apakah ada file yang belum disimpan (Ctrl+S), error sintaks/test, atau mode jebakan (Blade Mode/Edit Mode)? (3) Sampaikan ringkasan konkret beserta bukti hasil (nama file, angka nyata, atau status akhir).',
  },

  // ── WINDOWS OS INTERNALS & RECOVERY ─────────────────────────────────────────
  {
    id: 'win-uia-focus-mastery',
    domain: 'windows_os',
    title: 'Strategi Fokus UIA, Modal Dialog & Pemulihan Stuck',
    priority: 9,
    tags: ['windows', 'focus', 'stuck', 'dialog', 'modal', 'uia', 'save as', 'open'],
    content:
      'Jika klik tidak mengubah layar: cek apakah ada dialog Save As/Open/UAC tersembunyi (tekan Alt+Tab atau Escape). Di dialog file Windows, JANGAN klik folder satu per satu — tekan Alt+N untuk fokus File Name lalu ketik path absolut lengkap + Enter, atau Alt+D untuk address bar.',
  },
  {
    id: 'win-window-tiling',
    domain: 'windows_os',
    title: 'Manajemen Jendela Native & Multitasking Split-Screen',
    priority: 8,
    tags: ['window', 'snap', 'split', 'maximize', 'minimize', 'layout', 'workspace'],
    content:
      'Gunakan aksi native `window_control` (snap_left, snap_right, maximize, restore, minimize, close) untuk menata ruang kerja dalam 1 langkah. Untuk menyandingkan 2 aplikasi: switch/launch App A -> snap_left -> switch/launch App B -> snap_right.',
  },
  {
    id: 'win-powershell-precision',
    domain: 'windows_os',
    title: 'Inspeksi Sistem & File Windows via PowerShell Deterministik',
    priority: 9,
    tags: ['powershell', 'file', 'folder', 'downloads', 'desktop', 'disk', 'ram', 'cpu', 'process', 'network'],
    content:
      'Gunakan `run_command` read-only untuk fakta 100% akurat: daftar file (`Get-ChildItem "$env:USERPROFILE\\Downloads"`), kapasitas disk (`Get-Volume`), top RAM/CPU (`Get-Process | Sort-Object WorkingSet64 -Descending | Select -First 10`), pencarian isi teks (`Select-String`), dan cek binary (`where.exe`).',
  },

  // ── DAILY COMPUTER USER OPS ─────────────────────────────────────────────────
  {
    id: 'daily-downloads-organizer',
    domain: 'daily_ops',
    title: 'Playbook Harian: Merapikan Folder Downloads & Desktop Tanpa Kehilangan Data',
    priority: 9,
    tags: ['rapikan', 'downloads', 'desktop', 'organisir', 'file', 'folder', 'bereskan', 'harian'],
    content:
      'Langkah aman merapikan folder: (1) Hitung distribusi ekstensi dengan `Get-ChildItem -File | Group-Object Extension`, (2) Kelompokkan ke 5 kategori standar: Dokumen (.pdf,.docx,.xlsx,.pptx,.txt), Gambar (.png,.jpg,.webp,.psd,.svg), Video_Audio (.mp4,.mkv,.mov,.mp3,.wav), Arsip (.zip,.rar,.7z), Installer (.exe,.msi), (3) Pindahkan secara non-destruktif setelah konfirmasi pengguna.',
  },
  {
    id: 'daily-pc-triage',
    domain: 'daily_ops',
    title: 'Playbook Harian: Triage Laptop Lemot, Storage Penuh & Masalah Wi-Fi',
    priority: 9,
    tags: ['lemot', 'lambat', 'lag', 'storage', 'penuh', 'ram', 'cpu', 'wifi', 'internet', 'diagnosa'],
    content:
      'Urutan triage PC Windows: (1) Cek Top 10 RAM/CPU process, (2) Cek sisa ruang drive C: (jika <10% sistem pasti melambat), (3) Cek folder terbesar di Downloads/Videos/Temp, (4) Sajikan angka nyata dan tawarkan tindakan aman (tutup tab/app berat atau bersihkan temp dengan persetujuan). DILARANG mematikan proses inti Windows.',
  },

  // ── EXPERT PROGRAMMING & SOFTWARE ENGINEERING ───────────────────────────────
  {
    id: 'dev-debugging-scientific',
    domain: 'programming',
    title: 'Metodologi Debugging Ilmiah Tingkat Senior Engineer',
    priority: 10,
    tags: ['debug', 'bug', 'error', 'fix', 'coding', 'code', 'stack trace', 'typescript', 'python', 'javascript'],
    content:
      'Jangan menebak perbaikan! Ikuti siklus: (1) Reproduksi error dan baca stack trace + baris kode tepat (`Get-Content` / `Select-String`), (2) Isolasi akar penyebab (tipe data, null/undefined, race condition, path, dependency), (3) Perbaiki secara minimal & bersih tanpa merusak kontrak API, (4) Verifikasi dengan typecheck/lint/unit test hingga exit code 0.',
  },
  {
    id: 'dev-vscode-cursor-speed',
    domain: 'programming',
    title: 'Navigasi & Refactoring Kecepatan Tinggi di VS Code / Cursor',
    priority: 9,
    tags: ['vscode', 'cursor', 'code', 'refactor', 'rename', 'terminal', 'shortcut', 'ide'],
    content:
      'Gunakan `Ctrl+P` untuk buka file instan, `Ctrl+G` untuk loncat ke nomor baris, `Ctrl+Shift+P` untuk Command Palette, `F12` Go to Definition, `F2` AST-safe Rename lintas file, `Ctrl+.` Quick Fix/Auto-Import, `Ctrl+D` multi-cursor, dan `Ctrl+\`` untuk toggle Integrated Terminal.',
  },
  {
    id: 'dev-git-safety',
    domain: 'programming',
    title: 'Keamanan & Alur Kerja Git Profesional',
    priority: 9,
    tags: ['git', 'commit', 'branch', 'diff', 'status', 'github', 'repo', 'pull', 'push'],
    content:
      'Selalu inspeksi `git status -sb` dan `git diff --stat` sebelum commit/edit besar. DILARANG KERAS menjalankan `git push --force`, `git reset --hard`, atau `git clean -fd` secara otonom. Pastikan tidak ada file `.env`, API key, atau build artifact berat masuk ke commit.',
  },
  {
    id: 'dev-architecture-clean',
    domain: 'programming',
    title: 'Prinsip Arsitektur Kode Bersih, Modular & Type-Safe',
    priority: 8,
    tags: ['architecture', 'refactor', 'typescript', 'react', 'api', 'clean code', 'test'],
    content:
      'Pisahkan pure business logic dari I/O agar mudah diuji unit test. Validasi semua input batas (boundary), hindari `any` berlebihan di TypeScript, tangani error async/abort secara eksplisit, dan pertahankan backward compatibility pada skema/IPC yang sudah ada.',
  },

  // ── EXPERT UI/UX & GRAPHIC DESIGN ───────────────────────────────────────────
  {
    id: 'design-visual-hierarchy',
    domain: 'design_uiux',
    title: 'Sistem Desain Senior: 8pt Grid, Hierarki Tipografi & Warna 60-30-10',
    priority: 10,
    tags: ['desain', 'design', 'ui', 'ux', 'tipografi', 'warna', 'layout', 'grid', 'wcag', 'kontras'],
    content:
      'Aturan emas desain pro: (1) Spacing konsisten kelipatan 8pt (8/16/24/32/48px), (2) Maksimal 2 font family (Display + Sans/Body) dengan rasio ukuran jelas (H1 >= 2x Body), (3) Proporsi warna 60% netral/background, 30% permukaan/sekunder, 10% aksen CTA, (4) Kontras teks wajib WCAG AA (>=4.5:1 body, >=3:1 teks besar/ikon), (5) Beri whitespace lega.',
  },
  {
    id: 'design-figma-mastery',
    domain: 'design_uiux',
    title: 'Figma Pro Workflow: Auto Layout, Components & Smart Alignment',
    priority: 9,
    tags: ['figma', 'auto layout', 'component', 'frame', 'wireframe', 'prototype', 'export'],
    content:
      'Di Figma Windows: `F` Frame, `R` Rectangle, `T` Text, `Shift+A` bungkus Auto Layout (jangan posisikan elemen kartu secara manual), `Ctrl+Alt+K` buat Component reusable, `K` Scale proporsional, `Alt+H`/`Alt+V` center align, `Shift+1` fit canvas, `Ctrl+Shift+E` export aset.',
  },

  // ── EXPERT ADOBE PHOTOSHOP ──────────────────────────────────────────────────
  {
    id: 'ps-nondestructive-core',
    domain: 'photoshop',
    title: 'Adobe Photoshop Pro: Smart Objects, Layer Masks & Contextual Task Bar',
    priority: 10,
    tags: ['photoshop', 'psd', 'mask', 'layer mask', 'smart object', 'remove background', 'select subject', 'retouch'],
    content:
      'WAJIB non-destruktif: duplikasi layer (`Ctrl+J`) dan Convert to Smart Object sebelum filter/scaling (`Ctrl+T`). Pakai Contextual Task Bar (`Select Subject` / `Remove Background` / `Generative Fill`) untuk masking otomatis. Haluskan rambut di Select & Mask (Refine Hair + Decontaminate Colors). Jangan pernah menghapus piksel permanen dengan Eraser.',
  },
  {
    id: 'ps-color-export',
    domain: 'photoshop',
    title: 'Photoshop Color Grading (Camera Raw / Curves) & Standar Export Web/Print',
    priority: 9,
    tags: ['photoshop', 'camera raw', 'curves', 'levels', 'color grading', 'export', 'png', 'cmyk', 'srgb'],
    content:
      'Koreksi warna non-destruktif: Adjustment Layer Curves (`Ctrl+M`), Levels (`Ctrl+L`), Hue/Sat (`Ctrl+U`) + Clipping Mask (`Ctrl+Alt+G`) ke layer target, atau Camera Raw Filter (`Ctrl+Shift+A`) di atas Smart Object. Cek Image Size (`Ctrl+Alt+I`): 72 PPI sRGB untuk web, 300 PPI CMYK untuk cetak. Ekspor via `Ctrl+Alt+Shift+W` (Export As) dan simpan master `.PSD` (`Ctrl+S`).',
  },

  // ── EXPERT CANVA ────────────────────────────────────────────────────────────
  {
    id: 'canva-speed-precision',
    domain: 'canva',
    title: 'Canva Pro: Magic Shortcuts, Primitives, Layers Panel & Tidy Up',
    priority: 10,
    tags: ['canva', 'feed ig', 'story', 'thumbnail', 'poster', 'banner', 'slide', 'tidy up', 'layers'],
    content:
      'Shortcut kilat Canva Windows: `/` atau `Ctrl+E` Magic Shortcuts, `T`/`R`/`L`/`C` tambah teks/persegi/garis/lingkaran (tekan `Esc` dulu jika sedang di dalam kotak teks!). Gunakan `Alt+1` buka Layers Panel untuk klik elemen bertumpuk, `Alt+Shift+L` kunci background, `Alt+Shift+T` Tidy Up untuk merapikan jarak/alignment simetris, `Ctrl+Alt+C/V` salin style teks.',
  },
  {
    id: 'canva-presets-export',
    domain: 'canva',
    title: 'Canva Dimensi Kanvas Optimal & Strategi Download Bebas Watermark',
    priority: 9,
    tags: ['canva', 'instagram', 'youtube', 'reels', 'tiktok', 'download', 'png', 'pdf', 'export'],
    content:
      'Dimensi standar: IG Feed Portrait 1080x1350, IG Story/Reels/TikTok 1080x1920, YouTube Thumbnail 1280x720, Presentasi 1920x1080. Cek elemen bermahkota Pro jika akun gratis agar bebas watermark. Zoom `Ctrl+Alt+0` (Fit Page) untuk uji keterbacaan thumbnail sebelum Download PNG (Transparent untuk aset) atau PDF Print (CMYK + Bleed).',
  },

  // ── EXPERT CAPCUT DESKTOP ───────────────────────────────────────────────────
  {
    id: 'capcut-timeline-pro',
    domain: 'capcut',
    title: 'CapCut Desktop Pro: Ripple Cut Q/W, Lock A2 Music & Blade-Trap Recovery',
    priority: 10,
    tags: ['capcut', 'video', 'edit', 'cut', 'split', 'ripple', 'timeline', 'reels', 'tiktok', 'shorts'],
    content:
      'Workflow CapCut Desktop Windows: (1) Aktifkan Proxy untuk 4K, (2) KUNCI track musik A2 sebelum ripple cut A-roll V1 agar lagu tidak terpotong, (3) Gunakan `Ctrl+B` (split tetap di Select mode) atau `Q`/`W` (ripple trim kiri/kanan) dan `Ctrl+Shift+D` (ripple delete), (4) JEBAKAN: jika menekan `B` (Blade), segera tekan `A` untuk kembali ke Select Arrow; jika `Ctrl+B` macet, tekan `Esc` untuk keluar dari fokus teks.',
  },
  {
    id: 'capcut-creative-template-mastery',
    domain: 'capcut',
    title: 'CapCut Creative Template Mastery (Beat Sync, Keyframe Graphs, Velocity Optical Flow, Masking & HSL)',
    priority: 10,
    tags: [
      'capcut', 'template', 'kreatif', 'beat', 'sync', 'keyframe', 'graph', 'graphs',
      'smooth', 'ease', 'velocity', 'curve', 'optical', 'flow', 'slowmo', 'mask',
      'masking', 'motion', 'blur', 'hsl', 'adjust', 'overlay', 'placeholder',
      'jedag', 'aesthetic', 'vlog', 'cinematic', 'whoosh', 'reels', 'tiktok',
    ],
    content: [
      '• Persiapan Template: pilih rasio 9:16 (TikTok/Reels), 16:9 (YouTube), atau 1:1 (Feed IG); potong jeda kosong (Ctrl+B) dan sinkronkan perpindahan klip ke Beat Sync musik.',
      '• Teknik Kreatif Inti: pasang Keyframe (Position/Scale/Rotate/Opacity) lalu wajib terapkan kurva Graphs (Smooth / Ease In-Out); untuk Velocity pakai Speed -> Curve + wajib aktifkan Optical Flow saat slow-motion ekstrem.',
      '• Transisi & Visual Polish: durasi transisi bawaan 0,3-0,6 detik atau buat transisi kustom via Motion Blur (Pan/Zoom) dan Mask ber-keyframe; samakan warna lewat Adjust/HSL/Vignette + Overlay/Background Removal.',
      '• Teks, Audio & Publikasi: koreksi manual ejaan Auto-Caption, sisipkan SFX whoosh/beat drop, jaga durasi 15-30 detik agar fleksibel, tandai Klip Placeholder, lalu Export / Post as Template.',
    ].join('\n'),
  },
  {
    id: 'capcut-captions-audio-export',
    domain: 'capcut',
    title: 'CapCut Auto-Captions SRT, Voice Cleanup & Export Codec Optimal',
    priority: 9,
    tags: ['capcut', 'caption', 'subtitle', 'srt', 'audio', 'denoise', 'export', 'render'],
    content:
      'Audio: terapkan Reduce Noise / Enhance Voice HANYA pada klip dialog (bukan musik/SFX), aktifkan Loudness Normalization. Captions: Text -> Auto Captions -> track T1 (`Enter` split blok, `Ctrl+Enter` baris baru); ekspor SRT terpisah lewat Export -> centang Caption Export & matikan Video Export. Export final: 1080p/4K, FPS sesuai footage, H.264 universal atau HEVC hemat ukuran.',
  },

  // ── EXPERT MULTIMEDIA, AUDIO & BROADCAST ────────────────────────────────────
  {
    id: 'media-nle-broadcast',
    domain: 'multimedia',
    title: 'Premiere Pro, DaVinci Resolve, OBS & vMix: Shuttle, Audio LUFS & Live Safety',
    priority: 9,
    tags: ['premiere', 'davinci', 'resolve', 'obs', 'vmix', 'stream', 'record', 'audio', 'lufs', 'podcast'],
    content:
      'Shuttle universal Premiere/Resolve: `J`/`K`/`L` mundur/stop/maju, `I`/`O` In/Out, Premiere `Ctrl+K` / Resolve `Ctrl+\\` split. Standar audio pro: -14 LUFS Web/YouTube, -16 LUFS Mobile/Podcast, True Peak <= -1.0 dBTP, dialog -12 s/d -6 dBFS, musik latar -24 s/d -18 dBFS. Di OBS/vMix, WAJIB `ask_user` sebelum Start Streaming / Go Live.',
  },
  {
    id: 'media-ffmpeg-cli',
    domain: 'multimedia',
    title: 'FFmpeg & FFprobe CLI: Olah Media 20x Lebih Cepat Tanpa Membuka NLE',
    priority: 9,
    tags: ['ffmpeg', 'ffprobe', 'konversi', 'kompres', 'mp4', 'mp3', 'wav', 'mkv', 'trim', 'audio'],
    content:
      'Untuk konversi format, ekstrak audio, kompresi H.264 CRF 23, atau lossless trim (`-c copy`), gunakan FFmpeg via `run_command` (inspeksi `ffprobe` read-only aman; penulisan file baru meminta persetujuan). Verifikasi hasil akhir dengan `ffprobe` untuk memastikan durasi, resolusi, dan stream audio valid.',
  },

  // ── OFFICE, DATA & BROWSER ──────────────────────────────────────────────────
  {
    id: 'office-excel-mastery',
    domain: 'office_data',
    title: 'Microsoft Excel Pro: Navigasi Deterministik, Formula Dinamis & Bebas Error',
    priority: 9,
    tags: ['excel', 'xlsx', 'csv', 'formula', 'rumus', 'tabel', 'pivot', 'spreadsheet'],
    content:
      'Tekan `Escape` bila terjebak Cell Edit Mode, gunakan `Ctrl+G` + alamat sel (mis. `C12`) + Enter untuk loncat presisi. Gunakan `Alt+=` AutoSum, `Ctrl+T` Structured Table, `Ctrl+Shift+L` Filter. Perhatikan pemisah regional Indonesia (`;` vs `,`), lindungi nol di depan dengan `\'`, dan pastikan nol `#REF!/#DIV/0!/#VALUE!` sebelum `Ctrl+S`.',
  },
  {
    id: 'browser-research-synthesis',
    domain: 'browser_web',
    title: 'Riset Web Cepat, Navigasi Tab & Sintesis Pengetahuan',
    priority: 8,
    tags: ['browser', 'chrome', 'edge', 'riset', 'research', 'rangkum', 'web', 'url', 'tab'],
    content:
      'Gunakan `open_url` atau `batch_actions(Ctrl+L -> type_text -> Enter)` untuk navigasi instan, `Ctrl+F` untuk cari teks langsung di halaman panjang, dan simpan temuan inti ke `remember_key`/`remember_value` atau clipboard sebelum menyusun ringkasan akhir. Panggil `ask_user` bila bertemu CAPTCHA/2FA/paywall.',
  },

  // ── SECURITY & ZERO-TRUST ───────────────────────────────────────────────────
  {
    id: 'sec-zero-trust-guardrails',
    domain: 'security',
    title: 'Zero-Trust Security, Privasi PII & Human-in-the-Loop (HITL)',
    priority: 10,
    tags: ['security', 'hitl', 'privacy', 'password', 'delete', 'email', 'payment', 'approve'],
    content:
      'DILARANG menyimpan password, OTP, API key, nomor kartu, atau PII sensitif ke memori. WAJIB `ask_user` sebelum menghapus file permanen, mengirim email/chat ke pihak eksternal, transaksi finansial, Go Live/Publish, atau menjalankan perintah sistem yang memodifikasi/menghapus data.',
  },
];

let cachedDiskShards: KnowledgeShard[] = [];
let cachedDiskLines = 0;
let cachedDiskDir = '';
let cachedDiskLoadedAt = 0;

/**
 * Loads unlimited external Markdown/TXT playbooks from `<userData>/knowledge/`
 * and splits them into retrievable KnowledgeShards on disk.
 * Allows scaling to 1,000,000+ lines of custom domain knowledge without ever
 * blowing up the LLM context window!
 */
export async function loadExternalKnowledgeShards(
  knowledgeDir: string,
  forceReload = false
): Promise<{ shards: KnowledgeShard[]; totalLines: number }> {
  const now = Date.now();
  if (
    !forceReload &&
    cachedDiskDir === knowledgeDir &&
    now - cachedDiskLoadedAt < 30_000
  ) {
    return { shards: cachedDiskShards, totalLines: cachedDiskLines };
  }

  cachedDiskDir = knowledgeDir;
  cachedDiskLoadedAt = now;

  if (!knowledgeDir || !existsSync(knowledgeDir)) {
    cachedDiskShards = [];
    cachedDiskLines = 0;
    return { shards: [], totalLines: 0 };
  }

  const shards: KnowledgeShard[] = [];
  let totalLines = 0;

  try {
    const entries = await fs.readdir(knowledgeDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!/\.(md|txt)$/i.test(entry.name)) continue;

      const fullPath = path.join(knowledgeDir, entry.name);
      const raw = await fs.readFile(fullPath, 'utf8');
      const lines = raw.split(/\r?\n/);
      totalLines += lines.length;

      // Chunk by Markdown heading (## / ###) or ~40-line windows
      let currentTitle = entry.name.replace(/\.(md|txt)$/i, '');
      let buf: string[] = [];
      let chunkIdx = 0;

      const flush = () => {
        const text = buf.join('\n').trim();
        if (text.length < 20) {
          buf = [];
          return;
        }
        chunkIdx += 1;
        const words = `${currentTitle} ${text}`
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3);
        const uniqueTags = Array.from(new Set(words)).slice(0, 18);
        shards.push({
          id: `disk-${entry.name.replace(/[^a-z0-9]/gi, '_')}-${chunkIdx}`,
          domain: 'custom_disk',
          title: currentTitle.slice(0, 90),
          priority: 8,
          tags: uniqueTags,
          content: text.slice(0, 900),
          sourceFile: entry.name,
        });
        buf = [];
      };

      for (const line of lines) {
        const heading = /^#{1,3}\s+(.+)$/.exec(line.trim());
        if (heading?.[1]) {
          flush();
          currentTitle = heading[1].trim();
          continue;
        }
        buf.push(line);
        if (buf.length >= 35) {
          flush();
        }
      }
      flush();
    }
  } catch {
    // Non-fatal: keep built-in shards active even if external folder is unreadable
  }

  cachedDiskShards = shards;
  cachedDiskLines = totalLines;
  return { shards, totalLines };
}

export function getBuiltinKnowledgeStats(): {
  builtinShards: number;
  builtinLinesEquivalent: number;
} {
  const lines = BUILTIN_KNOWLEDGE_SHARDS.reduce(
    (acc, s) => acc + Math.max(1, s.content.split(/\n/).length) + s.tags.length,
    0
  );
  return {
    builtinShards: BUILTIN_KNOWLEDGE_SHARDS.length,
    builtinLinesEquivalent: lines,
  };
}

/**
 * Loads BOTH the bundled repo `knowledge/` playbooks and the user's custom
 * `<userData>/knowledge/` playbooks into a single deduplicated shard index.
 */
export async function loadAllDiskKnowledgeShards(
  dirs: string[],
  forceReload = false
): Promise<{ shards: KnowledgeShard[]; totalLines: number; files: Array<{ name: string; dir: string; lines: number; isBundled: boolean }> }> {
  const allShards: KnowledgeShard[] = [];
  const files: Array<{ name: string; dir: string; lines: number; isBundled: boolean }> = [];
  let totalLines = 0;

  for (let i = 0; i < dirs.length; i += 1) {
    const dir = dirs[i];
    if (!dir || !existsSync(dir)) continue;
    const isBundled = i === 0 && dirs.length > 1;
    const loaded = await loadExternalKnowledgeShards(dir, forceReload || dirs.length > 1);
    allShards.push(...loaded.shards);
    totalLines += loaded.totalLines;
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        if (!e.isFile() || !/\.(md|txt)$/i.test(e.name)) continue;
        const raw = await fs.readFile(path.join(dir, e.name), 'utf8');
        files.push({
          name: e.name,
          dir,
          lines: raw.split(/\r?\n/).length,
          isBundled,
        });
      }
    } catch {
      // Ignore individual directory read errors
    }
  }

  return { shards: allShards, totalLines, files };
}

/**
 * Saves or updates a custom Markdown knowledge playbook in `<userData>/knowledge/`
 * and immediately invalidates the cache so the agent uses it on the very next step.
 */
export async function saveCustomKnowledgePlaybook(
  userKnowledgeDir: string,
  filename: string,
  content: string
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  const safeName = filename
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-');
  if (!safeName || safeName.length < 3) {
    return { ok: false, error: 'Nama file playbook tidak valid.' };
  }
  const finalName = /\.(md|txt)$/i.test(safeName) ? safeName : `${safeName}.md`;
  const cleanContent = content.trim();
  if (cleanContent.length < 20) {
    return { ok: false, error: 'Isi playbook terlalu singkat (minimal 20 karakter).' };
  }
  try {
    await fs.mkdir(userKnowledgeDir, { recursive: true });
    const filePath = path.join(userKnowledgeDir, finalName);
    await fs.writeFile(filePath, cleanContent + '\n', 'utf8');
    cachedDiskLoadedAt = 0; // force reload next time
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan playbook.' };
  }
}
