# Penggunaan

Prosedur praktis untuk Verifikasi Email.

## Prasyarat

Akun memerlukan email utama terverifikasi dan pengiriman email aktif.

## Contoh

1. Di Administrasi, konfigurasikan dan aktifkan SMTP pada gateway Notifikasi.
2. Atur **Panjang Kode** di sana, misalnya menjadi 8 digit, lalu simpan. Kode verifikasi email baru serta kode penyiapan dan login TFA Kode Email menggunakan nilai tersebut.
3. Di Pengaturan, aktifkan TFA Kode Email dan masukkan kode yang dikirim ke alamat email utama akun yang sudah diverifikasi. Saat login, gunakan kode dari tantangan terbaru; pengiriman ulang menerbitkan kode pengganti berdasarkan kebijakan terkini.

## Hasil yang Diharapkan

Konfirmasi mengaktifkan metode; panjang kode dan jeda kirim mengikuti kebijakan email.

## Pemecahan Masalah

Periksa spam dan jeda kirim. Mulai ulang server membatalkan kode tertunda; klaster perlu mengarahkan tantangan ke instans sama.
