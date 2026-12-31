# Referensi Teknis

Antarmuka publik dan aturan operasional Kode Admin.

## Antarmuka

Adaptor menyediakan getLoginState(accountId), generateLoginCode(accountId), revokeLoginCode(accountId) dan verifyLogin melalui kontrak metode TFA. getLoginState mengembalikan waktu kedaluwarsa kode yang valid atau null. Penerbitan mengembalikan kode dan waktu kedaluwarsa. Tidak ada penyiapan pengguna.

## Konfigurasi

Aktif secara bawaan; administrator gateway dapat menonaktifkannya. Tidak ada konfigurasi tambahan.

## Perilaku

Kode menggunakan keacakan kriptografis 128 bit. Penerbitan mengganti hash SHA-256 tunggal akun dan waktu kedaluwarsa UTC, 24 jam setelah penerbitan. Verifikasi menerima heksadesimal berkelompok atau tidak dan menghapus rekaman valid yang cocok secara atomik. Penonaktifan menghentikan penerbitan dan verifikasi; kode belum kedaluwarsa tersedia kembali saat diaktifkan. Reset mencabut kode ketika adaptor dinonaktifkan.

## Keamanan

Kode terikat pada instans akun Auth saat ini dan memerlukan percobaan masuk terautentikasi utama yang masih berlaku. Teks asli hanya dikembalikan saat penerbitan dan tidak disimpan. Percobaan kedaluwarsa atau dibatalkan ditolak. Gateway memeriksa otorisasi akun tujuan sebelum penerbitan.

## Referensi

- [src/adapters/tfa/admin-code/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/manifest.json)
- [src/adapters/tfa/admin-code/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/package.json)
- [src/adapters/tfa/admin-code/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/index.ts)
