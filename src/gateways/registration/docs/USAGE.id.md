# Penggunaan

Prosedur praktis untuk Pendaftaran.

## Prasyarat

Pemilik mengatur kebijakan; penerbitan bergantung pada peran dan penyedia.

## Contoh

Di Administrasi → Pendaftaran, pindahkan opsi pendaftaran publik atau penyedia SSO dari Tersedia ke Aktif lalu simpan. Seret baris atau fokuskan lalu tekan Enter atau Spasi. Memindahkannya kembali menghentikan pendaftaran baru tanpa undangan. Akun lama tetap dapat masuk.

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
