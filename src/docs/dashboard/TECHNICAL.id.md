# Dasbor

Dasbor tetap mengaktifkan jam digital dan tanggal.

## Antarmuka

Dasbor dipasang di `/dashboard` dan menampilkan kartunya melalui Page Composer.

## Konfigurasi

Page Composer menyimpan pilihan tata letak dengan kunci `dashboard-layout`. Tata letak bawaan berlaku untuk akun yang belum memiliki susunan tersimpan.

## Perilaku

Setiap jam yang terlihat diperbarui sekali per detik menggunakan preferensi zona waktu dan format waktu Anda saat ini. Mengatur ulang kartu atau mengubah ukuran layar mempertahankan satu jam aktif per tampilan. Menyembunyikan jam atau meninggalkan dasbor menghentikan pembaruannya; menampilkannya kembali memulai tampilan baru. Saat riwayat peramban memulihkan dasbor, jam yang terlihat kembali diperbarui bersama halaman.

## Keamanan

Tata letak disimpan untuk akun yang masuk. Akses widget mengikuti izin komponen pemiliknya.

## Referensi

[Dashboard](/dashboard) · [Page Composer](/docs/page-composer)
