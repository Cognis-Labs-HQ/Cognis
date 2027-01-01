# Perlindungan Simpan Layout

**Cabang Fitur:** feature-composer-save-ownership640

## Lindungi Penyimpanan Tertunda

Editor utama dan bersarang mempertahankan perlindungan saat meninggalkan halaman selama Selesai menunggu konfirmasi. Setel ulang menyiapkan layout bawaan hingga Selesai atau Buang. Perubahan layout dan pengiriman berulang diblokir selama permintaan. Penyimpanan yang dikonfirmasi mempertahankan profil kolom persis seperti yang dikirim tanpa berbagi data draf yang dapat berubah. Konfirmasi memerlukan HTTP `200` dan JSON `data.saved === true`; tanpa akun atau token akses, tidak ada permintaan tulis.

## Pulihkan Tanpa Kehilangan Draf

Respons HTTP yang gagal dan kesalahan permintaan mempertahankan draf yang dilindungi serta menampilkan petunjuk pemulihan terlokalisasi. Pengulangan atau pembuangan dilakukan secara sengaja; respons yang hilang membuat hasil server tidak diketahui dan permintaan tidak pernah diulang otomatis. Dokumentasi bersama kini menjelaskan URL preferensi dan struktur profil saat ini. Respons yang belum terkonfirmasi juga mempertahankan perlindungan. Membuang draf kembali ke acuan lokal sebelumnya, yang belum tentu merupakan status server terkonfirmasi; percobaan ulang mengirim permintaan baru. Subhalaman bersarang yang tidak aktif tidak menerima pemberitahuan terlambat, dan composer yang telah dilepas mengabaikan penyelesaian.

Panduan pemulihan ditutup saat Anda mencoba lagi, membuang perubahan, meninggalkan bagian, atau menutup halaman, sehingga pesan lama tidak muncul kembali dalam sesi penyuntingan lain.

Penyimpanan yang dikonfirmasi mempertahankan notifikasi keberhasilan terlokalisasi dalam editor aktif.

## Komit

- [4ed5ade](https://github.com/Cognis-Labs-HQ/Cognis/commit/4ed5adefac61556bde004e36c7dd2749c3b82056)
- [d0d05b1](https://github.com/Cognis-Labs-HQ/Cognis/commit/d0d05b10ac73639a50c45c65055fb31e6ff01ae9)
- [ccd3bf3](https://github.com/Cognis-Labs-HQ/Cognis/commit/ccd3bf388ddcf44912534e8144668f67a6505ee7)
- [b6422d2](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6422d29d46cbd8f9effd474b6532c88318861a1)
