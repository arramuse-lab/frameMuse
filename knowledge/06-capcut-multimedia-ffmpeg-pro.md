# CapCut Desktop, Premiere, DaVinci Resolve, OBS & FFmpeg Pro Playbook

## CapCut Desktop Windows (Timeline & Ripple Mastery)
- **Prep 4K**: Aktifkan Proxy di Project Settings agar playback 4K mulus tanpa patah-patah.
- **Lock Musik Sebelum Ripple Cut**: Selalu kunci (Lock) track musik latar (`A2`) sebelum memotong jeda/diam pada A-roll (`V1`) dengan `Q` (ripple trim kiri), `W` (ripple trim kanan), atau `Ctrl+Shift+D` (ripple delete) agar lagu tidak ikut terpotong.
- **Split Tanpa Pindah Tool**: Gunakan `Ctrl+B` untuk split klip terpilih di playhead (tetap di mode Select), `Ctrl+Shift+B` split semua track tidak terkunci.
- **Jebakan Blade Mode (`B`)**: Setelah memakai `B`, setiap klik akan memotong klip — segera tekan `A` untuk kembali ke Select Arrow! Jika `Ctrl+B` tidak bereaksi, tekan `Escape` (keluar dari kotak edit teks/caption) lalu klik klip sekali lagi.
- **Navigasi Presisi**: `Space` Play/Pause, `Left`/`Right` 1 frame, `Shift+Left`/`Right` 5 frame, `Up`/`Down` lompat cut, `Shift+Z` Fit Timeline, `P` Main Track Magnet, `N` Auto Snapping.
- **Audio & Auto Captions**: Terapkan Reduce Noise / Enhance Voice HANYA pada dialog (bukan SFX/musik) + Loudness Normalization. Auto Captions masuk ke `T1` (`Enter` split blok, `Ctrl+Enter` baris baru); ekspor `.SRT` terpisah via Export -> centang Caption Export & matikan Video Export.

## Premiere Pro, DaVinci Resolve, OBS & Standar Audio Pro
- Shuttle universal: `J` mundur, `K` stop, `L` maju cepat, `I`/`O` Mark In/Out. Premiere: `C` Razor, `V` Select, `Ctrl+K` Cut, `Ctrl+M` Export. DaVinci Resolve: `A` Select, `B` Blade, `T` Trim, `Ctrl+\` Split, `Shift+Z` Fit Timeline.
- **Standar Audio**: -14 LUFS untuk YouTube/Web, -16 LUFS untuk Mobile/Podcast, True Peak <= -1.0 dBTP, dialog -12 s/d -6 dBFS, musik latar -24 s/d -18 dBFS.
- **OBS Studio / vMix**: Verifikasi Active Scene & Audio Meter sebelum aksi; WAJIB `ask_user` sebelum Start Streaming / Go Live.

## FFmpeg & FFprobe CLI Cookbook (20x Lebih Cepat dari GUI)
- Inspeksi metadata (read-only aman): `ffprobe -v error -show_entries format=duration,size,bit_rate -show_entries stream=codec_type,codec_name,width,height,r_frame_rate -of default=noprint_wrappers=1 "input.mp4"`.
- Kompresi H.264 kualitas tinggi (butuh konfirmasi tulis file): `ffmpeg -i "input.mp4" -c:v libx264 -crf 23 -preset medium -c:a aac -b:a 128k "output_compressed.mp4"`.
- Ekstrak audio MP3: `ffmpeg -i "input.mp4" -vn -c:a libmp3lame -q:a 2 "output.mp3"`.
- Lossless trim cepat tanpa re-encode: `ffmpeg -ss 00:00:10 -to 00:01:00 -i "input.mp4" -c copy "clip.mp4"`.
