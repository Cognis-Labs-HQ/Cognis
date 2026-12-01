# Penggunaan

Prosedur praktis untuk Pesan.

## Prasyarat

Masuk; ruang terenkripsi juga memerlukan akses keyring akun.

## Contoh

Buat ruang, pilih penerima, tulis draf, periksa Pratinjau, lalu kirim. Simpan kata-kata berulang sebagai templat bila berguna.

Impor `uiCtx`, wajibkan `social:messagesUiClient`, lalu panggil `listRoomMessages(roomId, options)`, `openPrivateRoom(payload, options)`, atau `sendRoomMessage(roomId, payload)` dari kode browser.

Pilih **Bagikan Pesan** pada pesan yang Anda tulis dan buat tautan. Siapa pun yang memiliki tautan dapat membaca pesan itu, baik dengan akun maupun sebagai tamu.

Pilih **Bagikan Ruang** di sebelah **Tinggalkan Ruang** untuk membagikan salinan hingga 50 pesan terbaru. Anggota aktif lainnya dan penulis pesan yang disertakan harus menyetujui. Salin tautan setelah permintaan disetujui.

## Hasil yang Diharapkan

Pesan yang diakui muncul dalam riwayat. Draf bertahan saat ukuran berubah; draf terenkripsi dihapus setelah pengakuan atau antrean persisten.

## Pemecahan Masalah

Periksa keanggotaan dan keyring. Pembukaan luring memerlukan aset siap dan ruang tersimpan; riwayat belum tersimpan memerlukan koneksi.
