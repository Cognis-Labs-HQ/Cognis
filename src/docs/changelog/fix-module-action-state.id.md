# Jadwal Pembaruan Modul

**Cabang Fitur:** fix-module-action-state

## Jadwalkan Pemeriksaan dan Pembaruan

Administrator dapat menjadwalkan pemeriksaan dan pembaruan otomatis secara terpisah serta memperbarui modul yang dikecualikan secara manual. Tur pasar modul menjelaskan kedua jadwal dan pengecualian. Waktu aktivitas mengikuti preferensi Anda dan pesan kesalahan yang diterjemahkan memandu Anda untuk mencoba lagi.

## Pantau Operasi Modul

Kartu menampilkan status dan arah perubahan versi. Label panjang berlanjut ke baris berikutnya. Semua administrator dapat melihat antrean, operasi aktif, dan hasil terbaru. Tindakan pada modul yang terhubung melalui dependensi wajib saling menunggu. Modul yang tidak terkait dapat diproses secara paralel. Saat pembaruan terjadwal menonaktifkan modul, halaman Modul yang terbuka menyegarkan navigasi dan menghapus kontrol modul tersebut dari peramban. Anda dapat memuat ulang halaman Modul saat operasi berlangsung dan tetap memantau kemajuannya selama rute modul diperbarui. Operasi terbaru mencakup penyegaran katalog manual dan otomatis dengan sepuluh hasil per halaman. Pasar modul mengelompokkan modul menurut kategori dan dapat digulir setelah lima baris. Saat pasar modul difilter, lebar kartu dan tombol tetap sama seperti pada baris penuh. Pasar modul menggunakan kategori yang disediakan setiap modul. Penulis dapat menentukan hingga dua kategori umum per modul.

Jika modul diaktifkan kembali saat menunggu penghapusan, Cognis menghentikan proses sebelum konten dihapus. Nonaktifkan modul sebelum mencoba lagi. Menu Rapat tetap terlihat selama pembaruan Papan Tulis.

Saat kembali dari detail modul, indikator perubahan kanal rilis tetap berputar dan teks tetap berada di dalam kartu.

## Batasi Penyimpanan Offline

Cognis membatasi berkas publik opsional dan menyediakan ruang untuk izin offline. Halaman daring tetap dapat digunakan saat penyimpanan peramban penuh. Pembaruan mempertahankan berkas modul yang diizinkan untuk penggunaan offline meski ruang tidak cukup untuk salinan kedua.

## Menelusuri log administrasi

Log administrasi dan operasi terbaru menggunakan navigasi halaman yang sama dengan log Keyring. Operasi dalam antrean dan yang sedang berjalan muncul bersama operasi yang selesai dan gagal. Operasi modul menampilkan waktu mulai dan status di kolom terpisah. Kunci dan log Keyring memakai gaya tabel yang sama dengan kontrol halaman terpisah. Fokus papan ketik tetap pada tombol navigasi saat entri log baru masuk dan berpindah ke arah yang tersedia di halaman pertama atau terakhir. Saat Anda berpindah halaman dengan papan ketik, fokus tetap pada kontrol halaman tabel kunci atau log yang sedang digunakan. Saat status operasi modul berubah, Anda tetap dapat berpindah halaman di daftar operasi terbaru dengan papan ketik.

## Daftar hasil lengkap

Pencarian, log, notifikasi, dan riwayat modul menyertakan semua hasil yang cocok kecuali pemanggil meminta sebagian. Ukuran halaman menentukan jumlah entri yang tampil sekaligus.

## Riwayat Log

Log menampilkan sepuluh entri berkas aktif per halaman. Pilih tanggal untuk menyertakan arsip tersimpan yang sesuai. Pilih satu hari atau dua tanggal untuk rentang. Hanya hari dengan log yang dapat dipilih. Tingkat awal adalah Info. Pilih Semua untuk entri debug. Jika indeks arsip log gagal dibuat atau dihapus, peringatan mengikuti format konsol serta ambang batas konsol dan berkas masing-masing. Log aktif tetap tersedia.

## Penyimpanan dan Pendaftaran

Kuota — Pilih ukuran dan satuan untuk kuota global atau ruang nama lalu simpan pengaturan tersebut. Pindahkan Pendaftaran Lokal atau penyedia SSO terdaftar ke Aktif lalu simpan. Penyedia masuk SSO juga harus diaktifkan. Aktifkan Pendaftaran Lokal di bagian Metode untuk mengedit bagian Dapat Mengundang. Seret pengguna pendiri atau administrator antara Tersedia dan Aktif atau tekan Enter atau Spasi.

## Inisial profil

Kepala halaman, daftar peserta, dan pratinjau profil menampilkan inisial dan warna yang sama. Tamu terverifikasi dapat melihat inisial profil Komunitas. Profil yang tidak dapat diakses menampilkan tanda tanya.

## Administrasi dan menu akun

Buka Kalender untuk memilih tanggal log, lalu pilih Segarkan. Kalender tetap tertutup sampai dibuka. Menu akun menampilkan inisial di tengah dan memperbaruinya saat nama tampilan dimuat.

## Commit

- [6b1d64b](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b1d64b244036bef7187fdce311e009f993ad55f)
- [015287e](https://github.com/Cognis-Labs-HQ/Cognis/commit/015287ecd09ca013799f9356a13bc3670fb39dbb)
- [f1558a7](https://github.com/Cognis-Labs-HQ/Cognis/commit/f1558a74771a5a5e7b3cd50b3678cc89179ba378)
- [cd29510](https://github.com/Cognis-Labs-HQ/Cognis/commit/cd29510512450c7bbce99184137af4b8ba2a66de)
- [dd16a5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/dd16a5b6420ff1272cd21decb4e520510def143e)
- [b9a590f](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9a590ff739ed60e0f666b77af62c8673ff18ecf)
- [6b41a32](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b41a3257a3cf6885e8bd3380f5365c32dc04f08)
- [73e9886](https://github.com/Cognis-Labs-HQ/Cognis/commit/73e98867128d3886b519c5a70b436a374f73a027)
- [0f246c0](https://github.com/Cognis-Labs-HQ/Cognis/commit/0f246c0d6030a6d32f6cfe024f16720a7510b134)
- [a826641](https://github.com/Cognis-Labs-HQ/Cognis/commit/a826641c9e9e069af0147db1bae935a73a3068f6)
- [3ad4441](https://github.com/Cognis-Labs-HQ/Cognis/commit/3ad44412ea36d7e0ad6cc6ec8ca8ab208b65ddbd)
- [c831624](https://github.com/Cognis-Labs-HQ/Cognis/commit/c8316241c06dea2482fdf47df815b75a1a0aa8a7)
- [1c4b697](https://github.com/Cognis-Labs-HQ/Cognis/commit/1c4b697b46e78a06503d058f26cb8c3d82a49064)
- [1f66750](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f66750f5b55b4f42e68b140f4f7de787e888cc4)
- [0bb99eb](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bb99ebaf5d4489d71b4d60c377d70681f2e21c1)
- [5fd7d06](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd7d0680a10ae8a99434fe5b29a525516fbaeee)
- [841d514](https://github.com/Cognis-Labs-HQ/Cognis/commit/841d51496d08a487e8e51deaa0ec4d40d9fc8ba1)
- [5b93525](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b935259c166be6c37e79f88794fd1a22609e6ad)
- [58f8ef2](https://github.com/Cognis-Labs-HQ/Cognis/commit/58f8ef2368ed7e55e5eea38499aeed2d6f83ac4a)
- [770d54c](https://github.com/Cognis-Labs-HQ/Cognis/commit/770d54caa3fd2064d4c629ecda3cee4e9d86f365)
- [c719812](https://github.com/Cognis-Labs-HQ/Cognis/commit/c7198126f5981580a2b75728a65cdf34aee73f27)
- [05081f0](https://github.com/Cognis-Labs-HQ/Cognis/commit/05081f0ab3e984ac1e775285a25d9e67b629bdd1)
- [ed4726d](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed4726dfffbcf46093dea3c070f63ec2e1be725f)
- [2064f79](https://github.com/Cognis-Labs-HQ/Cognis/commit/2064f79d8820e3e1b3f6e616b2e5b286ee056b6f)
- [b9b293d](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9b293d6b043fd7502f3551cfa62931cb679ef32)
- [f9b41f9](https://github.com/Cognis-Labs-HQ/Cognis/commit/f9b41f9d37cee1de50c9b9918a10543fe83bfca1)
- [07cf7d6](https://github.com/Cognis-Labs-HQ/Cognis/commit/07cf7d632d71770fa965a0d817fd77878a2bd236)
- [8f66e99](https://github.com/Cognis-Labs-HQ/Cognis/commit/8f66e990461dcd95e5f860568028223039fc16a1)
