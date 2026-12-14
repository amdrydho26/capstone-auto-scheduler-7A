# SIPMA — Sistem Informasi Penjadwalan Mata Kuliah Akademik

Sistem penjadwalan otomatis Program Studi Sistem dan Teknologi Informasi (STI) berbasis **Machine Learning (Semantic Clustering & NLP Lab Affinity)** dan **Google OR-Tools CP-SAT Solver**.

## Menjalankan SIPMA di Windows

Klik dua kali `run.bat` atau jalankan dari terminal. Launcher memasang dependensi React jika belum ada, menjalankan Vite di `http://localhost:5173` dan FastAPI di `http://127.0.0.1:8000`, lalu membuka portal ketika keduanya siap. Tekan **Ctrl+C** untuk menghentikan server.

Prasyarat: Node.js 20.19+ (seri 20) atau 22.12+ beserta npm, dan Python 3.11+ beserta pip. Jika `back-end/api/venv` atau `front-end/node_modules` belum ada (misalnya saat dipindahkan ke laptop lain), `run.bat` akan membuatnya otomatis. Jika port 5173 atau 8000 masih dipakai launcher lama, hentikan launcher tersebut sebelum menjalankan kembali `run.bat`.

- `front-end/`: aplikasi React. Permintaan `/api` diteruskan ke FastAPI oleh Vite.
- `back-end/`: launcher dan solver Excel mandiri.
- `back-end/api/`: API FastAPI, virtual environment Python (`venv`), dan database lokal (`scheduler.db`). Jika ingin memakai API di lokasi lain, atur `SRI_API_DIR` ke path lengkap folder API.
- `frontend/`: sumber statis lama, tidak dijalankan oleh launcher.

Workspace dan preferensi disimpan oleh browser per alamat. Untuk menggunakan kembali workspace lama, buka portal dengan host dan port yang sama seperti sebelumnya.

Pada **Buat Jadwal → Generate**, pilih batas waktu pencarian CP-SAT (1–300 detik). Hitung mundur dimulai setelah model siap, dan log pencarian tampil di terminal. Hasil hanya disimpan jika solver mengembalikan `OPTIMAL` atau `FEASIBLE`. Dashboard menampilkan percobaan terakhir dan membedakan metrik arsip workbook dari hasil workspace aktif.

SIPMA mengimpor kelima sheet `Template_Input_Jadwal_Prodi.xlsx` ke database lokal sekali dan menambahkan workspace **Jadwal Prodi (Template Excel)** ke daftar workspace di browser. Buka **Buat Jadwal → Generate** untuk menjadwalkan 164 penugasan. Teori dan praktikum dijadwalkan sebagai sesi terpisah; sesi praktikum wajib menggunakan lab. **Ringkasan Hasil** memisahkan hasil workspace aktif dari arsip workbook model Excel mandiri.

Impor penugasan memakai katalog acuan, bukan penugasan workspace lain. Untuk semester yang tercakup di template, data Excel menggantikan acuan lama di dialog impor. Hapus workspace untuk menghapus input lokal dan hasil optimasi yang tercatat sebagai miliknya. Katalog acuan dan data lama yang tidak memiliki penanda kepemilikan tetap disimpan.

---

## 1. Satu-Satunya File Input Prodi

Prodi **TIDAK PERLU** lagi menyiapkan file CSV yang terpisah-pisah. Seluruh data perkuliahan, kurikulum, dosen, ruangan, dan kendala khusus terangkum dalam **1 file Master Excel**:

📁 **`back-end/data/Template_Input_Jadwal_Prodi.xlsx`**

Di dalam file Excel tersebut terdapat 5 sheet:
1. **`1. Penugasan Semester`** *(Satu-satunya sheet yang diedit prodi tiap semester baru - Hanya 5 kolom dasar!)*:
   - `Kode MK`, `Nama Mata Kuliah`, `Semester`, `Kelas`, `Dosen Pengampu`.
2. **`2. Master Kurikulum MK`** *(Data acuan 38 mata kuliah aktif semester ganjil)*:
   - `Kode MK`, `Nama Mata Kuliah`, `Nama Inggris`, `SKS Teori`, `SKS Praktikum`, `Total SKS`, `Tipe MK` (Wajib/Pilihan), `Kategori Kurikulum` (`MKWU`/`MKWK`/`MKPS`/`MK Pilihan`), `Rumpun Peminatan` (*Artificial Intelligence*, *Network, Communication & Security*, *Platform-based Development*, *Inti Prodi*, *Umum & Keislaman*), `Prasyarat`.
3. **`3. Dosen Berhalangan`** *(Aturan waktu dosen berhalangan mengajar - Hard Constraint HC-09)*:
   - `Nama Lengkap Dosen`, `Hari Berhalangan`, `Jam Mulai`, `Jam Selesai`, `Keterangan`.
4. **`4. Master Ruangan & Lab`** *(Daftar 9 kelas teori dan 5 lab komputer)*:
   - `Kode Ruangan`, `Gedung`, `Kategori Ruangan`.
5. **`5. Blokir Ruang Bersama`** *(Jadwal ruangan yang dipakai prodi lain / Shared Rooms)*:
   - `Kode Ruangan`, `Hari`, `Jam Mulai`, `Jam Selesai`, `Keterangan`.

---

## 2. Cara Kerja Cerdas Sistem

* **Auto-Split Teori & Praktikum**: Prodi cukup menginput 164 rombel kelas. Sistem otomatis melipatgandakan mata kuliah yang memiliki praktikum menjadi 256 sesi.
* **Penentuan Lab Otomatis Berbasis Bilingual & Rumpun**: Model NLP menganalisis nama mata kuliah (Indonesia & Inggris) serta rumpun peminatan Kurikulum 2025 untuk menempatkan praktikum ke laboratorium spesialisasi yang seimbang (*AI Lab*, *Network Lab*, *Mobile Lab*, *Computer System Lab*, *Basic Lab*).
* **Semantic Clustering MK Pilihan (`SC-08`)**: Klasterisasi TF-IDF bilingual + rumpun peminatan mengelompokkan MK pilihan menjadi 3 peminatan resmi dengan *Silhouette Score* tinggi guna menghindari bentrok antar MK pilihan serumpun lintas kelas.
* **Prioritas MK Wajib (`SC-03`, `SC-06`) & Anti-Bentrok Prasyarat (`SC-05`)**: Mata kuliah wajib (`MKWU`/`MKWK`/`MKPS`) diprioritaskan keluar dari slot kurang ideal (Jumat siang / sesi akhir), dan pasangan MK berprasyarat lintas semester (`1↔3`, `3↔5`) pada rombel sejajar dijaga agar tidak bentrok bagi mahasiswa mengulang.
* **Hard Constraint Kepatuhan Dosen (`HC-09`)**: Dosen yang berhalangan di hari/jam tertentu dijamin 100% tidak akan dijadwalkan di waktu tersebut.

---

## 3. Cara Menjalankan Eksekusi di Terminal

```powershell
& "code/backend/venv/Scripts/python" "model-penjadwalan/back-end/run_scheduler.py"
```

---

## 4. Hasil Luaran Jadwal

Hasil jadwal otomatis disimpan dalam format Excel profesional di:
📁 **`model-penjadwalan/back-end/output/jadwal_kuliah_optimal.xlsx`**
(Terdiri dari sheet: *Jadwal Keseluruhan*, *Jadwal per Kelas*, *Jadwal per Ruangan*, dan *Ringkasan & Metrik Zero-Conflict*).
