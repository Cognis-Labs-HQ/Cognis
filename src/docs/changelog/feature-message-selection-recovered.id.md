# Pertahankan Pilihan Teks Pesan

**Cabang Fitur:** feature-message-selection-recovered

## Pertahankan Pilihan Selama Pembaruan Langsung

Isi pesan yang tidak berubah mempertahankan simpul DOM saat pesan, reaksi, atau metadata pembaca berubah. Pilihan maju, mundur, dan lintas pesan bersebelahan tetap pada teks yang sama. Teks terpilih yang berubah atau dihapus mengikuti aturan pilihan bawaan.

## Pertahankan Riwayat dan Status Reaksi

Pembaruan langsung dan Muat Pesan Sebelumnya digabung tanpa kehilangan baris yang sudah dimuat. Pesan antrean tidak dihitung dalam paginasi server. Reaksi lama yang diakui langsung diperbarui lalu halaman yang ada disegarkan; kegagalan membaca tidak mengulang mutasi.

Respons langsung atau riwayat yang terlambat mempertahankan proyeksi antrean yang lebih baru, termasuk setelah pekerjaan tertunda dibersihkan atau diakui. Permintaan tanpa perubahan memajukan kepemilikan snapshot, dan proyeksi yang diabaikan membatalkan tanda tangan tersimpan. Kegagalan menyegarkan reaksi mempertahankan status yang diakui dan pilihan teks pada pesan baru maupun lama.

Respons halaman terbaru yang usang tidak lagi mengganti publikasi yang lebih baru, termasuk pesan antrean yang diakui, metadata, dan status permintaan. Permintaan riwayat eksplisit tetap digabungkan. Kesalahan pembacaan lama mempertahankan konten terbaru yang terlihat.

Pembacaan riwayat yang tumpang tindih kini memakai urutan milik tampilan bersama reaksi yang diakui. Metadata baris yang lebih baru dan penghapusan yang terbukti tetap dipertahankan saat hasil lama tiba. Kesalahan pembacaan lanjutan yang sudah digantikan tidak ditampilkan, sedangkan kegagalan pembacaan saat ini dan mutasi tetap terlihat. Cakupan digabung menurut pembacaan aktif lalu dilepas ketika selesai, dengan batas cap waktu yang konservatif.

Respons cache dan transport bersama yang sedang berjalan tidak memperoleh otoritas server baru. Respons tersebut mempertahankan baris yang dikenal dan dapat mengisi riwayat lama yang belum dimuat tanpa menghidupkan kembali bagian awal yang sudah lengkap menurut hasil langsung. Urutan konfirmasi dibedakan dari bukti pembacaan langsung untuk paginasi. Tanda tangan bersumber memungkinkan pembacaan baru menyelaraskan muatan mentah yang identik. Uji regresi mencakup fallback luring, pembacaan bersama sebelum konfirmasi, kedua urutan penyelesaian, permintaan tanpa perubahan yang monoton, dan batas pembacaan tertahan.

Hasil tampilan usang kini tetap dibedakan dari kegagalan pembacaan saat ini pada semua pemanggil perender. Penyelesaian lama yang berhasil atau gagal setelah pergantian gaya, kunci, atau kontainer dalam ruang yang sama tidak menampilkan kesalahan tindakan usang atau memulai pembaruan status baca dan mengetik lanjutan.

Jika pesan baru melebihi satu halaman di antara dua pembaruan, Messages memuat pesan yang terlewat sebelum menampilkan pesan baru. Foto pengirim diperbarui tanpa mengubah pilihan teks. Reaksi di bawah bagian pesan panjang yang terlihat tidak menggeser posisi baca.

## Uji Perilaku DOM Nyata

Messages 2.7.71 menambahkan pengujian jsdom berversi pasti khusus pengujian melalui perender yang diekspor dan kontrak klien luring. Panduan riwayat yang dilokalkan menjelaskan pilihan teks dan pemuatan pesan sebelumnya. Pengujian Chromium memastikan pesan yang terlihat sebagian di bawah judul percakapan tetap pada posisinya saat pesan sebelumnya bertambah tinggi, baik saat penjangkaran gulir browser aktif maupun nonaktif.

## Komit

- [824a144](https://github.com/Cognis-Labs-HQ/Cognis/commit/824a14447cc7203615fb313d9e6c815f9922f32f)
- [6c1d286](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c1d2860cb1025cdc1e86044e25bfc2e2923ff94)
- [1598e28](https://github.com/Cognis-Labs-HQ/Cognis/commit/1598e287716926b5be1c51322ba4d867efc062cd)
- [b6e4419](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6e44191aa50ca039d5605b355eaa52bb18c9f8b)
- [36f4153](https://github.com/Cognis-Labs-HQ/Cognis/commit/36f41533dcfe199ffb988facbc4c61d74ad77177)
- [e3e303c](https://github.com/Cognis-Labs-HQ/Cognis/commit/e3e303cd71a6f1d55c1f9313e5f5b7d20a717089)
