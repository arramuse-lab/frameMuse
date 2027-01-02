# frameMuse

[English](README.md) | **Bahasa Indonesia**

**Agen AI untuk Windows yang mengoperasikan aplikasi dengan mouse dan keyboard.** Tampil dengan desain **iPhone Liquid Glass Dynamic Island** transparan tepat di bawah webcam, otomatis menyembunyikan diri menjadi ikon ringkas saat tidak dipakai dan melebar horizontal saat Anda memberi perintah.

> Buka Notepad dan ketik tiga poin agenda rapat. Biarkan dokumen terbuka tanpa menyimpannya.

## Unduh untuk Windows x64

1. Masuk ke GitHub dan buka [Build Windows (.exe)](https://github.com/arramuse-lab/frameMuse/actions/workflows/build-windows.yml?query=branch%3Amain+is%3Asuccess).
2. Pilih build terbaru yang bertanda centang hijau. Di bagian **Artifacts**, klik **frameMuse-windows-x64**.
3. Ekstrak ZIP. Pilih **Setup** untuk memasang aplikasi atau **portable** untuk langsung menjalankannya.

GitHub menyimpan arsip selama 30 hari. Jika arsip kedaluwarsa, Anda bisa [membuat paket sendiri](#pengembangan).

## Jalankan tugas pertama

1. Arahkan kursor ke ikon di bawah webcam (atau tekan `Alt+Shift+M`) untuk membuka kapsul horizontal Liquid Glass, lalu buka tab **API**. Pilih Gemini, OpenAI, atau **Ollama / Custom**, gunakan model yang bisa membaca gambar, masukkan kunci API bila perlu, lalu klik **Simpan Pengaturan** dan **Uji Koneksi**.
2. Ketik instruksi langsung di kolom perintah horizontal (atau buka tab **Log** untuk memilih resep 1-klik di kategori **Harian**, **Coding**, **Desain**, atau **Video**). Pilih target (**Auto**, **Layar**, atau **App...**) dan atur **Turbo**, **PS**, atau **Izin tiap aksi** (disarankan aktif pada percobaan pertama di jendela kosong).
3. Klik **Jalan** atau tekan `Enter`. Saat bekerja di latar belakang, kapsul otomatis mengecil ke **ikon redup 15% opacity (*click-through*)** di bawah webcam sementara kursor fisik tetap terlihat.

Gunakan **Stop Darurat** (`Ctrl+Shift+Esc`) untuk menghentikan tugas kapan saja, dan `Alt+Shift+M` untuk memanggil atau meringkas kapsul Liquid Glass frameMuse dari aplikasi Windows mana pun. Gunakan tombol **Pin** agar kapsul tetap terbuka atau biarkan *auto-hide* kembali menjadi ikon saat idle.

| Tugas | Contoh instruksi |
| --- | --- |
| Mengatur ruang kerja | Buka browser di kiri dan Notepad di kanan. |
| Memeriksa berkas | Kelompokkan isi Downloads berdasarkan jenis. Tampilkan rencananya tanpa memindahkan berkas. |
| Meninjau kode | Baca pesan kesalahan di VS Code dan jelaskan penyebabnya tanpa mengubah berkas. |

## Mode Turbo & Auto-Approve

Pengaturan kecepatan dan persetujuan tersedia langsung di kapsul horizontal (**Turbo** / **PS**), pada **banner konfirmasi** saat agen berjalan, serta lengkap di **API → Keamanan & Eksekusi**:

| Pengaturan | Perilaku |
| --- | --- |
| **Mode Turbo** (`turboMode`) | Mempercepat jeda antar-langkah & batch aksi, sekaligus mengaktifkan **Auto PS**, **Auto-Approve konfirmasi rutin**, dan **Mode cepat** tanpa jeda manual. |
| **Auto PS** (`autoApprovePowerShell`) | Menjalankan perintah PowerShell non-destruktif (`run_command`, mis. rapikan/pindah file, `npm`, `ffmpeg`, ZIP) otomatis tanpa dialog izin. Juga tersedia tombol 1-klik **Izinkan & Auto-Approve PS** di banner konfirmasi. |
| **Auto-Approve Konfirmasi Rutin** (`autoApproveConfirmations`) | Melewati dialog konfirmasi rutin (pindah file, build, clipboard, tutup jendela) agar tugas selesai tuntas tanpa terhenti. |
| **Konfirmasi tiap aksi** (`requireApproval`) | Meminta persetujuan manual sebelum setiap aksi klik, ketik, atau perintah dijalankan (otomatis mematikan Mode Turbo). |

**Perlindungan yang tetap aktif (tidak pernah dilewati Mode Turbo):**
- Perintah PowerShell destruktif fatal (`Format-Volume`, `Clear-Disk`, `diskpart`, `shutdown`, `Remove-Item -Recurse -Force`, `Invoke-Expression`/`-enc`, akses kredensial, `git push --force`, `git reset --hard`) selalu **diblokir Zero-Trust**.
- Permintaan sensitif seperti **CAPTCHA / verifikasi manusia, login / 2FA / kata sandi, pembayaran / transaksi finansial, dan penghapusan permanen** selalu **menjeda untuk konfirmasi pengguna**.

## Kemampuan SuperAgent v4–v12

- **Desain Liquid Glass Dynamic Island di Bawah Webcam (`v12`: `electron/agentFloatingWindow.ts`, `src/index.css`, `src/components/CursorAgentPanel.tsx`)**: Jendela kaca transparan memanjang horizontal di tengah atas bawah webcam dengan 3 mode (**ikon ringkas**, **bar horizontal**, **drawer kaca frosted**), *auto-hide* ke ikon saat idle, redup **15% opacity (*click-through*)** saat agen bekerja, telemetri live kursor `(x, y)` / latensi capture / memori, serta banner peringatan popup Windows.
- **Pembaca Popup & Toast Windows, Capture JPEG Kilat & Kursor Tanpa Delay (`v12`: `electron/desktopController.ts`, `electron/cursorAgent.ts`)**: Mendeteksi dialog modal, popup konfirmasi, dan toast Windows via Win32 + UIA (`FindPopupsAndNotices`, `ReadPopupContent`) beserta tombol `[popup-1..N]` yang dapat langsung diklik; menyatukan capture JPEG GDI+, UIA ber-budget 320ms, koordinat kursor live + elemen tersorot, dan popup dalam satu panggilan `observeDesktopFast`; memakai resolusi timer 1ms `winmm.dll` sehingga gerakan kursor terlihat mulus dalam ~15–25ms.
- **Anti-Loop Guard v12 & Kecerdasan Popup-First (`v12`: `electron/agentMemory.ts`, `electron/multiAgentOrchestrator.ts`, `electron/testTimeComputeEngine.ts`)**: Memblokir osilasi ping-pong `A→B→A→B`, dead-click yang tersamar kedipan layar (*flicker*), *wait-loop*, dan klik ke jendela belakang saat dialog modal aktif; verifikasi perubahan state pasca-aksi lebih akurat; serta peningkatan skoring Critic & TTC yang memprioritaskan penanganan popup dan memberi penalti pada koordinat mentah terblokir.
- **Orkestrasi Multi-Agen (`electron/multiAgentOrchestrator.ts`)**: Memecah perintah ke Goal DAG terverifikasi (**Planner**), mengaudit aksi sebelum menyentuh OS (**Critic**), serta menilai progres & menyisipkan jalur pemulihan otomatis bila buntu 3 kali (**Verifier**).
- **Set-of-Mark & Native Browser DOM Bridge (`electron/setOfMark.ts`, `electron/browserDomBridge.ts`)**: Indeks elemen UIA `[M1..Mn]` terurut prioritas fokus dan aksi `dom_action` langsung di WebContents beserta deteksi CAPTCHA otomatis.
- **Arsitektur Kognitif 4-Lapis (`v5–v6`: `reflexRouter.ts`, `semanticActionCache.ts`, `cognitiveEngine.ts`, `metaCognition.ts`)**: **System-0 Reflex Router** (`<50ms` tanpa LLM untuk tugas deterministik), **System-0.5 Semantic Action Cache** (`<15ms` replay terverifikasi), kompresi konteks delta, bandit strategi Bayesian, dan eskalasi dual-model.
- **Self-Healing & Benchmark Simulasi (`v7`: `selfHealingEngine.ts`, `dailyTaskBenchmark.ts`)**: Klasifikasi galat otomatis dengan backoff terbatas, pemulihan elemen UIA *stale*, dan 12 skenario simulasi (`npm run benchmark`).
- **Scorecard Live & Transfer Bundle Skill Antar-PC (`v8`: `skillBundleTransfer.ts`)**: Tombol **Jalankan Benchmark** 1-klik di tab **Evolution**, serta ekspor/impor `.json` (`frameMuse-skill-bundle-v1`, maks 2 MB) dengan redaksi rahasia otomatis dan penggabungan cerdas.
- **Test-Time Compute Extra-High (`v9`: `testTimeComputeEngine.ts`)**: Meningkatkan reliabilitas model ringan (`gemini-3.5-flash-lite`, `gemini-helium`, `gpt-4o-mini`) lewat scaffold 6 tahap, turnamen paralel **Best-of-3**, verifier deterministik 7 kriteria + konsensus, *self-critique refinement*, pilihan effort (`extra_high` / `high` / `balanced`), dan **Model Lock**.
- **Inisiatif Proaktif & Aturan IF→THEN (`v10`: `proactiveInitiativeEngine.ts`, `proactiveScheduler.ts`)**: Pemindaian telemetri lokal (RAM, tumpukan `Downloads`, aplikasi aktif, pola kerja berulang) dengan mode `suggest_first` default, *cooldown* anti-spam, serta penjadwal tugas berkala saat idle.
- **21 Skill Bawaan, 8 Playbook SOP & CapCut Creative Template Mastery (`v11`: `knowledge/01..08*.md`)**: Menambah playbook template kreatif CapCut (rasio 9:16/16:9/1:1, beat sync `Ctrl+B`, keyframe **Graphs**, **Speed Curve + Optical Flow**, transisi Motion Blur + Masking, Adjust/HSL/Vignette, koreksi Auto-Caption + SFX, Klip Placeholder, dan Post as Template) serta 2 resep 1-klik baru.

## Memori dan privasi

Di tab **Memori**, buka **Profil Lokal Muse** untuk mengatur gaya jawaban dan preferensi (dilengkapi tombol izin berbagi profil lokal ke penyedia AI daring). Di **6-Tier MEMORY.md**, Anda bisa mengedit bagian `##` kustom secara langsung, mengajarkan prosedur baru, meninjau fakta, dan menghapus catatan yang keliru—seluruh file `MEMORY.md` non-kosong dan bagian kustom kini dibaca penuh di Windows dan diingat otomatis saat agen bekerja.

- **Di perangkat**, frameMuse menyimpan profil, hasil belajar, playbook kustom, dan jadwal di folder `userData` Electron. Berkas memori tidak terenkripsi. Jangan menyimpan kata sandi, kunci API, atau data sensitif di sana.
- **Saat memakai model daring**, instruksi, tangkapan layar, informasi jendela, dan konteks tugas dapat dikirim ke penyedia AI. Konteks ini bisa mencakup fakta dan prosedur yang pernah dipelajari, isi clipboard, atau hasil perintah PowerShell.

Untuk tugas sensitif, gunakan server model lokal tepercaya yang tidak meneruskan permintaan. Tutup jendela yang tidak diperlukan dan periksa setiap tindakan sebelum menyetujuinya.

## Pengembangan

Gunakan Node.js 22 dan npm di Windows x64. Jalankan kedua perintah ini dari direktori proyek.

```sh
npm ci
npm run electron:dev
```

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Pratinjau antarmuka di browser tanpa kontrol desktop Windows |
| `npm run typecheck` | Periksa tipe TypeScript |
| `npm run build:all` | Kompilasi antarmuka React dan proses Electron |
| `npm run benchmark` | Jalankan 12 skenario benchmark simulasi agen |
| `node --test` | Jalankan seluruh pengujian setelah `npm run build:all` |
| `npm run electron:build:win` | Buat installer dan versi portable di folder `release/` |
