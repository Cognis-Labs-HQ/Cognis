# Panjang Kode Email Bersama

**Cabang Fitur:** feature-smtp-email-code-integration

## Kode verifikasi SMTP

- Panjang kode SMTP berlaku untuk verifikasi email, penyiapan TFA Kode Email, dan login. Nilai bawaan 6 digit dengan rentang 4–10. Kolom angka yang kosong mempertahankan nilai tersimpan.

- Tombol pengiriman email menampilkan sisa waktu tunggu dan aktif kembali secara otomatis. Anda dapat langsung menguji alamat lain dengan mengganti penerima uji.

- Penyiapan dan login memakai tujuan pengiriman terpisah. Jika pengiriman ulang ditolak atau gagal, kode sebelumnya tetap berlaku hingga kedaluwarsa. Kode pengganti baru berlaku setelah pengiriman berhasil.

- Perubahan pengaturan SMTP berlaku untuk kode yang baru diterbitkan, termasuk pengganti dari pengiriman ulang. Kode penyiapan dan login yang masih menunggu mempertahankan panjang saat diterbitkan sampai digunakan, diganti, atau kedaluwarsa. Masukan penyiapan dan login menggunakan metadata panjang tantangan aktif. Verifikasi email wajib menerima seluruh kode tertunda tanpa batas masukan tetap yang terpisah.

- Penerbitan kode memerlukan pengirim SMTP yang sudah dikonfigurasi dan aktif. Menonaktifkan metode atau menghentikan gateway TFA membatalkan kode yang tertunda.

## Pengujian dan pengiriman email

- Tekan Enter di kolom Penerima Uji untuk mengirim pesan uji dengan nilai formulir saat ini tanpa menyimpan pengaturan. Kolom ini mengisi ruang di samping tombol uji.

- Biarkan Pengaturan terbuka jika email verifikasi terlambat. Formulir kode muncul setelah email terkirim. Pengujian adaptor, pesan debug dan undangan email juga menunggu hasil awal tanpa mengirim ulang.

- Verifikasi dan login menggunakan hasil pengiriman awal. Batas login lima menit tidak mencakup hingga sepuluh menit waktu pengiriman. Memuat ulang login yang aktif memulihkan panjang kode tanpa mengirim kode baru.

- Panduan penyiapan mengenali kredensial SMTP yang tersimpan. Saat pengguna meninggalkan halaman, pemeriksaan pengiriman debug dan verifikasi berhenti sehingga respons terlambat tidak membuka dialog atau menampilkan pesan di halaman berikutnya. Menutup editor adaptor atau meninggalkan Administrasi menghentikan pemeriksaan pengiriman uji. Respons yang terlambat tidak memicu notifikasi.

## Tautan berbagi

- Dialog berbagi menyimpan penerima yang gagal untuk percobaan ulang. Menutup dialog menghentikan pemeriksaan hasil. Email yang dikirim tetap dalam antrean. Log mencatat posisi penerima yang gagal tanpa alamat email.

- Jika respons email berbagi hilang, coba lagi di dialog yang sama untuk mengambil hasilnya. Jika hasil kedaluwarsa, dialog mengosongkan daftar penerima. Periksa siapa yang sudah menerima tautan sebelum mengirim ulang.

## Konfigurasi pengirim dan API

- Kapabilitas mandiri `notify:emailCodeLength` dihapus. Konsumen ekstensi harus membaca `notify:emailDeliveryPolicy().codeLength`; terapkan gateway Notifikasi dan kedua adapter email bersama-sama. Konfigurasi penyedia dinormalisasi dan disimpan sebelum diterapkan saat runtime. Kegagalan penerapan menonaktifkan penyedia dan memulihkan konfigurasi tersimpan sebelumnya dalam keadaan nonaktif untuk pemulihan oleh administrator. Autentikasi SMTP biasa dan persetujuan verifikasi email tidak berubah.

- Penyimpanan dan pembaruan konfigurasi, perubahan aktivasi, serta pemuatan ulang konfigurasi tersimpan dijalankan berurutan per pengirim, termasuk pemulihan setelah penyimpanan gagal. Pengirim yang berbeda tetap independen. Penggantian pengirim terdaftar saat pekerjaan konfigurasi masih berlangsung gagal secara eksplisit; penggantian dapat dilakukan setelah pekerjaan selesai. Listener konfigurasi berjalan setelah transaksi dilepas sehingga dapat menunggu pembaruan berikutnya. Muatan `notify:onSenderConfigChange` mengecualikan semua bidang yang dideklarasikan sebagai `password` dalam skema penyedia atau dicantumkan oleh `getConfiguredSecretFields()`, termasuk nilai yang baru dikirim. Bidang publik yang dinormalisasi dan status aktivasi tetap tersedia; listener tidak boleh bergantung pada kredensial mentah.

## Pendaftaran dan siaran

- Pemilik mengatur pendaftaran publik dan setiap penyedia SSO secara terpisah. Halaman Undang menampilkan opsi email dan token secara setara. Pengiriman notifikasi yang berhasil menghapus draf yang dikirim.

- Panduan menjelaskan cara mengaktifkan metode pendaftaran dan mengatur izin mengundang. Kontrol yang tidak tersedia dilewati.

- Semua Pengguna memilih semua peran secara bawaan. Tabel menampilkan jumlah peran yang dipilih.

- Tampilan siaran menyesuaikan lebar yang tersedia. Ikon putar dan jeda mengatur visibilitas. Ikon tempat sampah meminta konfirmasi sebelum menghapus siaran dan tanggapan secara permanen.

## Komponen dan dependensi

- Halaman administrasi menampilkan adaptor, gateway, dan modul yang diaktifkan atau dinonaktifkan. Perubahan yang memerlukan waktu lebih lama menampilkan indikator proses. Jika perubahan gagal, pesan menyebutkan komponen terkait dan kontrol dimuat ulang.

- Petunjuk pemasangan membedakan modul wajib dan opsional. Saat memasang lalu mengaktifkan modul, dialog hanya muncul sekali untuk dependensi yang sama. Panduan dilewati jika konfigurasi semua adaptor tujuan valid. Tautan membuka komponen tujuan dan menggulir ke barisnya. Ikon roda gigi menandai baris pengaturan. Kunjungan baru menampilkan katalog modul. Dialog pembuangan perubahan menyoroti Batal.

- Tindakan dependensi memperbarui katalog saat dialog masih terbuka. Menonaktifkan modul terkait tidak lagi memicu peringatan tutorial berulang. Detail modul menautkan pengaturan eksternal.

## Belajar dan kamus

- Notifikasi Study dan tautan Pustaka mengikuti pilihan bahasa belajar. Tautan lama untuk bahasa yang sudah ditinggalkan membuka pengaturan bahasa. Tombol Study langsung aktif saat bahasa pertama diaktifkan. Saat komponen atau modul diaktifkan, halaman saat ini memeriksa catatan rilis yang belum dibaca.

- Explore hanya menawarkan pembuatan kartu jika tombol tambah dapat digunakan di lapisan saat ini. Pada lapisan hanya baca seperti Alfabet, langkah terakhir menampilkan Selesai dan panduan tetap di lapisan tersebut.

- Tombol tambah di Kartu Latihan menggunakan ikon yang sama dengan Kalender. Pilih tombol ini untuk membuat atau mengimpor set kartu.

- Referensi menampilkan setiap kemunculan sesuai urutan pada kartu, termasuk huruf yang berulang. Pada kata “test”, tombol pertama dan terakhir membuka kartu “t” yang sama.

- Kartu yang dibuat dari hasil kamus langsung terbuka di Explore. Pengguna dengan akses baca dapat membuka kartu itu langsung dari hasil yang sama. Kartu untuk arti lain tetap dapat dibuat.

## Login dan gantungan kunci

- Halaman masuk memberi tahu jika perubahan batas waktu mengakhiri sesi Anda. Muat ulang pengaturan keamanan untuk melihat batas terbaru. Kursor menunjukkan jika pilihan Tidak Pernah terkunci.

- Tombol untuk menggunakan kata sandi pengguna bergaya netral di sebelah kiri. Tekan Enter untuk menyiapkan gantungan kunci dengan kata sandi yang Anda masukkan. Tombol Lewati di menu tutorial mengambang menggunakan gaya tombol Batal.

- Tombol Ubah Kata Sandi memakai jarak dalam dan sudut membulat yang sama dengan tombol Keyring lainnya serta tetap berwarna netral.

## Tutorial, Pesan, dan Dokumentasi

- Denyut lembut menandai langkah berikutnya dalam panduan, pengaturan Study, pembuatan kartu, dan konfigurasi modul. Di Kartu Latihan, tombol untuk menampilkan jawaban atau beralih ke kartu berikutnya berdenyut saat diperlukan. Efek ini nonaktif jika pengurangan gerakan diaktifkan.

- Label tombol Kirim tetap dalam satu baris. Kolom pesan mengisi sisa ruang di ponsel dan layar yang lebih besar.

- Tampilan yang dipilih langsung disorot. Indikator pemuatan standar muncul jika permintaan memerlukan waktu lebih lama. Jika pemuatan gagal, pembaca kembali menyorot tampilan yang masih terlihat.

## Penyimpanan luring

- Cognis menghapus paket lama saat pembaruan dan melewati penulisan katalog yang tidak berubah. Saat penyimpanan peramban penuh, Cognis menghapus aset modul yang usang dan membatasi percobaan ulang. Saat Anda mengaktifkan mode luring di Pengaturan, Cognis meminta penyimpanan persisten jika tersedia. Peramban menentukan kuota.

## Nama bahasa di Study

Pemilih bahasa dan pengaturan Study menggunakan bahasa antarmuka untuk nama, keterangan, dan label aksesibilitas. Bahasa yang dipelajari tetap sama.

## Akses pustaka dan log kesalahan

Menonaktifkan Classes juga menonaktifkan Pustaka. Log kesalahan mencatat kegagalan tindakan siaran, kegagalan permintaan penyimpanan persisten di peramban dan respons penolakan sesi yang tidak dapat dibaca.

## Komit

- [569ad97](https://github.com/Cognis-Labs-HQ/Cognis/commit/569ad9700af1f4b55c1aeb77e478e62c9a97c494)
- [a34e813](https://github.com/Cognis-Labs-HQ/Cognis/commit/a34e813acc544eb2ac555a688d044906a1f21bcb)
- [d128463](https://github.com/Cognis-Labs-HQ/Cognis/commit/d1284631bc603dbaf0a194472efa5a0a246e2488)
- [0281a7b](https://github.com/Cognis-Labs-HQ/Cognis/commit/0281a7b53365cc39e73f6c7e0f9a00026b18be33)
- [cbb66f4](https://github.com/Cognis-Labs-HQ/Cognis/commit/cbb66f449abea0a63f723df9feb09fa933f9b448)
- [40c4414](https://github.com/Cognis-Labs-HQ/Cognis/commit/40c44144042d329fcf0e7478b01ea7525e1c8951)
- [9ac203f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9ac203fa16571e86fcb049b148402ee0ba1f9c3d)
- [c064e7a](https://github.com/Cognis-Labs-HQ/Cognis/commit/c064e7ab313e85df07fad21f52d6951a8c27602b)
- [1f88ac1](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f88ac110afd8b920e5c67896199cad714fe59db)
- [5306896](https://github.com/Cognis-Labs-HQ/Cognis/commit/5306896c4fe9c05b7a4af854ca9cce6d2a14c2c6)
- [45661d0](https://github.com/Cognis-Labs-HQ/Cognis/commit/45661d08bc55bd4d24a66aa3ca160cb185013590)
- [2ef5a0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ef5a0bd6a9d4a4f3ee9f862e0d5b28de1aa5d51)
- [6923f93](https://github.com/Cognis-Labs-HQ/Cognis/commit/6923f9380b49a7aed139e90c78c1660b73f268b4)
- [b0cddb7](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0cddb76dd8adf27e8373ba786f9abe4db1cc220)
- [f932b5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/f932b5bd7f546dd575e0277aab7ba30906043c29)
- [82753bd](https://github.com/Cognis-Labs-HQ/Cognis/commit/82753bd17d548a1bd5f37c55f3e75d0ca04e0d38)
- [ed24ca5](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed24ca5e7e3cfe7d3e7d8325853efe02d2733d5e)
- [5c0e00e](https://github.com/Cognis-Labs-HQ/Cognis/commit/5c0e00e966031910497237d8b7ce7a78293e0e3e)
- [3cd1e06](https://github.com/Cognis-Labs-HQ/Cognis/commit/3cd1e06aa005f04177c972af93a7821235b7e7f8)
- [a492521](https://github.com/Cognis-Labs-HQ/Cognis/commit/a4925210c0cb8c1de8b4407acfd8a651ddba3f5d)
- [061b6a0](https://github.com/Cognis-Labs-HQ/Cognis/commit/061b6a026e9c19e104282a47a79f7616da3475e6)
- [04a3346](https://github.com/Cognis-Labs-HQ/Cognis/commit/04a33468b5dcf9648bc2b9e9c4d603032d0e4854)
- [c77c105](https://github.com/Cognis-Labs-HQ/Cognis/commit/c77c10599e4f666072787403255702edf17b700b)
- [6478c88](https://github.com/Cognis-Labs-HQ/Cognis/commit/6478c881ac00e189c8c6a31ffeefe1bd4722becc)
- [5fd28d4](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd28d49ed847e779978eeb25b0eb041d97409ef)
- [cb41c8b](https://github.com/Cognis-Labs-HQ/Cognis/commit/cb41c8b91608b16e6f5a88aa8e2c534e10385697)
- [9575c29](https://github.com/Cognis-Labs-HQ/Cognis/commit/9575c29ec13de355338014bcc0d2a3798912ff5f)
- [86278b5](https://github.com/Cognis-Labs-HQ/Cognis/commit/86278b5fee14b63009fab1bb8e9c7248ce60f336)
- [a191f4d](https://github.com/Cognis-Labs-HQ/Cognis/commit/a191f4d1c0b28e935eaa977e66f482808a13c20c)
- [0bff356](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bff3562c2eb9436f5f23cdc11578e3ba245208a)
- [e875208](https://github.com/Cognis-Labs-HQ/Cognis/commit/e875208a4e89410b821e5ae98975e60f7f864c06)
- [fbdcdee](https://github.com/Cognis-Labs-HQ/Cognis/commit/fbdcdee03f27cd29d230cdccca50e62058dac11f)
- [7f36cc6](https://github.com/Cognis-Labs-HQ/Cognis/commit/7f36cc6e5d98c31046977824e7b97638f20226af)
- [19d6da0](https://github.com/Cognis-Labs-HQ/Cognis/commit/19d6da03b4911c74389cc751088e6b01a7f29dee)
- [e6ed019](https://github.com/Cognis-Labs-HQ/Cognis/commit/e6ed0190149f213dbb0c9b779849ac3610a71ef7)
- [21b2e1f](https://github.com/Cognis-Labs-HQ/Cognis/commit/21b2e1f584db66a2362cfae8160e6801ab655822)
- [75b57ca](https://github.com/Cognis-Labs-HQ/Cognis/commit/75b57ca6ecc08599e6619887d988a0a88cbd462f)
- [83133bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/83133bb1a0944771e701263c2eaaf23fc98d55cd)
- [0cbb0ed](https://github.com/Cognis-Labs-HQ/Cognis/commit/0cbb0edaf40a150b31ce36f6569a63585bccc1e1)
