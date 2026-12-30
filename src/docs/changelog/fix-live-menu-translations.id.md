# Terjemahan menu akun

**Cabang Fitur:** fix-live-menu-translations

## Terjemahan kontrol

Status ketersediaan dan menu berbagi langsung mengikuti perubahan bahasa. Pencarian dan dialog juga memakai label terjemahan. Pemeriksaan otomatis mencakup label satu kata dan teks aksesibilitas.

## Pengaturan bahasa bersama

Halaman, layanan, dan notifikasi menggunakan bahasa bawaan yang sama. Identitas filter pencarian tetap sama saat label berubah. Judul halaman, label tamu, dan pesan kesalahan mengikuti bahasa tampilan. Core 0.6.15 menyediakan bahasa bawaan dan daftar bahasa yang didukung untuk adaptor.

## Pesan pemuatan mengikuti bahasa yang dipilih

Pesan pemuatan, tombol dialog, dan label pembaca layar menggunakan bahasa yang dipilih sebelum server merespons. Kode Markdown tetap dapat disalin saat terjemahan dimuat atau gagal diambil. Setiap bahasa memiliki berkas strings.json yang dibuat dari strings.xml.

## API terjemahan untuk ekstensi

Pengembang ekstensi perlu menggunakan `i18n.translate(key)` untuk mengambil label. Pemeriksaan nama kini menandai nama metode satu huruf dalam pemanggilan dan deklarasi.

## Komit

- [33d2564](https://github.com/Cognis-Labs-HQ/Cognis/commit/33d25641d3d64093e52d16dcecdbfbfe84d8730c)
- [a19bfc8](https://github.com/Cognis-Labs-HQ/Cognis/commit/a19bfc89c44c41df276432811644dc9666e578de)
- [9bff233](https://github.com/Cognis-Labs-HQ/Cognis/commit/9bff233bff37a7ea328523f39e88849efdf27737)
- [84c5e62](https://github.com/Cognis-Labs-HQ/Cognis/commit/84c5e6241c71950a56da3810be890511487fafa0)
- [01af62d](https://github.com/Cognis-Labs-HQ/Cognis/commit/01af62de536e4f6d22a83530f1404085774499bb)
- [aa49842](https://github.com/Cognis-Labs-HQ/Cognis/commit/aa4984210b0d5ca040e984ec2877956ec479316f)
- [8bf5654](https://github.com/Cognis-Labs-HQ/Cognis/commit/8bf5654d5e6823b02a2f64842ea609d71b18240d)
- [7db297d](https://github.com/Cognis-Labs-HQ/Cognis/commit/7db297d18ee550a88728d074ef31b657b07f8532)
- [e228acf](https://github.com/Cognis-Labs-HQ/Cognis/commit/e228acfe3dc455af15ba3bc50e7b8c3663c81df5)
- [601dcf6](https://github.com/Cognis-Labs-HQ/Cognis/commit/601dcf6647bfb616f31a3171757f6b7047e8f803)
- [341e93c](https://github.com/Cognis-Labs-HQ/Cognis/commit/341e93ce279064a9c3532d579f66bcc34c068cd9)
