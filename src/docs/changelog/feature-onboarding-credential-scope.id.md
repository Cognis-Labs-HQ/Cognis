# Pendaftaran Terbatas

**Cabang Fitur:** feature-onboarding-credential-scope

## Onboarding Terbatas

Pendaftaran memakai otoritas Auth berbatas waktu untuk operasi akun sendiri yang dideklarasikan, bukan sesi biasa. Notify tetap terbatas pada akun baru; login normal tetap menegakkan TFA.

## Penyelesaian Eksplisit

Penyelesaian, pembatalan, dan login normal mencabut otoritas onboarding. Kegagalan masa berlaku dan penyimpanan menolak akses selanjutnya; efek eksternal yang selesai tidak dapat dibatalkan secara atomik.

## Migrasi Ekstensi

Ekstensi penyelesaian memakai operasi yang dideklarasikan. Koordinasikan rilis dengan Terms of Service 1.6.13 dan pertahankan persetujuan nyata serta pemeriksaan versi dokumen.

Pendaftaran menolak pengiriman jika penangan penyelesaian, deklarasi, atau kolom formulir wajib tidak tersedia. Deklarasi operasi disimpan sebelum panggilan ekstensi, dan meninggalkan verifikasi menutup popup serta mencabut kredensial.

## Jalankan Onboarding pada Tahap Auth

Auth 2.2.20 menjalankan operasi onboarding terdaftar melalui alur otorisasi dan eksekusi. Kegagalan memakai ID peristiwa yang stabil.

## Selaraskan Versi Komponen

Messages 2.7.59 mencatat penataan ulang otorisasi ruang. Call memakai batas versi teruji yang diperbarui, dan API Server 0.13.46 mencatat perubahan penanganan permintaan penyedia.

## Bagikan Pesan lewat Tautan

Buat tautan publik ke pesan yang Anda tulis. Salinan ruang memerlukan persetujuan dari anggota aktif lain dan penulis pesan yang disertakan. Pengunjung dapat membuka tautan dengan atau tanpa akun Cognis.

## Komit

- [2ca3f67](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ca3f67183c56d0f93b9352c81e1ed9c4778b87b)
- [8170ba5](https://github.com/Cognis-Labs-HQ/Cognis/commit/8170ba5bc13dbef690068a13cfacad6522f62721)
- [06ec151](https://github.com/Cognis-Labs-HQ/Cognis/commit/06ec151368b8e0808fdf4ded19c3f1999476a7d7)
- [7414260](https://github.com/Cognis-Labs-HQ/Cognis/commit/7414260f7348c9af0cd64155cddaea6b3ccb8bb2)
- [bb3b9a4](https://github.com/Cognis-Labs-HQ/Cognis/commit/bb3b9a4f687838e5ea0dccd990be61624622ccd6)
