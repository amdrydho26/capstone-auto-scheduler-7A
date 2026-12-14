# Modul Perbandingan Jadwal (Otomatis ML + CP-SAT vs Manual Prodi)

Folder ini terpisah dari mesin utama `model-penjadwalan/src/` agar proses evaluasi komparatif tidak mengganggu sistem penjadwalan inti.

## File Input yang Dibandingkan
1. **Jadwal Otomatis (ML + CP-SAT)**: `../output/jadwal_kuliah_optimal.xlsx` (Sheet `Jadwal Keseluruhan`)
2. **Jadwal Manual Prodi**: `../output-prodi/jadwal_prodi_manual.xlsx` (Sheet `Jadwal Keseluruhan`)
3. **Acuan Master Kurikulum & Ruangan**: `../data/Template_Input_Jadwal_Prodi.xlsx`

## Cara Menjalankan
Klik ganda **`run_compare.bat`** atau jalankan lewat terminal di folder `model-penjadwalan/perbandingan/`:

```cmd
run_compare.bat
```

## Output Hasil
File Excel hasil perbandingan (khusus berisi hasil analisis tanpa data input mentah) disimpan di:
`output/hasil_perbandingan_jadwal.xlsx`

Terdiri dari 5 sheet hasil (dengan pembedaan warna kolom Otomatis vs Manual pada sheet perbandingan):
1. **Ringkasan Perbandingan**: KPI Scorecard lintas 4 pilar metrik objektif sepadan (*Kelayakan Operasional* 40%, *Kualitas Akademik* 25%, *Ergonomi Mahasiswa & Dosen* 25%, serta *Pemerataan Ruangan* 10%) beserta **Skor Akhir Keseluruhan (0–100)**. Khusus `HC-01` & beban dosen hanya menghitung sesi **Teori** (Praktikum diampu asisten), dan sesuai aturan Prodi (maksimal **1 MK Pilihan per semester**), sesi MK Pilihan berbeda pada kelas yang sama diizinkan berjalan paralel serta tidak dibandingkan bentroknya antar-MK Pilihan.
2. **Analisis Utilisasi Ruangan**: Perbandingan beban pemakaian 14 ruangan beserta rata-rata, rentang, dan standar deviasi pemerataan.
3. **Analisis Ergonomi & Beban**: Perbandingan beban puncak harian, kejadian hari padat (`>3` sesi), dan *effective idle gap* per kelas serta distribusi hari Senin–Jumat.
4. **Temuan Jadwal Otomatis**: Rincian temuan pada jadwal otomatis (berwarna sesuai jenis/kategori temuan).
5. **Temuan Jadwal Manual**: Rincian temuan pada jadwal manual Prodi (berwarna sesuai jenis/kategori temuan).
