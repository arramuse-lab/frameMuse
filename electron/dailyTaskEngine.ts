import type { DailyTaskArchetype, DailyTaskBlueprint, DailyTaskRecipe } from './types';

interface ArchetypeRule {
  archetype: DailyTaskArchetype;
  title: string;
  domainLabel: string;
  executionMode: 'shell_first' | 'gui_first' | 'hybrid';
  recommendedApps: string[];
  matchedSkillIds: string[];
  patterns: RegExp[];
  goalPlan: string[];
  qualityRubric: string[];
  riskCheckpoints: string[];
}

const ARCHETYPE_RULES: ArchetypeRule[] = [
  {
    archetype: 'expert_capcut',
    title: 'Produksi & Editing Video Pro (CapCut Desktop)',
    domainLabel: 'CapCut Expert',
    executionMode: 'gui_first',
    recommendedApps: ['CapCut'],
    matchedSkillIds: ['win-capcut-creative-template-mastery', 'win-capcut-expert', 'win-multimedia-pro'],
    patterns: [/\bcapcut\b/i, /\btemplate\b.*\b(capcut|velocity|jedag|reels|tiktok)\b/i, /\b(optical\s+flow|beat\s+sync|jedag[\s-]?jedug|keyframe\s+graph)\b/i, /\bauto[\s-]?caption/i, /\b(?:edit|potong|cut)\s+video\b.*\b(reels|tiktok|shorts|srt)\b/i],
    goalPlan: [
      'Buka/fokuskan CapCut Desktop dan pastikan proyek & media sudah terbuka di timeline.',
      'Kunci track musik (A2) sebelum melakukan ripple cut (Q/W atau Ctrl+B) pada A-roll V1.',
      'Rapikan audio (Reduce Noise hanya pada dialog + Loudness Normalization) dan buat/edit Auto Captions (T1).',
      'Periksa preview transisi & safe zone, lalu ekspor MP4/SRT dengan resolusi & codec optimal.',
    ],
    qualityRubric: [
      'Tidak terjebak di Blade Mode (pastikan sudah kembali ke Select Tool dengan tombol A).',
      'Track musik tidak terpotong tidak sengaja dan audio dialog jernih tanpa clipping.',
      'File hasil export terverifikasi ada di folder tujuan.',
    ],
    riskCheckpoints: [
      'Minta konfirmasi sebelum menimpa file proyek/export lama atau mempublikasikan langsung ke media sosial.',
    ],
  },
  {
    archetype: 'expert_photoshop',
    title: 'Retouching & Manipulasi Foto Non-Destruktif (Adobe Photoshop)',
    domainLabel: 'Photoshop Expert',
    executionMode: 'gui_first',
    recommendedApps: ['Photoshop'],
    matchedSkillIds: ['win-photoshop-expert', 'win-design-uiux-expert'],
    patterns: [
      /\bphotoshop\b/i,
      /\bpsd\b/i,
      /\b(layer\s*mask|smart\s*object|camera\s*raw|generative\s*fill|retouch|hapus\s*background|remove\s*background)\b/i,
    ],
    goalPlan: [
      'Buka/fokuskan Adobe Photoshop dan pastikan layer utama diduplikasi (Ctrl+J) atau diubah menjadi Smart Object.',
      'Gunakan Contextual Task Bar (Select Subject / Remove Background / Generative Fill) atau Layer Mask non-destruktif.',
      'Lakukan penyesuaian warna/pencahayaan dengan Adjustment Layer (Curves Ctrl+M / Levels Ctrl+L) atau Camera Raw (Ctrl+Shift+A).',
      'Simpan master .PSD (Ctrl+S) dan ekspor output bersih via Export As (Ctrl+Alt+Shift+W) dalam profil sRGB.',
    ],
    qualityRubric: [
      'Workflow 100% non-destruktif (tidak merusak layer Background asli).',
      'Tepi seleksi/masking bersih tanpa halo warna.',
      'Dimensi, resolusi (72 PPI web / 300 PPI print), dan file export terverifikasi.',
    ],
    riskCheckpoints: [
      'Jangan menimpa file foto asli resolusi tinggi — gunakan Save As / Export As ke file baru.',
    ],
  },
  {
    archetype: 'expert_canva',
    title: 'Desain Konten Cepat & Presisi (Canva Desktop / Web)',
    domainLabel: 'Canva Expert',
    executionMode: 'gui_first',
    recommendedApps: ['Canva', 'Chrome'],
    matchedSkillIds: ['win-canva-expert', 'win-design-uiux-expert'],
    patterns: [
      /\bcanva\b/i,
      /\b(feed\s*ig|story\s*ig|reels\s*cover|thumbnail\s*youtube|poster|flyer|banner|infografis)\b.*\b(desain|buat|bikin|edit)\b/i,
      /\b(desain|buat|bikin)\b.*\b(feed\s*ig|story\s*ig|thumbnail\s*youtube|poster|flyer|banner|infografis)\b/i,
    ],
    goalPlan: [
      'Buka Canva (Desktop/Browser) dan pilih/buat kanvas dengan dimensi tepat (IG 1080x1350, Story 1080x1920, YT 1280x720, Slide 16:9).',
      'Susun layout dengan Magic Shortcuts (/), primitif T/R/L/C, kunci background (Alt+Shift+L), dan kelola tumpukan lewat Layers Panel (Alt+1).',
      'Terapkan hierarki tipografi, kontras WCAG >=4.5:1, dan rapikan jarak otomatis dengan Tidy Up (Alt+Shift+T).',
      'Review pada Fit Page (Ctrl+Alt+0) lalu unduh format tepat (PNG/Transparent/PDF Print).',
    ],
    qualityRubric: [
      'Hierarki judul vs isi tegas dan terbaca jelas pada ukuran thumbnail.',
      'Alignment & jarak antar-elemen simetris (Tidy Up), bebas elemen Pro ber-watermark jika akun gratis.',
    ],
    riskCheckpoints: [
      'Konfirmasi sebelum membagikan link publik atau mengunduh aset berbayar Canva Pro.',
    ],
  },
  {
    archetype: 'expert_uiux_design',
    title: 'Desain UI/UX & Grafis Profesional (Figma / Illustrator)',
    domainLabel: 'Design & UI/UX Expert',
    executionMode: 'gui_first',
    recommendedApps: ['Figma', 'Illustrator'],
    matchedSkillIds: ['win-design-uiux-expert'],
    patterns: [/\b(figma|illustrator|wireframe|prototype|ui\/?ux|design\s*system|auto\s*layout|mockup|logo|vektor)\b/i],
    goalPlan: [
      'Buka/fokuskan aplikasi desain (Figma/Illustrator) dan siapkan Frame/Artboard sesuai target layar.',
      'Bangun struktur dengan 8pt spacing grid, Auto Layout (Shift+A), dan komponen reusable (Ctrl+Alt+K).',
      'Terapkan sistem tipografi (maks 2 font family) dan proporsi warna 60-30-10 dengan kontras WCAG AA.',
      'Audit keselarasan, padding, dan keterbacaan pada zoom 100%, lalu ekspor aset jika diminta.',
    ],
    qualityRubric: [
      'Spacing konsisten kelipatan 8pt dan seluruh teks memenuhi kontras WCAG >=4.5:1.',
      'Tidak ada teks clipping atau elemen tidak sejajar.',
    ],
    riskCheckpoints: [
      'Konfirmasi sebelum mempublikasikan perubahan ke Team Library bersama.',
    ],
  },
  {
    archetype: 'expert_multimedia_pro',
    title: 'Produksi Multimedia, Audio, Video & Broadcast (Premiere / Resolve / OBS / FFmpeg)',
    domainLabel: 'Multimedia Pro',
    executionMode: 'hybrid',
    recommendedApps: ['Premiere', 'DaVinci Resolve', 'OBS', 'vMix', 'FFmpeg'],
    matchedSkillIds: ['win-multimedia-pro', 'win-capcut-expert'],
    patterns: [
      /\b(premiere|davinci|resolve|after\s*effects|obs|vmix|ffmpeg|audacity|audition|blender|podcast|lufs|stream|streaming|rekam\s*layar|kompres\s*video|konversi\s*video|ekstrak\s*audio)\b/i,
    ],
    goalPlan: [
      'Evaluasi apakah tugas lebih cepat via FFmpeg CLI (konversi/kompres/trim/ekstrak audio) atau GUI NLE/Broadcast (Premiere/Resolve/OBS/vMix).',
      'Jika FFmpeg: cek ffprobe/ffmpeg via run_command lalu jalankan perintah tepat (dengan konfirmasi tulis file).',
      'Jika NLE/Broadcast: verifikasi timeline/scene, audio meter (-14 LUFS web, tanpa clipping), dan pengaturan export.',
      'Verifikasi hasil akhir (durasi, resolusi, sinkronisasi audio) sebelum selesai.',
    ],
    qualityRubric: [
      'Audio tidak clipping (< -1 dBTP) dan sinkron dengan video.',
      'Output media terverifikasi valid (resolusi, fps, ukuran file >0 KB).',
    ],
    riskCheckpoints: [
      'WAJIB ask_user sebelum Start Streaming / Go Live atau menimpa file media mentah.',
    ],
  },
  {
    archetype: 'expert_programming',
    title: 'Rekayasa Perangkat Lunak & Pemrograman (VS Code / Cursor / Git / Terminal)',
    domainLabel: 'Software Engineering Expert',
    executionMode: 'hybrid',
    recommendedApps: ['VS Code', 'Cursor', 'Windows Terminal'],
    matchedSkillIds: ['win-programming-expert', 'win-shell-automation'],
    patterns: [
      /\b(coding|kode|program|pemrograman|vscode|vs\s*code|cursor|git|commit|debug|bug|error|refactor|typescript|javascript|python|react|nextjs|node|npm|test|build|compile|api|script|repo|github)\b/i,
    ],
    goalPlan: [
      'Inspeksi struktur proyek, file relevan, dan git status secara deterministik lewat run_command.',
      'Analisis akar masalah/spesifikasi secara mendalam sebelum mengedit kode (buka file dengan Ctrl+P di VS Code/Cursor bila perlu visual).',
      'Terapkan perubahan kode yang bersih, terstruktur, dan aman tanpa efek samping.',
      'Jalankan verifikasi (typecheck/lint/unit test/build) dan pastikan lulus 100% sebelum selesai.',
    ],
    qualityRubric: [
      'Perubahan fokus pada akar masalah, bebas error sintaks/tipe, dan lolos pengujian nyata.',
      'Tidak ada kredensial/secret atau kode debug yang tertinggal.',
    ],
    riskCheckpoints: [
      'WAJIB ask_user sebelum git push, instalasi paket global, atau menjalankan perintah yang memodifikasi/menghapus file proyek.',
    ],
  },
  {
    archetype: 'daily_file_organization',
    title: 'Tugas Harian: Manajemen & Perapian File/Folder Windows',
    domainLabel: 'Daily File Organizer',
    executionMode: 'shell_first',
    recommendedApps: ['PowerShell', 'File Explorer'],
    matchedSkillIds: ['win-daily-user-ops', 'win-file-explorer', 'win-shell-automation'],
    patterns: [
      /\b(rapikan|bereskan|organisir|kelompokkan|sortir|arsipkan|zip|ekstrak|cari\s*file|rename\s*massal)\b/i,
      /\b(downloads|desktop|documents|dokumen)\b.*\b(file|folder|berkas|penuh|berantakan)\b/i,
    ],
    goalPlan: [
      'Inspeksi isi folder target secara instan via run_command (Get-ChildItem + pengelompokan ekstensi).',
      'Susun rencana pengelompokan aman (Dokumen, Gambar, Video, Arsip, Lainnya) tanpa menghapus file.',
      'Eksekusi pemindahan/pengarsipan (dengan konfirmasi pengguna pada perintah mutasi).',
      'Verifikasi struktur folder akhir agar rapi dan tidak ada berkas yang tertinggal.',
    ],
    qualityRubric: [
      'Seluruh file terverifikasi utuh di subfolder tujuan, nol penghapusan permanen tanpa izin.',
    ],
    riskCheckpoints: [
      'WAJIB ask_user sebelum memindahkan banyak file atau menghapus berkas apa pun.',
    ],
  },
  {
    archetype: 'daily_pc_diagnostics',
    title: 'Tugas Harian: Diagnosa Performa, RAM, Storage & Jaringan PC',
    domainLabel: 'PC Diagnostics Expert',
    executionMode: 'shell_first',
    recommendedApps: ['PowerShell', 'Task Manager'],
    matchedSkillIds: ['win-pc-diagnostics', 'win-shell-automation'],
    patterns: [
      /\b(pc|laptop|komputer|windows)\b.*\b(lemot|lambat|lag|hang|panas|penuh|cek|diagnosa|performa|kesehatan)\b/i,
      /\b(cek|periksa|lihat)\b.*\b(ram|cpu|disk|storage|penyimpanan|baterai|wifi|ip|jaringan|proses)\b/i,
    ],
    goalPlan: [
      'Jalankan inspeksi read-only via run_command untuk Top 10 proses RAM/CPU dan kapasitas setiap drive.',
      'Identifikasi bottleneck nyata (proses terberat, drive hampir penuh, atau anomali jaringan).',
      'Sampaikan laporan angka presisi beserta rekomendasi tindakan aman yang bisa langsung dieksekusi.',
    ],
    qualityRubric: [
      'Semua angka (RAM MB/GB, ruang disk bebas, nama proses) bersumber langsung dari output sistem nyata.',
    ],
    riskCheckpoints: [
      'WAJIB ask_user sebelum menghentikan proses aplikasi atau membersihkan file sementara.',
    ],
  },
  {
    archetype: 'daily_workspace_setup',
    title: 'Tugas Harian: Setup Workspace & Multitasking Split-Screen',
    domainLabel: 'Daily Workspace Setup',
    executionMode: 'gui_first',
    recommendedApps: ['Windows'],
    matchedSkillIds: ['win-daily-user-ops', 'win-os-core'],
    patterns: [
      /\b(split[\s-]?screen|bagi\s*layar|sebelahan|kiri\s*kanan|setup\s*workspace|siapkan\s*kerja|rutinitas\s*kerja)\b/i,
    ],
    goalPlan: [
      'Buka atau fokuskan aplikasi pertama lalu tata dengan window_control(snap_left).',
      'Buka atau fokuskan aplikasi kedua lalu tata dengan window_control(snap_right).',
      'Verifikasi kedua jendela tampil sejajar dan siap dipakai pengguna.',
    ],
    qualityRubric: [
      'Kedua aplikasi terlihat rapi berdampingan tanpa dialog penghalang.',
    ],
    riskCheckpoints: [],
  },
  {
    archetype: 'daily_web_research',
    title: 'Tugas Harian: Riset Web & Rangkuman Terstruktur',
    domainLabel: 'Daily Web Research',
    executionMode: 'hybrid',
    recommendedApps: ['Chrome', 'Edge', 'Notepad', 'Word'],
    matchedSkillIds: ['win-browser', 'win-notepad-text', 'win-word'],
    patterns: [
      /\b(riset|research|cari\s*info|carikan|bandingkan|rangkum|ringkas)\b.*\b(web|google|youtube|artikel|situs|internet|berita|harga)\b/i,
    ],
    goalPlan: [
      'Buka sumber/pencarian di browser menggunakan open_url atau Ctrl+L batch_actions.',
      'Ekstrak poin-poin inti terverifikasi ke working memory (remember_key/value) atau clipboard.',
      'Susun rangkuman terstruktur di aplikasi tujuan (Notepad/Word) atau sampaikan langsung saat done.',
    ],
    qualityRubric: [
      'Rangkuman akurat sesuai konten yang benar-benar dibaca di layar, tidak mengarang fakta.',
    ],
    riskCheckpoints: [
      'Panggil ask_user jika menemui paywall, login akun, atau CAPTCHA.',
    ],
  },
  {
    archetype: 'daily_communication',
    title: 'Tugas Harian: Komunikasi Email & Chat (Outlook / WhatsApp / Teams)',
    domainLabel: 'Daily Communication',
    executionMode: 'gui_first',
    recommendedApps: ['Outlook', 'WhatsApp', 'Teams', 'Slack'],
    matchedSkillIds: ['win-outlook', 'win-chat-collab'],
    patterns: [/\b(email|outlook|whatsapp|wa|telegram|teams|slack|discord)\b.*\b(kirim|balas|reply|draft|tulis|cek|pesan|chat)\b/i, /\b(kirim|balas|reply|draft|tulis|cek)\b.*\b(email|outlook|whatsapp|wa|telegram|teams|slack|discord|pesan|chat)\b/i],
    goalPlan: [
      'Buka/fokuskan aplikasi komunikasi dan cari penerima dengan Ctrl+E / Ctrl+F / Ctrl+K.',
      'Verifikasi nama/alamat penerima di layar lalu susun draf pesan yang jelas dan sopan.',
      'Panggil ask_user untuk konfirmasi pengguna sebelum benar-benar menekan tombol Send.',
    ],
    qualityRubric: [
      'Nama penerima, subjek, dan isi pesan terverifikasi akurat sebelum dikirim.',
    ],
    riskCheckpoints: [
      'WAJIB ask_user sebelum mengirim email atau pesan ke pihak eksternal.',
    ],
  },
];

/**
 * Classifies any user prompt into a Daily Task or Expert Domain Blueprint so the agent
 * immediately understands user intent and operates with senior-level reasoning from Step 1.
 */
export function analyzeDailyTaskIntent(prompt: string, activeAppContext = ''): DailyTaskBlueprint {
  const combined = `${prompt} ${activeAppContext}`.trim();

  let bestRule: ArchetypeRule | null = null;
  let bestScore = 0;

  for (const rule of ARCHETYPE_RULES) {
    let score = 0;
    for (const re of rule.patterns) {
      if (re.test(prompt)) score += 3;
      else if (re.test(combined)) score += 1.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  if (!bestRule) {
    const fallback: DailyTaskBlueprint = {
      archetype: 'daily_general_assistant',
      title: 'Asisten Harian Windows Cerdas',
      domainLabel: 'Windows Daily Assistant',
      executionMode: 'hybrid',
      recommendedApps: ['Windows'],
      matchedSkillIds: ['win-os-core', 'win-shell-automation'],
      goalPlan: [
        'Amati jendela aktif, elemen UIA, dan konteks layar pengguna.',
        'Pilih jalur tercepat (PowerShell read-only / shortcut deterministik / batch_actions / GUI).',
        'Eksekusi langkah terverifikasi hingga tujuan pengguna tercapai dan dikonfirmasi di layar.',
      ],
      qualityRubric: [
        'Hasil akhir benar-benar terverifikasi pada layar atau output sistem sebelum memanggil done.',
      ],
      riskCheckpoints: [
        'Konfirmasi via ask_user sebelum aksi berisiko tinggi atau tidak dapat dibatalkan.',
      ],
      promptBlock: '',
    };
    fallback.promptBlock = formatBlueprintPromptBlock(fallback);
    return fallback;
  }

  const blueprint: DailyTaskBlueprint = {
    archetype: bestRule.archetype,
    title: bestRule.title,
    domainLabel: bestRule.domainLabel,
    executionMode: bestRule.executionMode,
    recommendedApps: [...bestRule.recommendedApps],
    goalPlan: [...bestRule.goalPlan],
    qualityRubric: [...bestRule.qualityRubric],
    riskCheckpoints: [...bestRule.riskCheckpoints],
    matchedSkillIds: [...bestRule.matchedSkillIds],
    promptBlock: '',
  };
  blueprint.promptBlock = formatBlueprintPromptBlock(blueprint);
  return blueprint;
}

function formatBlueprintPromptBlock(bp: DailyTaskBlueprint): string {
  const modeLabel =
    bp.executionMode === 'shell_first'
      ? 'SHELL-FIRST (Utamakan run_command PowerShell deterministik sebelum GUI)'
      : bp.executionMode === 'gui_first'
        ? 'GUI+SHORTCUT-FIRST (Utamakan shortcut keyboard, UIA element_id, & batch_actions)'
        : 'HYBRID (Gabungkan run_command untuk inspeksi/verifikasi + GUI/shortcut untuk eksekusi)';

  const lines = [
    `BLUEPRINT TUGAS & STANDAR AHLI (${bp.domainLabel} — ${bp.title}):`,
    `• Mode Eksekusi Optimal: ${modeLabel}`,
    `• Kerangka Rencana (Goal DAG):`,
    ...bp.goalPlan.map((step, i) => `  ${i + 1}. ${step}`),
    `• Quality Gate Sebelum "done": ${bp.qualityRubric.join(' | ')}`,
  ];
  if (bp.riskCheckpoints.length > 0) {
    lines.push(`• Guardrail Risiko: ${bp.riskCheckpoints.join(' | ')}`);
  }
  return lines.join('\n');
}

/**
 * Curated 1-click Daily & Expert Task Recipes exposed in the CursorAgentPanel UI.
 */
export const DAILY_TASK_RECIPES: DailyTaskRecipe[] = [
  {
    id: 'recipe-daily-downloads',
    category: 'daily',
    label: 'Rapikan Downloads',
    description: 'Inspeksi & kelompokkan file di folder Downloads berdasarkan kategori secara aman',
    prompt:
      'Inspeksi folder Downloads saya sekarang, kelompokkan jenis filenya (Dokumen, Gambar, Video, Arsip, Installer), lalu bantu rapikan ke subfolder rapi tanpa menghapus file apa pun.',
    recommendedTarget: 'screen',
  },
  {
    id: 'recipe-daily-pc-health',
    category: 'daily',
    label: 'Cek Kesehatan PC',
    description: 'Diagnosa RAM, CPU, proses terberat, dan sisa kapasitas penyimpanan Windows',
    prompt:
      'Cek kesehatan dan performa PC Windows saya sekarang: tampilkan 10 proses pemakan RAM/CPU terbesar, sisa kapasitas semua drive, dan beri saran optimasi yang aman.',
    recommendedTarget: 'screen',
  },
  {
    id: 'recipe-daily-split-workspace',
    category: 'daily',
    label: 'Split-Screen Kerja',
    description: 'Buka dan sejajarkan Browser di kiri & Notepad/Dokumen di kanan secara instan',
    prompt:
      'Siapkan workspace kerja split-screen: buka browser di sisi kiri layar (snap_left) dan buka Notepad catatan baru di sisi kanan layar (snap_right).',
    recommendedTarget: 'screen',
  },
  {
    id: 'recipe-coding-audit',
    category: 'coding',
    label: 'Audit & Debug Kode',
    description: 'Cek git status/diff, identifikasi error di VS Code/proyek aktif, dan verifikasi test',
    prompt:
      'Bantu audit proyek pemrograman yang sedang terbuka di VS Code: cek git status, periksa error atau bug pada file aktif, dan verifikasi build/test-nya.',
    recommendedTarget: 'window',
  },
  {
    id: 'recipe-coding-vscode-setup',
    category: 'coding',
    label: 'Buka VS Code + Terminal',
    description: 'Fokuskan VS Code, buka integrated terminal, dan cek status repositori',
    prompt:
      'Buka atau fokuskan VS Code, tampilkan Integrated Terminal, dan cek status git serta struktur folder proyek saat ini.',
    recommendedTarget: 'screen',
  },
  {
    id: 'recipe-design-canva-ig',
    category: 'design',
    label: 'Desain Feed IG Canva',
    description: 'Buka Canva & buat layout IG Portrait 1080x1350 dengan hierarki tipografi & Tidy Up',
    prompt:
      'Buka Canva dan bantu siapkan desain Instagram Feed Portrait (1080x1350) yang profesional dengan hierarki judul tegas, kontras tinggi, dan alignment rapi pakai Tidy Up.',
    recommendedTarget: 'screen',
  },
  {
    id: 'recipe-design-photoshop-retouch',
    category: 'design',
    label: 'Retouch Photoshop Pro',
    description: 'Hapus background / retouch non-destruktif pakai Smart Object & Layer Mask',
    prompt:
      'Di Adobe Photoshop, ubah layer foto aktif menjadi Smart Object non-destruktif, lakukan Select Subject + Layer Mask bersih, lalu siapkan Camera Raw untuk koreksi warna.',
    recommendedTarget: 'window',
  },
  {
    id: 'recipe-design-figma-audit',
    category: 'design',
    label: 'Rapikan UI Figma',
    description: 'Terapkan Auto Layout 8pt grid, alignment, dan cek kontras WCAG di Figma',
    prompt:
      'Periksa frame aktif di Figma, terapkan Auto Layout dengan spacing grid 8pt yang rapi, dan audit hierarki tipografi serta kontras warnanya.',
    recommendedTarget: 'window',
  },
  {
    id: 'recipe-media-capcut-template-velocity',
    category: 'multimedia',
    label: 'Template CapCut 9:16 Velocity + Beat Sync',
    description: 'Buat template CapCut kreatif 15-30 detik dengan Beat Sync, Keyframe Graphs Smooth, Speed Curve + Optical Flow, Motion Blur, dan Placeholder.',
    prompt:
      'Buka CapCut Desktop dan buat template kreatif 9:16 (durasi 15-30 detik): sinkronkan potongan klip (Split) dengan Beat Sync musik, terapkan Keyframe + kurva Graphs Smooth/Ease Out, tambahkan Velocity Speed Curve dengan Optical Flow, transisi 0,3-0,6 detik + SFX whoosh, koreksi Auto-Caption, dan siapkan Klip Placeholder.',
    recommendedTarget: 'window',
  },
  {
    id: 'recipe-media-capcut-template-cinematic',
    category: 'multimedia',
    label: 'Template CapCut Cinematic Masking & HSL',
    description: 'Polish template Aesthetic Vlog / Cinematic dengan Masking Keyframe, Color Grading Adjust/HSL konsisten, dan Overlay.',
    prompt:
      'Pada proyek CapCut aktif, lakukan polish visual level mahir: buat transisi kustom memakai Mask ber-keyframe & Motion Blur, satukan nuansa warna seluruh klip lewat Adjust (Contrast, Saturation, HSL, Vignette), periksa ejaan Auto-Caption, dan siapkan Export 1080p/60fps.',
    recommendedTarget: 'window',
  },
  {
    id: 'recipe-media-capcut-pro',
    category: 'multimedia',
    label: 'Edit Video CapCut Pro',
    description: 'Lock track musik A2, bantu potong jeda ripple (Q/W), dan siapkan Auto Captions',
    prompt:
      'Di CapCut Desktop, pastikan track musik terkunci sebelum memotong klip, bantu siapkan Auto Captions Bahasa Indonesia di track T1, dan cek pengaturan export 1080p 60fps H.264.',
    recommendedTarget: 'window',
  },
  {
    id: 'recipe-media-ffmpeg-check',
    category: 'multimedia',
    label: 'Cek & Olah Media FFmpeg',
    description: 'Inspeksi codec/resolusi video atau siapkan perintah kompresi/konversi FFmpeg cepat',
    prompt:
      'Cek apakah FFmpeg & FFprobe tersedia di Windows saya, lalu inspeksi file video terbaru di folder Videos/Downloads beserta rekomendasi kompresi atau konversi optimalnya.',
    recommendedTarget: 'screen',
  },
];
