# Penggunaan

Prosedur praktis untuk Autentikasi Dua Faktor.

## Prasyarat

Selesaikan penyiapan metode tersedia sebelum mengandalkannya.

## Contoh

Tambahkan metode, konfirmasi penyiapan, lalu uji tantangan saat masuk. Hapus metode tak diperlukan melalui kontrol terlindungi.

Pada permintaan faktor kedua, pilih Kode Pemulihan jika masih memiliki kode yang belum digunakan. Admin Code muncul hanya ketika administrator menerbitkan kode valid untuk akun Anda. Jika hanya satu faktor yang dikonfigurasi dan gagal mengirim tanpa metode cadangan, kegagalan terkonfirmasi dapat menyelesaikan login dengan peringatan. Tambahkan metode cadangan di pengaturan Keamanan.

## Hasil yang Diharapkan

Hanya metode terkonfirmasi yang dipakai; ketersediaannya bergantung pada adapter aktif.

## Pemecahan Masalah

Periksa metode dan waktu kode. Verifikasi email juga memerlukan alamat terverifikasi serta pengiriman tersedia.
