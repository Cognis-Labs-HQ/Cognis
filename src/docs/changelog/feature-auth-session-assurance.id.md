# Sesi Login Terverifikasi

**Cabang Fitur:** feature-auth-session-assurance

## Tunda penyelesaian sesi

Wajibkan autentikasi lengkap sebelum aktivasi profil dan penerbitan token biasa. Tolak dengan aman saat penilaian siklus hidup atau TFA gagal, pertahankan penonaktifan administrator yang eksplisit, dan sediakan kode pemulihan saat penyedia bermasalah.

## Uji batas penyelesaian

Tambahkan kontrak pemilik bertahap, konsumsi percobaan atomik, perlindungan penyiapan bersamaan, pesan kesalahan terjemahan, dan pengujian regresi offline milik komponen. Ekstensi login utama berjalan sebelum penilaian; pemanggil login akhir kini memakai `auth:login`.

## Pertahankan kegagalan inisialisasi

Core 0.6.4 mencatat kegagalan bootstrap gateway yang ditemukan secara terpisah dari registrasi yang dapat dijalankan. Auth membedakan ketidakhadiran opsional dan penonaktifan disengaja dari inisialisasi gagal. Auth 2.2.5 dan TFA 1.3.7 memakai kapabilitas akhir setelah semua pemeriksaan kebijakan yang dapat diperluas, dengan pembersihan token milik operasi dan batas siklus hidup nontransaksional yang dijelaskan.

## Pertahankan katalog saat terjemahan gagal

Jika tampilan modul di Marketplace tidak dapat diterjemahkan, entri menampilkan ID modul dan pesan status dalam bahasa pengguna. Browser mencatat modul yang terdampak dan menampilkan katalog. Penyegaran katalog mencoba memuat terjemahan kembali.

## Commit

- [16c520f](https://github.com/Cognis-Labs-HQ/Cognis/commit/16c520fe40b0feebf51fe58f0f3ae080dd44a428)
- [32aa5b9](https://github.com/Cognis-Labs-HQ/Cognis/commit/32aa5b9d708571c0df436924b1ebe45ee8ec690e)
