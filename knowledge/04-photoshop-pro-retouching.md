# Adobe Photoshop Windows Pro Non-Destructive Playbook

## Aturan Emas Non-Destruktif
- Selalu duplikasi layer Background (`Ctrl+J`) dan ubah menjadi Smart Object (`Convert to Smart Object`) sebelum menerapkan filter, transformasi skala (`Ctrl+T`), atau Camera Raw.
- Gunakan **Layer Mask** (hitam menyembunyikan, putih menampilkan) — JANGAN pernah menghapus piksel secara permanen dengan Eraser Tool.
- Gunakan **Contextual Task Bar** (`Window > Contextual Task Bar`) untuk 1-klik `Select Subject`, `Remove Background`, `Generative Fill`, `Invert Selection`, dan `Feather Mask`.

## Seleksi Halus, Retouching & Color Grading
- Untuk tepi rambut/bulu: klik `Select and Mask`, aktifkan `Refine Hair` dan `Decontaminate Colors`, lalu output sebagai `New Layer with Layer Mask`.
- Koreksi warna non-destruktif: gunakan Adjustment Layer `Curves` (`Ctrl+M`), `Levels` (`Ctrl+L`), `Hue/Saturation` (`Ctrl+U`) lalu pasang Clipping Mask (`Ctrl+Alt+G`) ke layer subjek.
- Untuk grading cepat berkualitas studio: gunakan `Camera Raw Filter` (`Ctrl+Shift+A`) di atas Smart Object agar semua slider tetap dapat diedit ulang kapan saja.

## Shortcut Esensial & Standar Export Web vs Print
- `Ctrl+J` Duplicate, `Ctrl+T` Free Transform, `Ctrl+D` Deselect, `Ctrl+Shift+I` Invert Selection, `Ctrl+]`/`Ctrl+[` geser layer, `Ctrl+Shift+C` Copy Merged, `Ctrl+Alt+I` Image Size, `Ctrl+Alt+C` Canvas Size.
- Jebakan umum: jika tombol tool (`V`, `W`, `B`, `C`, `T`, `Z`) tidak merespons, matikan Caps Lock atau tekan `Ctrl+Enter` / `Escape` untuk keluar dari Type Tool.
- **Standar Export**: Web/Sosmed = 72 PPI, profil warna **sRGB** via `Ctrl+Alt+Shift+W` (Export As: PNG-24 transparan atau JPG 85%); Cetak = 300 PPI, **CMYK**. Selalu simpan file master `.PSD` (`Ctrl+S`).
