Lakukan Perbaikan dan Penyempurnaan berikut:



1. Halaman Buat Jadwal

   * Pada kartu daftar data tambah sedikit jarak antara title dan teks counter
   * Pada kartu input bagian Generate Buat bagian tombol "Jalankan Optimasi" berada dibawah kartu seolah jadi footer seperti tombol tambah data pada 5 bagian lainnya, kemudian content kartu ini tampilkan pemilih angka batas waktu solver dan ketika proses solving berlangsung angka ini akan hitung mundur sampai solving selesai atau batas waktu tercapai. Buat gaya angka ini seperti stopwatch atau timer yang agak besar pada kartu tersebut. Ketika proses solving selesai ganti tampilan angka tadi dengan status solving misal optimal, feasible, dan lain-lain.
   * Masih pada bagian generate kartu "Ringkasan Input Optimasi" pada content bagi menjadi 2 section. Section 1 buat kecil saja yang menampilkan kartu satu baris saja berisi counter dari mata kuliah, ruangan, penugasan, blokir ruangan, dan dosen berhalangan, dan section 2 yang besar berisi seolah ada terminal untuk menampilkan status solver google or-tools secara realtime selama proses solving berlangsung.
   * Tambahkan fitur clear input berupa button dengan aspek rasio 1:1 berisi ikon clear yang sejajar secara horizontal dengan tombol tambah data, jadi tombol tambah data panjang dan tombol clear petak 1:1 saja aspek rasionya. Buat gaya tombol "Tambah Penugasan" dan tombol "Tambah Dosen" serta tombol "Simpan Perubahan" dan tombol "Batal Edit" gayanya sama dengan tombol tadi yaitu sejajar horizontal dan tombol tambah data yang mengambil bagian terbesar.
   * Jika user menghapus data tampilkan pop up konfirmasi apakah yakin ingin menghapus.
   * Pada kartu daftar data tambahkan fitur multi select. Buat satu button kecil disebelah title kartu ini untuk mengaktifkan multi select. Saat multi select aktif hilangkan title kartu ini (filter dan serach tetap) dan ganti dengan beberapa opsi yaitu batal select, select all (pada data yang tampil saja misal user sedang melakukan filter), dan hapus selected data.
   * Untuk input data tipe mk dan kategori ruangan itu langsung tampilkan jenis input radio saja jangan dropdown input. Sesuaikan juga gayanya agar seragam dan konsisten, jadi gaya radinya itu kartu terpilih.
   * Sembunyikan scroll bar pada kartu daftar data.
   * Tambahkan ikon untuk teks "Belum ada input manual. Gunakan form atau buka Impor Mata Kuliah." dan empty state lainnya dan letakkan ditengah secara vertikal dan horizontal.
   * Pada modal Import penugasan buat ketiga input filter dan cari lebih kecil lagi sehingga muat satu baris saja.
   * Pada bagian input nama dosen berhalangan, nama yang bisa dipilih adalah nama dosen yang ada pada penugasan workspace ini saja, jadi bukan semua nama dosen pada database.
2. Hasil Jadwal

   * Pada pilihan tampilan daftar atau kotak, buat menjadi: Ketika aktif muncul ikon dan teks tetapi ketika nonaktif muncul ikon.
   * Tambahkan jarak atau gap antara pilihan tampilan dan tombol ekspor.
   * Buat warna tombol ekspor menjadi hijau.
   * Ganti jenis input tipe sesi menjadi jenis input kartu radio.
   * Ubah format ekspor menjadi: Title (warna hijau) "UNIVERSITAS ISLAM RIAU <br> FAKULTAS TEKNIK" <br> "" PROGRAM STUDI TEKNIK INFORMATIKA. Content atau tabel (warna hitam) urutan kolom Hari, Jam, Jenis Pertemuan, Matakuliah, Kelas, Ruangan, Dosen; Contoh isi data: Senin, 07:00 - 08:40, Teori - 2 SKS, STI2543183 - ALGORITMA DAN PEMROGRAMAN II, 3B, 3A.1.08 - TEKNIK A, DWI FIQRI QURNIAWAN, S.T., M.Sc;
3. Ringkasan Hasil

   * Tampilkan semua data pada file "back-end\\output\\jadwal\_kuliah\_optimal.xlsx" sheet "Ringkasan \& Metrik". Kelompokan menjadi beberapa bagian agar lebih rapi. Tampilkan selengkap dan se-informatif mungkin tetapi tetap rapi dan mudah dibaca. Berikan visualisasi pada semua data yang mendukung dan perlu, visualisasinya beragam sesuai jenis datanya.
4. Dashboard

   * Bagi menjadi 3 section/bagian:

     * Section pertama berisi informasi workspace seperti nama, Jenis, tahun akademik, dan tanggal di buat.
     * Section kedua berisi timeline mulai dari 1 sampai 6, jika suatu langkah sudah dilakukan maka warnanya hijau sampai langkah tersebut.
     * Section ketiga berisi status solver, durasi solving, tanggal solving. Buat teks belum pernah dilakukan solving jika memang belum pernah diakukan solving
     * Section keempat berisi beberapa Visualisasi seperti Silhouette Score, Persentase Ketercapaian, Kesesuaian Lab, dan Prioritas MK wajib diluar jumat siang.
5. Pilih Workspace

   * Tampilkan konfirmasi hapus workspace dalam bentuk pop up. User harus mengetikkan nama workspace untuk konfirmasi hapus dan beri peringatan smeua data yang di inputkan pada workspace akan ikut terhapus juga.
   * Buat Modal "Buat Workspace" form input menjadi 3 baris saja. Baris pertama Nama workspace, Kedua Jenis workspace (Buat pilihan radio saja), dan ketiga Tahun Akademik.
6. Sidebar

   * Buat Tombol Keluar dan Tombol mode gelap/terang sejajar secara horizontal atau satu baris dengan ukuran tombol keluar yang diperlebar dan tombol mode tetap. Berikan Pembatas dan informasi workspace. Berikan pembatas lagi lalu diatasnya merupakan area notifikasi atau alert, jadi semua notifikasi dari sistem muncul disini dengan lebar sesuai dengan lebar sidebar atau seperti kartu aktif sidebar ukurannya tetapi letakkan dia dibawah dan diatas informasi workspace.

