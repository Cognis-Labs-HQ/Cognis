# Pertahankan Pilihan Teks Pesan

**Cabang Fitur:** feature-message-selection-recovered

## Teks Tetap Terpilih Saat Percakapan Diperbarui

Teks yang Anda pilih tetap disorot saat pesan baru masuk atau saat reaksi dan foto profil berubah. Anda dapat memilih teks dari beberapa pesan sekaligus. Jika seseorang mengedit atau menghapus teks yang dipilih, peramban menentukan bagian yang tetap terpilih.

## Posisi Baca Tetap Terjaga

Pilih **Muat lebih awal** untuk membaca pesan lama tanpa kehilangan posisi baca. Jika banyak pesan masuk di antara dua pembaruan, aplikasi memuat pesan yang terlewat sebelum menampilkan pesan terbaru. Saat Anda berada di dekat akhir percakapan, tampilan otomatis bergulir ke pesan baru.

## Reaksi yang Dikonfirmasi Tetap Terlihat

Jika pembaruan gagal, reaksi yang sudah dikonfirmasi tetap terlihat dan teks tetap terpilih. Pembaruan yang terlambat tidak akan membuat pesan yang sudah terkirim kembali berstatus tertunda.

## Konsistensi Reaksi dan Dokumentasi

Tampilan reaksi memakai implementasi agregasi dan perenderan bersama sehingga varian emoji duplikat dan nama pemberi reaksi ditangani secara konsisten. Dokumentasi Pesan memisahkan prosedur pengguna dari kontrak referensi pengembang. Panduan dan pemeriksaan repositori menegakkan spesifikasi ringkas dan terkini, judul bagian yang unik, serta larangan komentar penjelas baru dalam kode.

## Contoh tinjauan pengelola

Contoh tinjauan pengelola dengan tautan sumber melengkapi petunjuk ringkas, termasuk penggunaan ulang, integritas pengujian, siklus hidup dan kepemilikan CLI.

## Kepatuhan lanjutan dan identitas pembaca

Pertahankan aturan kontribusi lain yang dapat diterapkan; uji pengecualian komentar sesuai bahasa dan diagnostik peran dokumentasi. Muat ulang avatar pembaca yang berubah tanpa mengganti pesan atau avatar lain yang tidak berubah.

## Pemeriksaan peran dokumentasi yang akurat

Kelanjutan daftar tetap berupa prosa; contoh kode dalam daftar mengikuti aturan peran pembaca yang sama seperti contoh tingkat atas.

## Kontrak dependensi modul eksternal

Bedakan bidang dependensi inti, eksternal wajib, eksternal opsional, dan kemampuan; konsumen penyedia opsional tetap dapat digunakan tanpanya.

## Panduan pengembangan dan cakupan browser

Pertahankan persyaratan kepemilikan, siklus hidup panduan, isolasi permintaan, dan pemeliharaan panduan UI dalam petunjuk kontributor dan spesifikasi pengembang. Pengujian browser memverifikasi penggantian avatar pembaca dan pemeliharaan seleksi dalam pembaruan langsung.

## Jalur sumber berdasarkan subjek

Modul utas dan modul reaksi yang dapat digunakan kembali dikelompokkan dalam direktori subjeknya. Semua pemanggil, fixture browser, dan referensi teknis memakai jalur yang sama. Petunjuk kontributor mewajibkan direktori subjek, bukan prefiks nama file berulang.

## Panduan kontributor terperinci yang lengkap

Pulihkan persyaratan substantif, contoh penerimaan, dan preseden tinjauan pengelola asli sebagai panduan wajib berdasarkan subjek. Petunjuk awal kanonis menautkan setiap panduan dan mempertahankan batas pemuatan yang ada. Antarmuka dan aturan dokumentasi terkini menggantikan jalur serta persyaratan komentar yang sudah usang; panduan terperinci tetap dapat ditemukan sebelum perubahan.

## Batas validasi panduan

Validasi tautan panduan kontributor wajib sebagai jalur repositori, dengan deklarasi pada petunjuk awal sebagai daftar otoritatif. Dokumen produk terbit tetap memerlukan varian bahasa dan URL dokumentasi yang dapat dibaca.

## Komit

- [824a144](https://github.com/Cognis-Labs-HQ/Cognis/commit/824a14447cc7203615fb313d9e6c815f9922f32f)
- [6c1d286](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c1d2860cb1025cdc1e86044e25bfc2e2923ff94)
- [1598e28](https://github.com/Cognis-Labs-HQ/Cognis/commit/1598e287716926b5be1c51322ba4d867efc062cd)
- [b6e4419](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6e44191aa50ca039d5605b355eaa52bb18c9f8b)
- [36f4153](https://github.com/Cognis-Labs-HQ/Cognis/commit/36f41533dcfe199ffb988facbc4c61d74ad77177)
- [e3e303c](https://github.com/Cognis-Labs-HQ/Cognis/commit/e3e303cd71a6f1d55c1f9313e5f5b7d20a717089)
- [9fc6260](https://github.com/Cognis-Labs-HQ/Cognis/commit/9fc62600da1b0e0d94292cbe247af98b1f5a2a72)
- [862a187](https://github.com/Cognis-Labs-HQ/Cognis/commit/862a1879aa1e38f3488d97e64ec1e1dbcdd30169)
- [13a985c](https://github.com/Cognis-Labs-HQ/Cognis/commit/13a985cdb125273849ae191b14de0825fc7cf948)
- [76692ae](https://github.com/Cognis-Labs-HQ/Cognis/commit/76692ae8f8d01c009f5f0a328ba822bb464f7364)

- [0890b25](https://github.com/Cognis-Labs-HQ/Cognis/commit/0890b2571aec776413e34f165ef90a5f562eb435)
- [df2bf1c](https://github.com/Cognis-Labs-HQ/Cognis/commit/df2bf1c40feb6dcbf438f61d12521bd261edf232)
- [5e3090c](https://github.com/Cognis-Labs-HQ/Cognis/commit/5e3090c340f588eadfe86a78b10c1c31cfd72d3d)
- [9f895d2](https://github.com/Cognis-Labs-HQ/Cognis/commit/9f895d2da721c2809b5f050b4ba06fd8c24ac0a4)
- [78b8e2b](https://github.com/Cognis-Labs-HQ/Cognis/commit/78b8e2be2701352975fd82b4a4d2e292718581fe)
- [004a583](https://github.com/Cognis-Labs-HQ/Cognis/commit/004a5838c5294ccd98014aa1177658baededeba7)
