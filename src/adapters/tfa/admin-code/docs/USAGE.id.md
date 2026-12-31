# Penggunaan

Prosedur praktis Kode Admin.

## Prasyarat

Dapatkan kode yang valid secara aman dari administrator.

## Contoh

Masuk dengan kredensial biasa, pilih Kode Admin, masukkan kode yang diterbitkan, lalu konfirmasi.

Administrator: jalankan `cognisctl tfa:admin-code:generate <username>` untuk menerbitkan kode bagi satu akun terdaftar TFA. Verifikasi identitas penerima dan bagikan kode secara aman; jangan masukkan ke log atau pesan publik. Admin tidak dapat menerbitkan untuk diri sendiri atau admin/owner lain; owner dapat menerbitkan bagi akun istimewa lain.

## Hasil yang Diharapkan

Verifikasi yang berhasil menghabiskan kode. Kode berlaku maksimal 24 jam dan penerbitan baru menggantikannya.

## Pemecahan Masalah

Jika metode tidak tersedia, adaptor mungkin dinonaktifkan atau kode kedaluwarsa, dicabut, atau telah digunakan. Minta kode baru.
