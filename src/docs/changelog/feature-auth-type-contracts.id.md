# Kontrak Tipe Autentikasi

**Cabang Fitur:** feature-auth-type-contracts

## Batas Autentikasi Bertipe

Auth 2.2.16 dan TFA 1.3.16 menerbitkan kontrak yang diperbarui. Deklarasi Auth dan TFA kini menjelaskan peran akun, bidang identitas eksternal, perintah basis data, dan proyeksi sesi kuki yang sudah ada. Validasi batas waktu sesi tetap menerima nilai angka yang sama. Jaminan masuk dan percobaan faktor sekali pakai tidak berubah.

## Pengujian Komponen Sesuai Kontrak

Fikstur autentikasi menggunakan kontrak basis data terstruktur yang sebenarnya dan tahap alur terdaftar. Pengujian rute HTTP meneruskan metadata permintaan yang ditentukan serta mempertahankan pemeriksaan penolakan, penyimpanan, dan siklus hidup. Pemeriksaan tipe lengkap mencakup berkas produksi dan pengujian.

## Jalankan pengujian inti di checkout terisolasi

Pengujian rute dokumentasi menggunakan arsip sementara. Pengujian terjemahan Auth dan TFA menyediakan kapabilitas pencatatan host, dan penamaan pengujian mengikuti aturan.

## Komit

- [111678d](https://github.com/Cognis-Labs-HQ/Cognis/commit/111678dc84dee7c6d9bfcfbe83583b4c68f19392)
- [c4f6ddf](https://github.com/Cognis-Labs-HQ/Cognis/commit/c4f6ddf9f21a744f7d9133292f614e98467d829f)
- [be83c1b](https://github.com/Cognis-Labs-HQ/Cognis/commit/be83c1b8857ed540915606f4477053f3f54b933a)
- [1993e06](https://github.com/Cognis-Labs-HQ/Cognis/commit/1993e06896d4f53db0c141931756b95a105ee7a5)
- [43cf7bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/43cf7bbed59772483216ac8b8f6e37c7d9b341e2)
