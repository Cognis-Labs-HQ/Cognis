# Batasi Akses Berbagi

**Cabang Fitur:** feature-share-credential-scope

## Batas Akun dan Tamu

Pemeriksaan akun biasa hanya menerima kredensial sesi terverifikasi. Penangan sumber daya yang mendukung tamu memeriksa izin Share saat ini secara eksplisit, lalu menerapkan izin sumber daya dan tindakan. Acara Kalender bersama, obrolan terdelegasi, Keyring tamu, dan Flashcards hanya-baca tetap memiliki akses terbatas.

## Identitas Sesi Terverifikasi

Alur peramban Auth dan Share mengelompokkan kredensial terverifikasi, bukan awalan nama akun atau penanda penyimpanan. Aktivitas belajar pribadi, ketersediaan Profil, dan pengiriman luring mendukung akun sah berawalan khusus sambil mempertahankan pembatasan tamu. Hasil autentikasi yang terlambat tidak dapat mengganti sesi lebih baru.

Auth mempertahankan sesi luring terverifikasi ketika layanan identitas terganggu. Share memulihkan akun tersimpan sebelum Auth menangani kredensial tamu yang ditolak. Messages mengambil metadata tampilan tamu pengirim tersimpan setelah mengotorisasi pembacaan ruang.

## Gunakan Peristiwa Galat Share yang Stabil

Share mencatat kegagalan verifikasi identitas dengan ID peristiwa diagnostik yang stabil dan mempertahankan metadata galat yang ada.

## Jaga agar ikon dependensi modul tetap terlihat

Ikon pemasangan dan pengaktifan mengikuti warna tombol di kedua tema, termasuk sebelum tema tersimpan diterapkan. Dialog dependensi modul dan ekspor Flashcards menggunakan ikon unduhan yang sama.

## Selaraskan Ikon Tindakan di Tabel Share

Tabel Share memusatkan ikon tindakan dengan warna putih murni pada tema gelap dan warna teks pada tema terang.

## Komit

- [d4ce81f](https://github.com/Cognis-Labs-HQ/Cognis/commit/d4ce81f358beccf5b559295be48b4f0ee0cc2408)
- [1a2d25e](https://github.com/Cognis-Labs-HQ/Cognis/commit/1a2d25e7dc0ef6f19225f5e6cd5ccc65fcb74897)
- [0deea17](https://github.com/Cognis-Labs-HQ/Cognis/commit/0deea1701af7b4b1ca9da660a6ab299200125d0c)
- [5b5406b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b5406b24da755fa937a949fc918057376d2fa9f)
- [89ab6bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/89ab6bb215b66c5ad16028e646d395d9b8b4a5ca)
- [71e116f](https://github.com/Cognis-Labs-HQ/Cognis/commit/71e116f479df0be455711ad9a75d1a7183bd94ba)
- [048f135](https://github.com/Cognis-Labs-HQ/Cognis/commit/048f135da5a66c05e95c1bab35debcdc4f76ddc0)
- [e08db0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/e08db0b00a11ed25c1917b08257a2fa5c3e87542)
