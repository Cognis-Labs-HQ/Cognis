# Penggunaan

Prosedur praktis untuk Pendaftaran.

## Prasyarat

Pemilik mengatur kebijakan; penerbitan bergantung pada peran dan penyedia.

## Contoh

Pindahkan Pendaftaran Lokal atau penyedia SSO terdaftar ke Aktif lalu simpan. Penyedia masuk SSO juga harus diaktifkan. Aktifkan Pendaftaran Lokal di bagian Metode untuk mengedit bagian Dapat Mengundang. Seret pengguna pendiri atau administrator antara Tersedia dan Aktif atau tekan Enter atau Spasi.

Periksa izin undangan Anda dan buat undangan. Penerima harus menggunakan alamat yang diundang untuk menukarkannya.

Pemanggil pendaftaran publik memperoleh kapabilitas terdaftar. Hasilnya memuat username, enabled, dan peran dari penyedia:

```js
const register = ctx.capabilities.require("registration:public:register");
const account = await register({ username, password, email, displayName });
```

## Hasil yang Diharapkan

Pembuatan akun mengikuti penyedia dan kebijakan; kegagalan penyimpanan akun tidak memakai undangan.

## Pemecahan Masalah

Periksa kedaluwarsa, kecocokan alamat, dan batas penerbitan. Masuk eksternal tidak melewati otorisasi pendaftaran.
