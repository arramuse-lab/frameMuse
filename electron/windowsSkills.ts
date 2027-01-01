import type { AgentMemorySkill, WindowsSkillDefinition } from './types';

/**
 * Built-in Master Windows OS & Application Skill Library.
 * Gives the agent deep, deterministic operational expertise across Windows 11
 * and popular Windows desktop applications out of the box.
 */
export const BUILTIN_WINDOWS_SKILLS: WindowsSkillDefinition[] = [
  {
    id: 'win-os-core',
    name: 'Windows 11 OS & Window Navigation',
    category: 'os',
    appPatterns: ['windows', 'desktop', 'explorer', 'shell', 'taskbar', 'start', 'layar penuh', 'settings'],
    intentKeywords: ['windows', 'desktop', 'jendela', 'window', 'snap', 'taskbar', 'start', 'settings', 'pengaturan', 'screenshot', 'clipboard', 'tutup', 'minimize', 'maximize'],
    shortcuts: [
      'Win+E (File Explorer)',
      'Win+I (Windows Settings)',
      'Win+R (Run Dialog)',
      'Win+D (Show Desktop)',
      'Alt+Tab (Switch App)',
      'Alt+F4 (Close Active Window)',
      'Win+Left/Right (Snap Window)',
      'Win+V (Clipboard History)',
      'Ctrl+Shift+Esc (Task Manager)',
    ],
    procedure: [
      'Gunakan launch_app untuk membuka aplikasi baru atau switch_window untuk berpindah ke aplikasi yang sudah terbuka.',
      'Gunakan window_control (maximize/snap_left/snap_right/minimize/close) daripada mengklik tombol kecil di pojok kanan atas jendela.',
      'Saat ingin menyalin atau membaca teks panjang antar-aplikasi, gunakan clipboard_read / clipboard_write atau Ctrl+C / Ctrl+V.',
    ],
    pitfalls: [
      'Jangan menebak posisi ikon taskbar jika launch_app atau switch_window tersedia.',
      'Jika jendela tidak merespons klik, pastikan tidak ada dialog modal/UAC yang menghalangi.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-file-explorer',
    name: 'Windows File Explorer & Manajemen Berkas',
    category: 'os',
    appPatterns: ['explorer', 'file explorer', 'folder', 'berkas', 'downloads', 'documents'],
    intentKeywords: ['file', 'folder', 'berkas', 'direktori', 'rename', 'salin', 'pindah', 'cari file', 'explorer', 'downloads', 'dokumen', 'copy', 'move'],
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
  {
    id: 'win-browser',
    name: 'Browser Web (Chrome / Edge / Firefox / Brave)',
    category: 'browser',
    appPatterns: ['chrome', 'msedge', 'edge', 'firefox', 'brave', 'tab web', 'browser', 'youtube', 'google'],
    intentKeywords: ['web', 'browser', 'situs', 'url', 'link', 'cari', 'search', 'tab', 'download', 'unduh', 'halaman', 'youtube', 'gmail', 'http'],
    shortcuts: [
      'Ctrl+L (Fokus Address Bar)',
      'Ctrl+T (Tab Baru)',
      'Ctrl+W (Tutup Tab)',
      'Ctrl+Shift+T (Buka Kembali Tab Tertutup)',
      'Ctrl+Tab / Ctrl+1..8 (Pindah Tab)',
      'Ctrl+F (Cari Teks di Halaman)',
      'F5 / Ctrl+R (Reload)',
      'Ctrl+J (Daftar Unduhan)',
      'Alt+Left (Back)',
    ],
    procedure: [
      'Untuk membuka URL baru, gunakan open_url atau batch_actions: press_key(Ctrl+L) -> type_text(url) -> press_key(Enter).',
      'Untuk mencari di halaman panjang, gunakan Ctrl+F lalu ketik kata kunci daripada scroll berulang.',
      'Jika muncul CAPTCHA, login 2FA/MFA, atau verifikasi pembayaran, segera panggil ask_user.',
    ],
    pitfalls: [
      'Jangan klik berulang kali pada tab browser kecil jika Ctrl+Tab atau Ctrl+1..8 bisa langsung berpindah.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-excel',
    name: 'Microsoft Excel & Spreadsheet Automation',
    category: 'office',
    appPatterns: ['excel', 'xlsx', 'csv', 'spreadsheet', 'libreoffice calc'],
    intentKeywords: ['excel', 'sheet', 'sel', 'cell', 'rumus', 'formula', 'tabel', 'baris', 'kolom', 'xlsx', 'csv', 'pivot', 'hitung'],
    shortcuts: [
      'Escape (Keluar dari Cell Edit Mode)',
      'Ctrl+G / F5 (Go To Cell, mis. A1 atau D10)',
      'F2 (Edit Sel Aktif)',
      'Ctrl+Home (Ke Sel A1)',
      'Ctrl+Arrow (Lompat ke Ujung Data)',
      'Ctrl+S (Simpan Workbook)',
      'Ctrl+Z (Undo)',
      'Tab / Enter (Pindah Sel Kanan / Bawah)',
    ],
    procedure: [
      'Gunakan Ctrl+G lalu ketik alamat sel (mis. "B5") + Enter untuk berpindah sel secara deterministik tanpa menebak koordinat grid.',
      'Jika tombol ribbon/shortcut tidak merespons, tekan Escape dulu karena Excel kemungkinan sedang berada di Cell Edit Mode.',
      'Periksa bar kuning Protected View; klik Enable Editing jika file berasal dari sumber aman.',
      'Jangan timpa sel yang berisi formula (=...) kecuali diminta secara eksplisit.',
    ],
    pitfalls: [
      'Angka berawalan nol (nomor HP/NIK) akan terpotong jika tidak diawali tanda petik tunggal (\') atau format Text.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-word',
    name: 'Microsoft Word & Pengolah Dokumen',
    category: 'office',
    appPatterns: ['winword', 'word', 'docx', 'dokumen', 'writer'],
    intentKeywords: ['word', 'dokumen', 'surat', 'laporan', 'paragraf', 'docx', 'ketik', 'pdf', 'export', 'cetak'],
    shortcuts: [
      'Ctrl+N (Dokumen Baru)',
      'Ctrl+S (Simpan)',
      'F12 (Save As)',
      'Ctrl+H (Find & Replace)',
      'Ctrl+B / Ctrl+I / Ctrl+U (Bold/Italic/Underline)',
      'Ctrl+A (Pilih Semua)',
      'Ctrl+P (Print / Save as PDF)',
    ],
    procedure: [
      'Jika Word membuka layar Start/Backstage, klik "Blank document" atau tekan Enter untuk membuat dokumen kosong.',
      'Untuk mengetik teks panjang/multi-paragraf, gunakan clipboard_write + press_key(Ctrl+V) atau type_text (otomatis fast-paste).',
      'Simpan dengan Ctrl+S atau F12 untuk menentukan nama file di dialog Save As.',
    ],
    pitfalls: [
      'Pastikan kursor sudah fokus di kanvas halaman (bukan di Ribbon atau panel Document Recovery) sebelum mengetik.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-powerpoint',
    name: 'Microsoft PowerPoint & Presentasi',
    category: 'office',
    appPatterns: ['powerpnt', 'powerpoint', 'ppt', 'pptx', 'slide'],
    intentKeywords: ['powerpoint', 'ppt', 'slide', 'presentasi', 'deck', 'judul slide'],
    shortcuts: [
      'Ctrl+M (Tambah Slide Baru)',
      'Ctrl+D (Duplikasi Slide/Objek)',
      'F5 (Mulai Slideshow)',
      'Escape (Keluar Slideshow / Keluar Edit Kotak Teks)',
      'Ctrl+S (Simpan)',
    ],
    procedure: [
      'Klik placeholder judul/konten berdasarkan UIA element_id atau area kotak teks sebelum mengetik.',
      'Gunakan Ctrl+M untuk menambah slide baru dengan cepat.',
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
    appPatterns: ['outlook', 'olk', 'mail', 'thunderbird'],
    intentKeywords: ['email', 'outlook', 'kirim email', 'balas', 'reply', 'inbox', 'lampiran', 'draft'],
    shortcuts: [
      'Ctrl+N (Email Baru)',
      'Ctrl+R (Reply)',
      'Ctrl+Shift+R (Reply All)',
      'Ctrl+F (Forward)',
      'Ctrl+E (Cari Email)',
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
    id: 'win-vscode',
    name: 'VS Code, Terminal & Developer Tools',
    category: 'dev',
    appPatterns: ['code', 'vscode', 'visual studio', 'windowsterminal', 'wt', 'powershell', 'cmd', 'cursor'],
    intentKeywords: ['kode', 'code', 'vscode', 'terminal', 'git', 'script', 'program', 'debug', 'run', 'build', 'command'],
    shortcuts: [
      'Ctrl+P (Quick Open File)',
      'Ctrl+Shift+P (Command Palette)',
      'Ctrl+` (Toggle Integrated Terminal)',
      'Ctrl+Shift+F (Search Across Project)',
      'Ctrl+S (Save File)',
      'Ctrl+Shift+S (Save All)',
    ],
    procedure: [
      'Di VS Code, gunakan Ctrl+Shift+P untuk menjalankan perintah apa pun secara deterministik daripada mencari menu.',
      'Untuk membaca file teks/kode atau menjalankan perintah CLI aman, pertimbangkan run_command terlebih dahulu.',
    ],
    pitfalls: [
      'Jangan jalankan perintah destruktif di terminal tanpa ask_user.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-notepad-text',
    name: 'Notepad & Editor Teks Ringan',
    category: 'utility',
    appPatterns: ['notepad', 'notepad++', 'sublime'],
    intentKeywords: ['notepad', 'catatan', 'teks', 'txt', 'tulis', 'ketik', 'simpan teks'],
    shortcuts: [
      'Ctrl+N (Tab/Dokumen Baru)',
      'Ctrl+S (Simpan)',
      'Ctrl+Shift+S (Save As)',
      'Ctrl+A (Pilih Semua)',
      'Ctrl+H (Replace)',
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
    appPatterns: ['calc', 'calculator', 'calculatorapp', 'kalkulator'],
    intentKeywords: ['hitung', 'kalkulator', 'calculator', 'kali', 'bagi', 'tambah', 'kurang', 'persen'],
    shortcuts: [
      'Escape (Clear / C)',
      'Enter (Sama Dengan / =)',
      'Ctrl+C (Salin Hasil ke Clipboard)',
      'Alt+1 (Mode Standard)',
      'Alt+2 (Mode Scientific)',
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
    id: 'win-media-creative',
    name: 'Aplikasi Kreatif & Broadcast (CapCut / OBS / vMix / Paint / Photoshop)',
    category: 'creative',
    appPatterns: ['capcut', 'obs', 'obs64', 'vmix', 'mspaint', 'paint', 'photoshop', 'resolve', 'premiere', 'figma', 'blender'],
    intentKeywords: ['video', 'edit', 'render', 'export', 'obs', 'stream', 'record', 'vmix', 'capcut', 'paint', 'gambar', 'desain', 'slider', 'fader'],
    shortcuts: [
      'Space (Play/Pause Timeline)',
      'Ctrl+Z / Ctrl+Y (Undo/Redo)',
      'Ctrl+S (Save Project)',
      'Ctrl+E (Export di banyak aplikasi kreatif)',
    ],
    procedure: [
      'Aplikasi kreatif sering memakai kanvas GPU/custom UI; kombinasikan UIA element_id untuk toolbar dengan koordinat visual & aksi drag untuk slider/timeline.',
      'Verifikasi perubahan visual setelah setiap klik tombol record/export/cut.',
    ],
    pitfalls: [
      'Jangan tekan tombol Start Streaming / Publish tanpa konfirmasi ask_user.',
    ],
    source: 'builtin',
  },
  {
    id: 'win-chat-collab',
    name: 'Aplikasi Chat & Kolaborasi (WhatsApp / Teams / Slack / Discord / Telegram)',
    category: 'communication',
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
    id: 'win-shell-automation',
    name: 'Windows PowerShell & Inspeksi Sistem Deterministik',
    category: 'automation',
    appPatterns: ['windows', 'system', 'filesystem', 'powershell', 'cmd', 'layar penuh'],
    intentKeywords: ['cek', 'daftar file', 'isi file', 'baca file', 'kapasitas', 'disk', 'proses', 'cpu', 'ram', 'ip', 'jaringan', 'sistem', 'versi windows', 'clipboard', 'buat folder', 'cari berkas'],
    shortcuts: [],
    procedure: [
      'Untuk membaca informasi file, daftar direktori, proses berjalan, atau info sistem Windows, gunakan aksi run_command (PowerShell aman) agar 10x lebih cepat dan 100% akurat dibanding klik GUI.',
      'Contoh aman: Get-ChildItem "$env:USERPROFILE\\Desktop", Get-Content path, Get-Process | Select -First 15 Name,CPU, Get-Date.',
      'Perintah yang mengubah/menghapus file penting atau sistem akan otomatis meminta persetujuan pengguna.',
    ],
    pitfalls: [
      'Jangan gunakan run_command untuk tugas yang memang meminta interaksi visual di aplikasi tertentu (mis. menggambar di Paint atau klik tombol di website).',
    ],
    source: 'builtin',
  },
  {
    id: 'win-dialog-recovery',
    name: 'Pemulihan Dialog Windows (Save As / Open / Popup / Hang)',
    category: 'recovery',
    appPatterns: ['dialog', 'save as', 'open', 'error', 'warning', 'not responding', 'popup'],
    intentKeywords: ['simpan', 'save', 'open', 'buka file', 'dialog', 'popup', 'error', 'macet', 'hang', 'stuck', 'tidak merespons'],
    shortcuts: [
      'Alt+N (Fokus File Name di Dialog Save/Open Windows)',
      'Alt+D / Ctrl+L (Fokus Folder Path di Dialog Save/Open)',
      'Alt+S (Tombol Save)',
      'Alt+O (Tombol Open)',
      'Escape (Tutup Dialog / Batal)',
      'Enter (Konfirmasi Tombol Default)',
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
 * - `safe`: read-only / inspection / harmless queries executed deterministically.
 * - `needs_approval`: write/modify/process operations that require HITL confirmation.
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
    [/(?:muse-memory|muse-learning|agent-memory|cursor-agent-config|\b(?:soul|memory)\.md)/i, 'Profil dan konfigurasi privat tidak boleh dibaca melalui perintah agen.'],
    [/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/, 'Gunakan satu baris tanpa karakter kontrol.'],
    [/\b(format-volume|clear-disk|diskpart|bcdedit|cipher\s+\/w|sdelete)\b/i, 'Operasi disk/partisi destruktif dilarang.'],
    [/\b(shutdown|restart-computer|stop-computer|logoff)\b/i, 'Mematikan/restart komputer secara otonom dilarang.'],
    [/\b(remove-item|rm|del|erase|rd|rmdir)\b[^\n]*(-recurse|-force|\/s|\/q|\*)/i, 'Penghapusan rekursif/paksa dilarang demi keamanan.'],
    [/\b(invoke-expression|iex\b|downloadstring|encodedcommand|-enc\b)/i, 'Eksekusi skrip dinamis/terenkode dilarang.'],
    [/\b(net\s+user|net\s+localgroup|add-localgroupmember|set-executionpolicy|reg\s+delete)\b/i, 'Perubahan akun/keamanan/registry sistem dilarang.'],
    [/\b(mimikatz|lsass|sam\b|credential|get-credential|convertfrom-securestring)\b/i, 'Akses kredensial sistem dilarang.'],
  ];
  for (const [re, reason] of blockedPatterns) {
    if (re.test(cmd)) {
      return { level: 'blocked', reason };
    }
  }

  // Match an entire known query. A read-only first token is not enough to
  // authorize arbitrary expressions, command chains, redirection or pipelines.
  const inspections = [
    /^(?:Get-Date|Get-Location|Get-Process|Get-Service|Get-Volume|Get-PSDrive|Get-ChildItem)$/i,
    /^Get-ChildItem +"\$env:USERPROFILE\\(?:Desktop|Documents|Downloads)"$/i,
    /^Get-Process *\| *Select-Object +-First +[1-9]\d? +Name,CPU$/i,
  ];
  if (inspections.some(pattern => pattern.test(cmd))) {
    return { level: 'safe', reason: 'Kueri inspeksi Windows yang dikenali.' };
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

  // Try to split "Nama Skill / Aplikasi => langkah-langkah" or "di <App>: <langkah>"
  let appContext = 'Windows';
  let skillName = body.slice(0, 90);
  let procedure = body;

  const arrowParts = body.split(/\s*(?:=>|->|adalah|:)\s*/i);
  if (arrowParts.length >= 2 && arrowParts[0].length >= 3 && arrowParts[0].length <= 100) {
    skillName = arrowParts[0].trim();
    procedure = arrowParts.slice(1).join(' -> ').trim();
  }

  const appMatch = /\b(?:di|pada|untuk|in|on|for)\s+(excel|word|powerpoint|outlook|chrome|edge|firefox|notepad|explorer|file explorer|vscode|vs code|calculator|kalkulator|capcut|obs|vmix|whatsapp|teams|slack|discord|powershell|terminal|paint|photoshop|windows)\b/i.exec(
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
  // Extract a short topic label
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
 * Selects the most relevant built-in Windows skills for the active app + user intent
 * so the agent always has crisp, actionable Windows mastery in context without token bloat.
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
      if (appLower.includes(pat)) score += 5;
      else if (intentLower.includes(pat)) score += 3;
    }
    for (const kw of skill.intentKeywords) {
      if (combined.includes(kw)) score += 1.5;
    }
    // Always keep Windows OS Core mildly eligible as baseline context
    if (skill.id === 'win-os-core') score += 0.6;
    return { skill, score };
  })
    .filter((entry) => entry.score >= 1.5)
    .sort((a, b) => b.score - a.score);

  const selected = scored.slice(0, maxBuiltin).map((s) => s.skill);
  if (selected.length === 0) {
    selected.push(BUILTIN_WINDOWS_SKILLS[0]);
  }

  const lines: string[] = ['PENGETAHUAN SKILL WINDOWS AKTIF:'];
  for (const sk of selected) {
    lines.push(`• [${sk.name}]`);
    if (sk.shortcuts.length > 0) {
      lines.push(`  Shortcut: ${sk.shortcuts.slice(0, 6).join(' | ')}`);
    }
    lines.push(`  Prosedur: ${sk.procedure.join(' ')}`);
    if (sk.pitfalls.length > 0) {
      lines.push(`  Waspada: ${sk.pitfalls[0]}`);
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
