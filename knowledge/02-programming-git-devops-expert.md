# Senior Software Engineering, VS Code, Cursor & Git Mastery

## Siklus Debugging Ilmiah (Reproduce -> Isolate -> Fix -> Verify)
- Baca error/stack trace secara utuh dan inspeksi file tepat di baris error memakai `run_command` (`Get-Content` / `Select-String`) atau `Ctrl+P` + `Ctrl+G` di VS Code/Cursor.
- Cek akar penyebab umum: null/undefined, mismatch tipe TypeScript, import path relatif vs ESM/CJS, race condition async, port terpakai, atau env var kosong.
- Setelah memperbaiki, WAJIB verifikasi deterministik (typecheck, lint, unit test, build) hingga exit code 0 sebelum menyatakan tugas selesai.

## Navigasi & Refactoring Kilat VS Code / Cursor
- `Ctrl+P` Quick Open File, `Ctrl+Shift+P` Command Palette, `Ctrl+Shift+F` Global Search, `Ctrl+\`` Toggle Terminal, `Ctrl+B` Toggle Sidebar, `Ctrl+\` Split Editor.
- `F12` Go to Definition, `Shift+F12` Find All References, `F2` AST-Safe Rename lintas file, `Ctrl+.` Quick Fix / Auto-Import, `Ctrl+D` Multi-Cursor Select Next Match.
- Pastikan tidak ada file unsaved (tekan `Ctrl+K S` Save All) sebelum menjalankan build/test.

## Keamanan & Alur Kerja Git Profesional
- Inspeksi aman (read-only): `git status -sb`, `git diff --stat`, `git log --oneline -n 10`, `git branch -a`.
- DILARANG KERAS menjalankan `git push --force`, `git reset --hard`, atau `git clean -fd` secara otonom tanpa konfirmasi eksplisit pengguna.
- Pastikan file `.env`, token, API key, dan folder `node_modules`/`dist` tidak ikut ter-commit.

## API, Node, Python & Docker Diagnostics
- Cek versi runtime aman: `node -v`, `npm -v`, `python --version`, `where.exe git node python docker`.
- Cek port aktif saat dev server gagal start: `Get-NetTCPConnection -State Listen | Select-Object LocalPort,OwningProcess`.
