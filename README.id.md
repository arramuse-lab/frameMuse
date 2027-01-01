# frameMuse

[English](README.md) | **Bahasa Indonesia**

**Agen AI untuk Windows yang mengoperasikan aplikasi dengan mouse dan keyboard.** Tulis tugas di panel melayang, pilih jendela target, lalu ikuti langkah agen dari panel yang sama.

> Buka Notepad dan ketik tiga poin agenda rapat. Biarkan dokumen terbuka tanpa menyimpannya.

## Unduh untuk Windows x64

1. Masuk ke GitHub dan buka [Build Windows (.exe)](https://github.com/arramuse-lab/frameMuse/actions/workflows/build-windows.yml?query=branch%3Amain+is%3Asuccess).
2. Pilih build terbaru yang bertanda centang hijau. Di bagian **Artifacts**, klik **frameMuse-windows-x64**.
3. Ekstrak ZIP. Pilih **Setup** untuk memasang aplikasi atau **portable** untuk langsung menjalankannya.

GitHub menyimpan arsip selama 30 hari. Jika arsip kedaluwarsa, Anda bisa [membuat paket sendiri](#pengembangan).

## Jalankan tugas pertama

1. Di tab **API**, pilih Gemini, OpenAI, atau **Ollama / Custom**. Gunakan model yang bisa membaca gambar. Masukkan kunci API jika diperlukan, lalu pilih **Simpan Pengaturan** dan **Uji Koneksi**.
2. Di tab **Perintah**, pilih target jendela/layar lalu tentukan tingkat konfirmasi (**Konfirmasi tiap aksi**, **Auto PS**, atau **Mode Turbo**). Untuk percobaan pertama, aktifkan **Konfirmasi tiap aksi** dan gunakan jendela kosong tanpa data pribadi.
3. Ketik instruksi atau pilih contoh 1-klik di kategori **Harian**, **Coding**, **Desain**, atau **Video**. Tinjau instruksi dan target sebelum menekan **Jalankan Agen** atau `Ctrl+Enter`.

Gunakan **Stop Darurat** (`Ctrl+Shift+Esc`) untuk menghentikan tugas kapan saja, dan `Alt+Shift+M` untuk memanggil panel melayang frameMuse dari aplikasi Windows mana pun. Langkah yang sudah dijalankan tetap berlaku.

| Tugas | Contoh instruksi |
| --- | --- |
| Mengatur ruang kerja | Buka browser di kiri dan Notepad di kanan. |
| Memeriksa berkas | Kelompokkan isi Downloads berdasarkan jenis. Tampilkan rencananya tanpa memindahkan berkas. |
| Meninjau kode | Baca pesan kesalahan di VS Code dan jelaskan penyebabnya tanpa mengubah berkas. |

## Mode Turbo & Auto-Approve

Pengaturan kecepatan dan persetujuan tersedia cepat di tab **Perintah**, langsung pada **banner konfirmasi** saat agen berjalan, serta lengkap di **API → Keamanan & Eksekusi**:

| Pengaturan | Perilaku |
| --- | --- |
| **Mode Turbo** (`turboMode`) | Mempercepat jeda antar-langkah & batch aksi, sekaligus mengaktifkan **Auto PS**, **Auto-Approve konfirmasi rutin**, dan **Mode cepat** tanpa jeda manual. |
| **Auto PS** (`autoApprovePowerShell`) | Menjalankan perintah PowerShell non-destruktif (`run_command`, mis. rapikan/pindah file, `npm`, `ffmpeg`, ZIP) otomatis tanpa dialog izin. Juga tersedia tombol 1-klik **Izinkan & Auto-Approve PS** di banner konfirmasi. |
| **Auto-Approve Konfirmasi Rutin** (`autoApproveConfirmations`) | Melewati dialog konfirmasi rutin (pindah file, build, clipboard, tutup jendela) agar tugas selesai tuntas tanpa terhenti. |
| **Konfirmasi tiap aksi** (`requireApproval`) | Meminta persetujuan manual sebelum setiap aksi klik, ketik, atau perintah dijalankan (otomatis mematikan Mode Turbo). |

**Perlindungan yang tetap aktif (tidak pernah dilewati Mode Turbo):**
- Perintah PowerShell destruktif fatal (`Format-Volume`, `Clear-Disk`, `diskpart`, `shutdown`, `Remove-Item -Recurse -Force`, `Invoke-Expression`/`-enc`, akses kredensial, `git push --force`, `git reset --hard`) selalu **diblokir Zero-Trust**.
- Permintaan sensitif seperti **CAPTCHA / verifikasi manusia, login / 2FA / kata sandi, pembayaran / transaksi finansial, dan penghapusan permanen** selalu **menjeda untuk konfirmasi pengguna**.

## Kemampuan SuperAgent v4

- **Orkestrasi Multi-Agen (`electron/multiAgentOrchestrator.ts`)**: Memecah perintah ke Goal DAG terverifikasi (**Planner**), mengaudit aksi sebelum menyentuh OS (**Critic**), serta menilai progres & menyisipkan jalur pemulihan otomatis bila buntu 3 kali (**Verifier**).
- **Set-of-Mark & Native Browser DOM Bridge (`electron/setOfMark.ts`, `electron/browserDomBridge.ts`)**: Indeks elemen UIA `[M1..Mn]` terurut prioritas fokus dan aksi `dom_action` langsung di WebContents beserta deteksi CAPTCHA otomatis.
- **Mesin Kognitif System-1/System-2 & 7 Playbook SOP (`electron/cognitiveEngine.ts`, `knowledge/*.md`)**: Otomatis memilih mode cepat atau penalaran mendalam sesuai kompleksitas, mengindeks 7 bundel playbook bawaan (Windows/PowerShell, Programming/Git, Figma/UI/UX, Photoshop, Canva, CapCut/FFmpeg, Office) ditambah playbook kustom `.md` di `userData/knowledge/`.
- **Tab Evolusi & Penjadwal Proaktif (`electron/proactiveScheduler.ts`)**: Memantau level evolusi & jumlah shard pengetahuan, mengedit playbook `.md` langsung dari aplikasi, dan menjadwalkan tugas otomatis berkala saat agen sedang idle.

## Memori dan privasi

Di tab **Memori**, buka **Profil Lokal Muse** untuk mengatur gaya jawaban dan preferensi. Di **6-Tier MEMORY.md**, Anda bisa mengajarkan prosedur, meninjau fakta, dan menghapus catatan yang keliru.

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
| `node --test` | Jalankan seluruh pengujian setelah `npm run build:all` |
| `npm run electron:build:win` | Buat installer dan versi portable di folder `release/` |
