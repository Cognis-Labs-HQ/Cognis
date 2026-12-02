# Pendaftaran Terbatas

**Cabang Fitur:** feature-onboarding-credential-scope

## Onboarding Terbatas

Pendaftaran memakai otoritas Auth berbatas waktu untuk operasi akun sendiri yang dideklarasikan, bukan sesi biasa. Verifikasi email tetap terbatas pada akun baru; login normal tetap menegakkan TFA.

## Penyelesaian Eksplisit

Penyelesaian, pembatalan, dan login normal mencabut otoritas onboarding. Kegagalan masa berlaku dan penyimpanan menolak akses selanjutnya; efek eksternal yang selesai tidak dapat dibatalkan secara atomik.

## Migrasi Ekstensi

Ekstensi penyelesaian memakai operasi yang dideklarasikan. Koordinasikan rilis dengan Terms of Service 1.6.13 dan pertahankan persetujuan nyata serta pemeriksaan versi dokumen.

Pendaftaran menolak pengiriman jika penangan penyelesaian, deklarasi, atau kolom formulir wajib tidak tersedia. Deklarasi operasi disimpan sebelum panggilan ekstensi, dan meninggalkan verifikasi menutup popup serta mencabut kredensial.

## Jalankan Onboarding pada Tahap Auth

Auth 2.2.21 menjalankan operasi onboarding terdaftar melalui alur otorisasi dan eksekusi. Kegagalan memakai ID peristiwa yang stabil.

## Selaraskan Versi Komponen

Messages 2.7.60 mewajibkan pengguna masuk dan menjadi anggota ruang untuk membaca atau mengirim pesan serta menerima kunci ruang. Call memakai batas versi teruji yang diperbarui. API Server 0.13.46 mencatat perubahan penanganan permintaan penyedia.

## Pisahkan Penyedia Pendaftaran

Auth mengulang pembersihan akun yang belum diverifikasi setelah kegagalan pencabutan sementara. Aksi email menggunakan kontrak Notify.

## Pertahankan Alat Validasi Modul

Instalasi produksi mempertahankan parser Prettier dari lockfile agar rilis modul lama yang sudah terpasang dapat menjalankan pemeriksaan aktivasi.

## Pindahkan Fungsi Email ke SMTP

SMTP mendaftarkan penyimpanan alamat, verifikasi, rute, dan kapabilitas browser melalui ctx. Tanpa SMTP, Notify tetap dapat mengirim melalui adapter lain dan pendaftaran dapat menggunakan undangan manual. Verifikasi email wajib tetap diblokir.

## Komit

- [2ca3f67](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ca3f67183c56d0f93b9352c81e1ed9c4778b87b)
- [8170ba5](https://github.com/Cognis-Labs-HQ/Cognis/commit/8170ba5bc13dbef690068a13cfacad6522f62721)
- [06ec151](https://github.com/Cognis-Labs-HQ/Cognis/commit/06ec151368b8e0808fdf4ded19c3f1999476a7d7)
- [86f4743](https://github.com/Cognis-Labs-HQ/Cognis/commit/86f47434d355329e4113ef758978fb17d08b96f9)
- [9df735f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9df735f958c290d30158fe5d7f76ca8955dc51e6)
- [612db92](https://github.com/Cognis-Labs-HQ/Cognis/commit/612db9227631428e35f975a3a623420b2a923833)
- [0c62e25](https://github.com/Cognis-Labs-HQ/Cognis/commit/0c62e254bdfdeaacaff401aa6ee316fa7f2f0f25)
- [4aab270](https://github.com/Cognis-Labs-HQ/Cognis/commit/4aab27044e8e7b82b66f26e1cf7b40b5d6605270)
- [716f12d](https://github.com/Cognis-Labs-HQ/Cognis/commit/716f12dff6b5998f12bdd8d41917b45ffadf9fbb)
