# Pengujian Kalender dan Peramban yang Andal

**Cabang Fitur:** feature-calendar-loader-linking

## Tautkan Impor Bersama Sekali

Pengujian dialog Kalender kini memuat setiap modul lokal satu kali dan menautkan seluruh graf dependensi sebelum evaluasi. Pengujian dengan impor yang sengaja ditumpangtindihkan mencakup pembacaan berkas yang tertunda agar dependensi bersama tidak menyebabkan kegagalan penautan modul yang sesekali terjadi. Perilaku Kalender saat dijalankan tidak berubah.

## Menunggu Chromium Siap

Pengujian peramban menunggu hingga Chromium selesai menulis nomor port debug. Jika proses mulai terhenti, Chromium dijalankan sekali lagi dengan profil baru dalam batas waktu yang sama. Pemeriksaan tata letak tetap berjalan satu kali.

## Komit

- [983792a](https://github.com/Cognis-Labs-HQ/Cognis/commit/983792abacfce6de3bda6ec69a6b9b85c8c1e634)
- [4d339be](https://github.com/Cognis-Labs-HQ/Cognis/commit/4d339be40ee44f2cf72f78490d809ca2da2fcac0)
