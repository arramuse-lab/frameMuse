# Windows 11 OS & PowerShell Automation Mastery

## Manajemen Berkas & Rapikan Folder Otomatis
- Selalu jalankan inspeksi read-only terlebih dahulu sebelum memindahkan file: `Get-ChildItem "$env:USERPROFILE\Downloads" -File | Group-Object Extension | Select-Object Name,Count | Sort-Object Count -Descending`.
- Kategori standar pengelompokan aman (tanpa menghapus file): `Dokumen` (.pdf, .docx, .xlsx, .pptx, .txt, .md), `Gambar` (.png, .jpg, .jpeg, .webp, .psd, .svg), `Video_Audio` (.mp4, .mkv, .mov, .mp3, .wav), `Arsip` (.zip, .rar, .7z), `Installer` (.exe, .msi).
- Di dialog Save As / Open Windows: tekan `Alt+N` untuk langsung fokus kotak File Name, ketik path absolut lengkap lalu `Enter`; tekan `Alt+D` untuk fokus address bar path.

## Diagnosa Kesehatan PC, RAM, Disk & Jaringan
- Top 10 proses pemakan RAM: `Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name,Id,@{N='RAM_MB';E={[math]::Round($_.WorkingSet64/1MB,1)}},CPU`.
- Cek kapasitas semua drive: `Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter,FileSystemLabel,@{N='Free_GB';E={[math]::Round($_.SizeRemaining/1GB,2)}},@{N='Total_GB';E={[math]::Round($_.Size/1GB,2)}}`.
- Cek IP & adapter aktif: `Get-NetIPAddress -AddressFamily IPv4 | Where-Object {$_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.*'} | Select-Object InterfaceAlias,IPAddress`.
- Jangan pernah mematikan proses inti Windows (`svchost`, `csrss`, `lsass`, `dwm`, `explorer`, `wininit`).

## Window Tiling & Multitasking Cepat
- Gunakan aksi native `window_control` (`snap_left`, `snap_right`, `maximize`, `minimize`, `restore`, `close`) daripada mengklik tombol kecil di title bar.
- Untuk split-screen 2 aplikasi: `launch_app`/`switch_window` App 1 -> `window_control(snap_left)` -> `launch_app`/`switch_window` App 2 -> `window_control(snap_right)`.
- Shortcut global Windows 11: `Win+E` Explorer, `Win+I` Settings, `Win+V` Clipboard History, `Win+Shift+S` Snipping Tool, `Ctrl+Shift+Esc` Task Manager, `Win+Ctrl+D` Virtual Desktop baru.
