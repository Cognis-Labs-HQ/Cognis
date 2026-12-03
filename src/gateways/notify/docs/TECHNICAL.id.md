# Referensi Teknis

Antarmuka publik dan aturan operasional Notifikasi.

## Antarmuka

### Kontrak Pengiriman

Komponen memakai kapabilitas ctx, bukan menyimpan implementasi gateway:

- `notify:dispatch` menggunakan pengirim kategori pilihan penerima dan pengirim yang selalu aktif.
- `notify:dispatchToRole` menemukan ID akun dan mengirim berdasarkan peran.
- `notify:listSenders` mengembalikan metadata publik. `requiresVerifiedEmail` menyatakan kebutuhan email tanpa bergantung pada ID pengirim.
- `notify:registerCategory(id, label)` hanya tersedia saat bootstrap. Pengirim membuat kanal dan fungsi pengiriman terikat. Kanal bersama bertahan sampai pemilik terakhir dilepas.

Kontrak penyedia diekspor dari `@cognis/core`. Bootstrap adapter menerima kapabilitas ctx dan fungsi registrasi host terbatas, bukan gateway konkret. Pengujian menggunakan `testSender(senderId, recipient, config)`.

### Kontrak Milik Penyedia

Notify memiliki tipe pengirim dan bukti pengiriman yang netral terhadap transportasi dalam `contracts/`. Deklarasi runtime khusus penyedia dan tipe aksi opsional dimiliki adapter penyumbang. Penyedia menyediakan skema konfigurasi, terjemahan, bidang bersyarat, metadata rahasia tersimpan, dan bidang pengujian; gateway meneruskannya tanpa mengasumsikan transportasi. Kemampuan pengiriman dan pabrik templat surel hanya tersedia jika disediakan adapter.

Registrasi kontrak adapter mengikuti [kontrak bootstrap gateway bersama](/docs/gateways).

## Konfigurasi

Adapter pengirim memiliki pengaturan transportasi dan uji. Akun memilih pengirim kategori di Pengaturan; pengirim selalu aktif tetap berjalan.

## Perilaku

### Gateway Notifikasi

Gateway menyalurkan notifikasi melalui adapter pengirim opsional tanpa mewajibkan transport email. Adapter mengekspor `createNotificationSender()` dan mengelola konfigurasi, koneksi, antrean, serta pengiriman uji sendiri. Notifikasi dalam aplikasi tetap tersedia tanpa penyedia email.

### Siklus Hidup

Penonaktifan dan pelepasan mencabut registrasi serta pengiriman tertunda miliknya. Pengaktifan kembali membuat kanal baru tanpa mengulang pesan yang dibatalkan. Pemilik lain dari kategori bersama tetap aktif. Aksi asinkron tidak boleh mengantre setelah registrasinya dicabut atau diganti.

Mode Luring dan Broadcast berbagi tumpukan banner di atas header. Mode Luring memiliki prioritas, tidak dapat ditutup, serta menyediakan pemeriksaan koneksi dan muat ulang setelah pulih. Kebijakan konfirmasi, penerima, dan jadwal Broadcast tetap terpisah. Latar dan kemampuan menciut diatur melalui kapabilitas banner bersama.

### Berbagi dan Pengujian Andal

Administrator dapat menguji konfigurasi sebelum pengirim diaktifkan. Pengujian tidak mengaktifkan pengiriman biasa; setiap penyedia mengelola transportasi diagnostik dan pembersihannya.

### Penyedia Email Opsional

Alamat email dibaca dan diubah melalui kapabilitas opsional `notify:emailClient`. Pengaturan, Pengguna, dan preferensi notifikasi memperolehnya melalui ctx. Lihat [referensi teknis SMTP](/docs/adapters/notify/smtp/technical) untuk penyimpanan alamat, rute verifikasi, dan integrasi Auth.

Pendaftaran memvalidasi judul dan langkah panduan terhadap katalog milik gateway sebelum menyediakan panduan. Bahasa Inggris, Jerman, Indonesia, dan Jepang didukung; nilai bahasa pilihan yang hilang atau kosong menggunakan kunci bahasa Inggris yang sama. Teks bahasa Inggris yang hilang tetap menghasilkan kesalahan terjemahan yang eksplisit. Mendaftarkan panduan di halaman dasbor lain tidak membuka Pengaturan atau Administrasi.

## Keamanan

Verifikasi email mengikat akun dan alamat. Pengiriman hilang tidak membatalkan kebijakan; registrasi tujuan terbatas pada bootstrap dan pelepasan mencegah pesan terlambat.

## Referensi

### Spesifikasi Teknis

| Halaman / bagian                        | Panduan               | Akses          |
| --------------------------------------- | --------------------- | -------------- |
| `/settings` · `#notif-matrix-container` | Preferensi Notifikasi | Pengguna masuk |
| `/administration` · `#notifications`    | Pengiriman Notifikasi | Administrator  |
| `/administration` · `#broadcasts`       | Administrasi Siaran   | Administrator  |

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/adapters/social/messages/technical).

Kontrol pengujian dan penerbitan opsional hanya disertakan saat tersedia; tombol uji berulang memakai satu target terlihat.
