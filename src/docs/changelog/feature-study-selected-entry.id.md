# Buka Bahasa Belajar Pilihan

**Cabang Fitur:** feature-study-selected-entry

## Langsung Ke Explore

Membuka `/study` atau `/study/` langsung menampilkan Explore untuk bahasa tersedia yang dipilih. Tombol bahasa aktif menunjukkan bahasa yang dimuat di halaman. Study menyimpan bahasa itu dalam kuki peramban `cognis_study_language` di jalur `/study`. Kedua URL masuk memakai bahasa tersimpan jika penyedianya tersedia, termasuk bahasa yang belum diikuti. Jika kuki hilang, tidak valid, atau merujuk pada penyedia yang tidak tersedia, Study membuka bahasa pertama yang tersedia dan diikuti. Tanpa pilihan atau pendaftaran yang valid, pengguna daring diarahkan ke pengaturan bahasa. Katalog atau penyedia Explore yang tidak tersedia membuka halaman tidak tersedia yang sudah ada. Metadata luring yang belum tersimpan menampilkan halaman Study kosong melalui Page Composer.

## Navigasi Dan Panduan

Alur `study:navigation:enter` memiliki tahap `resolve` dan `navigate`. Alur ini menggunakan model navigasi Study bersama dan skema penyedia, lalu memanggil `ui:navigate` dengan penggantian riwayat dan bahasa yang dipilih. Tautan langsung ke konten, dek, Library, dan halaman Study lainnya tetap menuju tujuan semula. Resolusi tertunda dibatalkan saat halaman diganti, operasi dibatalkan, atau penyedia dilepas; perubahan pendaftaran dan penyedia memicu resolusi baru. Penolakan akses diteruskan, pembatalan router dihormati, dan direktori bahasa tidak ditampilkan selama menunggu.

Target tutorial `modules` yang hanya digunakan direktori lama dihapus. Panduan eksternal harus menargetkan navigasi saat ini atau kontennya sendiri, bukan direktori yang telah dihapus.

## Komit

- [cc25a65](https://github.com/Cognis-Labs-HQ/Cognis/commit/cc25a6568920324c31a1812c02e3790c7d12e791)
- [2de2715](https://github.com/Cognis-Labs-HQ/Cognis/commit/2de2715bf0f046d950eed9f294e3dfd6f815f043)
- [bf407ef](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf407ef2b0a68e6bdaa05c3e8ace44f544cb0488)
- [aea21af](https://github.com/Cognis-Labs-HQ/Cognis/commit/aea21af67ac61ff988b27fd636091a77a5998c5c)
- [5d3175b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5d3175bcd4e9000853c361b1386182e699a37315)
- [4b53634](https://github.com/Cognis-Labs-HQ/Cognis/commit/4b53634921bb84725f3cfc4aefa40cadc7d441dc)
- [e6cc723](https://github.com/Cognis-Labs-HQ/Cognis/commit/e6cc723681e816fe2b769418740fd607e36becec)
- [f414fbb](https://github.com/Cognis-Labs-HQ/Cognis/commit/f414fbbe1b8c6097ca9c0958afb86c4a2b881af1)
- [045bd72](https://github.com/Cognis-Labs-HQ/Cognis/commit/045bd7224d4312fd0ed7696cc45ea4c39142b9db)
