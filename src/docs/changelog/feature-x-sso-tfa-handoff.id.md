# Lanjutkan Verifikasi SSO

**Cabang Fitur:** feature-x-sso-tfa-handoff

## Lanjutkan Tantangan Yang Ada

Akun SSO dengan TFA kembali ke formulir login biasa untuk memverifikasi tantangan yang sudah diterbitkan. Coba Lagi dan Batal menangani login terputus tanpa membuat sesi atau mengirim email ulang. Auth 2.2.26 menyediakan kelanjutan HttpOnly singkat; X SSO 1.0.63 memakai penanda halaman login yang eksplisit.

## Lindungi Percobaan Tertunda

Kedaluwarsa, verifikasi atomik, pembatalan, penggantian dan logout menonaktifkan percobaan server yang sesuai. Tab lama tidak dapat membatalkan percobaan baru atau menimpa cookie-nya. Pekerjaan browser tertunda dibatasi pada formulir aktif.

## Pertahankan Penyiapan Modul

Konfigurasikan Adaptor membuka Administrasi tanpa melaporkan pembatalan pemuatan ulang Marketplace sebagai kesalahan. Modul rapat dapat memverifikasi penghapusan akun melalui Auth sebelum menghapus data rapat. Label menu samping sejajar pada tepi awal yang sama di semua lebar, termasuk saat label terbagi menjadi beberapa baris.

## Periksa Persyaratan Berbagi

Share memeriksa persyaratan penyedia sebelum membuka konten bersama. Setiap penyedia mengelola tampilannya dan memvalidasi tanggapan.

## Membuka Rapat yang Dibagikan

Tamu melihat persyaratan yang perlu dipenuhi sebelum diminta memasukkan sandi tautan. Setelah diizinkan masuk, sandi rapat dan kunci chat dimuat otomatis untuk ruang yang diotorisasi.

## Menyegarkan Kanal Rilis yang Dipilih

Penyegaran sumber memeriksa kanal rilis yang dipilih atau kanal terpasang jika belum ada pilihan. Katalog membaca metadata kanal selain kanal bawaan dari commit yang ditemukan. Jika penemuan gagal, entri yang ada dipertahankan dan peringatan ditampilkan.

## Batasi Halaman Tamu pada Cakupan Sesinya

Membatalkan persyaratan saat bernavigasi di aplikasi membuat halaman berbagi tetap menunggu. Sesi tamu melewati snapshot akun, preferensi profil, plugin navigasi akun, dan pengiriman diagnostik browser ke server.

## Ikat Otorisasi Ruang pada Messages

Alur otorisasi ruang eksternal tidak tersedia ketika Messages dinonaktifkan. Mengaktifkan kembali adaptor memulihkan hook penyedia yang masih terdaftar.

## Pulihkan kontrol masuk setelah kedaluwarsa

Jika percobaan verifikasi kedaluwarsa, Coba Lagi memulihkan kolom kredensial dan tombol single sign-on yang dikonfigurasi.

## Ikat alur Share pada gateway

Share memiliki alur pemuatan konten. Jika bootstrap gagal, alur dihapus. Pengaktifan kembali gateway memulihkan alur beserta hook persyaratan yang aktif.

## Sesi Langsung untuk Tamu

Sesi bersama Anda telah berakhir. Masuk atau daftar untuk terus menggunakan Cognis.

## Lanjutkan Masuk Setelah Kedaluwarsa

Coba Lagi memulihkan formulir masuk saat upaya verifikasi kedaluwarsa dan kolom kode wajib masih ada. Auth menarik kapabilitas tampilan saat gateway dinonaktifkan.

## Akhiri Sesi Tamu

Share memuat ulang katalog penyedia ketika tautan memerlukan tanggapan. Panggilan balik opsional `onSubmitted` dijalankan setelah server menerima tanggapan, termasuk saat kata sandi tautan diperlukan berikutnya. Tautan lain memulai kredensial tamu baru. Sesi langsung yang berakhir menawarkan pilihan masuk dan daftar. Obrolan dan notifikasi rapat menampilkan nama tamu yang dihasilkan.

## Muat Persetujuan Tamu

Katalog browser memuat penyedia mandiri aktif yang mendaftarkan hook alur tanpa ID kapabilitas. Tautan yang dibuka langsung menggunakan hasil autentikasi halaman, sehingga persetujuan diperiksa sekali dan konten diteruskan ke halaman.

## Persetujuan pada Tautan Bersama

Share mengembalikan HTTP 202 jika ada persyaratan tertunda. Dialog persetujuan merupakan bagian dari pembukaan tautan bersama.

## Pulihkan akun setelah pembatalan

Jika navigasi membatalkan aktivasi keyring tamu, Share menutup keyring sementara dan memulihkan kredensial sebelumnya selama upaya yang dibatalkan masih memilikinya. Sesi baru mempertahankan kredensialnya.

## Arahkan tamu kembali ke Dasbor

Tombol Kembali ke Dasbor meminta halaman Dasbor agar pengalihan di server dapat membuka halaman masuk bagi tamu.

## Pindahkan bantuan masuk ke samping judul

Halaman masuk membuka panduannya melalui tombol tanda tanya yang sama dengan yang digunakan pada kerangka halaman.

## Tinjau persetujuan sebelum membuat akun

Tombol Buat akun membuka dialog persetujuan untuk setiap dokumen. Jika dibatalkan, formulir tetap tersedia dan akun tidak dibuat.

## Periksa nama pengguna sebelum persetujuan

Pendaftaran memeriksa nama pengguna sebelum membuka dialog persetujuan dan meminta pengguna memilih nama lain jika sudah dipakai. Gateway Pendaftaran memeriksa kebijakan dan ketersediaan nama pengguna melalui alur bertahap.

## Perluas panduan masuk

Buka bantuan masuk dari sudut kanan atas panel masuk. Panduan mencakup pendaftaran dan masuk tunggal jika kontrolnya tersedia.

## Gulir halaman kesalahan hanya saat diperlukan

Tampilan kesalahan menyesuaikan tinggi dengan isinya. Pesan panjang dapat digulir bersama dokumen.

## Ikat pemeriksaan pendaftaran ke gateway pemilik

Gateway Pendaftaran memiliki alur pemeriksaan dan memulihkannya saat diaktifkan kembali. Auth menyediakan pemeriksaan nama pengguna sebagai kapabilitas berversi untuk ekstensi.

## Menjaga bantuan masuk tetap tersedia

Meninggalkan halaman masuk saat pemuatan membebaskan sumber dayanya sehingga bantuan dapat dibuka saat halaman dikunjungi kembali.

## Komit

- [0e14cb6](https://github.com/Cognis-Labs-HQ/Cognis/commit/0e14cb64c42f3c5ae96710fdd1ae404db6875aed)
- [179b66a](https://github.com/Cognis-Labs-HQ/Cognis/commit/179b66ae334ffbda6a40877b39c5fa08b7005391)
- [6c07f0e](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c07f0e711d0e2123a32602e13e6e4e35b935aa0)
- [ac1b45e](https://github.com/Cognis-Labs-HQ/Cognis/commit/ac1b45e4d85ad423630b2c848ca2788f5c2f40bf)
- [091f65b](https://github.com/Cognis-Labs-HQ/Cognis/commit/091f65b1e729d3fda6f2828fb97beb6b4132b55e)
- [f2bd043](https://github.com/Cognis-Labs-HQ/Cognis/commit/f2bd0437d74923d773d408a4b12e31f7fb180eee)
- [556d53f](https://github.com/Cognis-Labs-HQ/Cognis/commit/556d53fb9bdf0fd1132c0b5b4d8e2261fa32a054)
- [256fb40](https://github.com/Cognis-Labs-HQ/Cognis/commit/256fb409621c15bf1a27603f7ff9aea84f49f442)
- [cdf759a](https://github.com/Cognis-Labs-HQ/Cognis/commit/cdf759a00ac22fc2461e818018a08cd20be855ef)
- [d3c5221](https://github.com/Cognis-Labs-HQ/Cognis/commit/d3c5221109dc4b199ec003562704f237b2101d35)
- [10f3cae](https://github.com/Cognis-Labs-HQ/Cognis/commit/10f3cae0e7f8902bcc7b506089421dd098e86500)
- [2925f78](https://github.com/Cognis-Labs-HQ/Cognis/commit/2925f78f32d23a988fbbd2b529a508026c3e60fc)
- [f96cff5](https://github.com/Cognis-Labs-HQ/Cognis/commit/f96cff5eb73d61462dbccd7efd61edd82de2d9e4)
- [51c0483](https://github.com/Cognis-Labs-HQ/Cognis/commit/51c0483e9b192428b8a8ea45258fb83ecb615278)
- [d9b6df2](https://github.com/Cognis-Labs-HQ/Cognis/commit/d9b6df2ea120e211ee1b298af3b8f1dd0042d4a8)
- [eef8e0a](https://github.com/Cognis-Labs-HQ/Cognis/commit/eef8e0aae227e5054ddf0bef1a231868fe80db4a)
- [d59a914](https://github.com/Cognis-Labs-HQ/Cognis/commit/d59a9148b54f373e1762168b58c6abc532c73e7f)
- [3b3c8b7](https://github.com/Cognis-Labs-HQ/Cognis/commit/3b3c8b7d6004f8d0297896687601a5e4f399ab7b)
- [119d48d](https://github.com/Cognis-Labs-HQ/Cognis/commit/119d48d1b99f1710893cfbb15cf3bc8319cf3d77)
- [401a1a9](https://github.com/Cognis-Labs-HQ/Cognis/commit/401a1a98100a5dbef83d194a836a721cf1fb39ff)
- [8b9ca6e](https://github.com/Cognis-Labs-HQ/Cognis/commit/8b9ca6ee9d4aebf9d75dfd0ff7bcba5131653e96)
- [a749e50](https://github.com/Cognis-Labs-HQ/Cognis/commit/a749e50708d865d7cb88f132235c6987c9320c14)
- [9d565da](https://github.com/Cognis-Labs-HQ/Cognis/commit/9d565da5e2d202e5f004cd403cf0bb875521ccf4)
- [11f3371](https://github.com/Cognis-Labs-HQ/Cognis/commit/11f33718f3fff4e4099d3be7d4b9fc34a98fb9c6)
- [ff23640](https://github.com/Cognis-Labs-HQ/Cognis/commit/ff23640e4d405cd78a5f71e568cb22797817c15b)
- [e0f7f7e](https://github.com/Cognis-Labs-HQ/Cognis/commit/e0f7f7e6a2055e0be1f8fecda3723d5be74e2ed2)
- [902bbd1](https://github.com/Cognis-Labs-HQ/Cognis/commit/902bbd1215e7ffb54dbb6ee6f80ce00d780c1d30)
- [7c0402e](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c0402e1af0f61f11bca93ef57c7657f42510a8c)
- [dcf6c3d](https://github.com/Cognis-Labs-HQ/Cognis/commit/dcf6c3d59378ddadc2a80381aec90351cc06a8a6)
- [2585f95](https://github.com/Cognis-Labs-HQ/Cognis/commit/2585f95175404a374fb8203f23d8e4e321196a40)
- [ebf008b](https://github.com/Cognis-Labs-HQ/Cognis/commit/ebf008b9c75e85cb807aff4be048c4c33f89a9ce)
- [8d03185](https://github.com/Cognis-Labs-HQ/Cognis/commit/8d03185be01b96351ccb6cabc28c7bd292b13d2d)
- [31e142d](https://github.com/Cognis-Labs-HQ/Cognis/commit/31e142da81b443df1e5b8c258eccd9b4956f2ac6)
- [9269fcb](https://github.com/Cognis-Labs-HQ/Cognis/commit/9269fcba3d2750ad939cd7f5274ecafef067f85d)
- [68f6536](https://github.com/Cognis-Labs-HQ/Cognis/commit/68f6536a01136866d44aaa60393f7f9ef809aeac)
- [7c3259f](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c3259f8aa98135529a8a80253c9bf87775205b6)
