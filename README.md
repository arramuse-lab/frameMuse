# frameMuse

**Agen AI untuk Windows yang mengoperasikan aplikasi dengan mouse dan keyboard.** Tulis tugas di panel melayang, pilih jendela target, lalu ikuti langkah agen dari panel yang sama.

> Buka Notepad dan ketik tiga poin agenda rapat. Biarkan dokumen terbuka tanpa menyimpannya.

## Unduh untuk Windows x64

1. Masuk ke GitHub dan buka [Build Windows (.exe)](https://github.com/arramuse-lab/frameMuse/actions/workflows/build-windows.yml?query=branch%3Amain+is%3Asuccess).
2. Pilih build terbaru yang bertanda centang hijau. Di bagian **Artifacts**, klik **frameMuse-windows-x64**.
3. Ekstrak ZIP. Pilih **Setup** untuk memasang aplikasi atau **portable** untuk langsung menjalankannya.

GitHub menyimpan arsip selama 30 hari. Jika arsip kedaluwarsa, Anda bisa [membuat paket sendiri](#pengembangan).

## Jalankan tugas pertama

1. Di tab **API**, pilih Gemini, OpenAI, atau **Ollama / Custom**. Gunakan model yang bisa membaca gambar. Masukkan kunci API jika diperlukan, lalu pilih **Simpan Pengaturan** dan **Uji Koneksi**.
2. Di tab **Perintah**, pilih target dan aktifkan **Konfirmasi tiap klik/aksi**. Untuk percobaan pertama, gunakan jendela kosong tanpa data pribadi.
3. Ketik instruksi atau pilih contoh di **Harian**, **Coding**, **Desain**, atau **Video**. Tinjau instruksi dan target sebelum menekan **Jalankan Agen** atau `Ctrl+Enter`.

Gunakan **Stop Darurat** untuk menghentikan tugas. Langkah yang sudah dijalankan tetap berlaku.

| Tugas | Contoh instruksi |
| --- | --- |
| Mengatur ruang kerja | Buka browser di kiri dan Notepad di kanan. |
| Memeriksa berkas | Kelompokkan isi Downloads berdasarkan jenis. Tampilkan rencananya tanpa memindahkan berkas. |
| Meninjau kode | Baca pesan kesalahan di VS Code dan jelaskan penyebabnya tanpa mengubah berkas. |

## Memori dan privasi

Di tab **Memori**, buka **Profil Lokal Muse** untuk mengatur gaya jawaban dan preferensi. Di **6-Tier MEMORY.md**, Anda bisa mengajarkan prosedur, meninjau fakta, dan menghapus catatan yang keliru.

- **Di perangkat**, frameMuse menyimpan profil dan hasil belajar di folder `userData` Electron. Berkas memori tidak terenkripsi. Jangan menyimpan kata sandi, kunci API, atau data sensitif di sana.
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
| `node --test` | Jalankan pengujian setelah `npm run build:all` |
| `npm run electron:build:win` | Buat installer dan versi portable di folder `release/` |
