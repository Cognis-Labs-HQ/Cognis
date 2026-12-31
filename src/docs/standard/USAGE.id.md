# Penggunaan

Buat atau perbarui paket dokumentasi dan periksa susunan wajibnya sebelum mengirim perubahan.

## Prasyarat

Tentukan komponen pemilik atau topik inti dan verifikasi tindakan yang didukung pada implementasinya. Siapkan empat bahasa: `en`, `de`, `id`, dan `ja`.

## Contoh

Salin tiga templat peran untuk setiap bahasa dari `.github/documentation/` ke direktori `docs/` milik komponen. Untuk topik inti, gunakan direktori topik di bawah `src/docs/` dan ubah nama setiap templat README menjadi INFO. Pertahankan nama dasar huruf besar serta sufiks bahasa. Ganti semua petunjuk dengan informasi akurat; pertahankan judul persis dari [matriks susunan](/docs/standard/technical).

Deklarasikan jalur README, USAGE, dan TECHNICAL bahasa Inggris dalam manifes komponen. Topik inti ditemukan berdasarkan direktori dan tidak memerlukan manifes tersendiri. Jalankan perintah berikut dari akar repositori:

Untuk topik yang sudah ada, periksa ketiga dokumen bersama-sama dan temukan rute, tipe ekspor, registrasi kapabilitas, serta pengujian pemilik dengan `rg`. Perbarui bagian yang ada alih-alih menambahkan catatan rilis. Tanda tangan API dan contoh integrasi berada di referensi teknis, sedangkan alur kerja pengguna/operator berada di penggunaan. Tinjau perubahan yang sama di keempat bahasa dan tautkan kontrak bersama ke pemiliknya. Gunakan Git diff untuk mendeteksi perubahan yang tidak disengaja. Jalankan pemeriksaan terfokus terlebih dahulu, kemudian pemeriksaan dokumentasi lengkap sebelum membuat atau memperbarui pull request. Untuk perubahan sumber, tambahkan berkas baru ke indeks Git dan jalankan `npm run check:comments -- --base <PR-base>` dengan cabang atau SHA tujuan sebenarnya.

```sh
npm run check:docs
node --experimental-vm-modules --import tsx --test src/tooling/tests/documentation/*.test.js
```

## Hasil yang Diharapkan

Perintah dokumentasi melaporkan `Component documentation bundles and requested branch comparison are valid.` Pengujian memeriksa seluruh paket yang dikirim dan menolak susunan yang diubah. Matriks judul standar terlokalisasi wajib cocok dengan skema validasi.

## Pemecahan Masalah

Untuk `Required H2 order`, pulihkan judul dan urutan yang tepat sesuai peran serta bahasa. Untuk `Empty section` atau `Missing introductory paragraph`, tulis teks spesifik komponen yang terlihat; komentar tidak dihitung sebagai isi. Tutup pagar kode dengan karakter yang sama dan panjang yang cukup. Pindahkan kode dan spesifikasi endpoint dari Info. Jika pemeriksaan tautan gagal, perbaiki sumber atau tujuannya tanpa menghapus referensi yang berguna.
