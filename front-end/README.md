# Frontend React SIPMA

Jalankan `../run.bat` untuk menyalakan portal dan FastAPI bersama-sama. Untuk pengembangan dengan API yang sudah berjalan, jalankan dari folder ini:

```powershell
npm ci
npm run dev
```

Vite meneruskan `/api` ke `http://127.0.0.1:8000`. Gunakan `SRI_API_ORIGIN` jika API berjalan di port lain. Jika `dist/` dihosting tanpa Vite, web server juga perlu meneruskan `/api` ke FastAPI agar portal, ekspor Excel, dan ekspor PDF tetap berfungsi.

`src/views/` berisi komponen JSX. React mengelola pemilihan workspace, navigasi, dan top bar. `src/portalController.js` membawa logika penjadwalan lama dan mengelola area dinamis seperti tabel, formulir, dan hasil optimasi.

`src/green-deck.css` menerapkan `../green-deck-DESIGN.md` pada tampilan layar. Tema gelap adalah bawaan; pilihan tema terang tetap disimpan di browser. Font DM Sans dan JetBrains Mono disajikan secara lokal. Lembar cetak resmi tetap memakai aturan cetak di `src/campus.css`.

```powershell
npm run lint
npm run build
```