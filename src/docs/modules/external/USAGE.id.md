# Penggunaan

Prosedur praktis untuk Modul Eksternal.

## Prasyarat

Administrator memerlukan sumber tepercaya dan dependensi kompatibel.

## Contoh

Pasang paket tepercaya, tinjau pengaturan serta izin, aktifkan, lalu periksa halaman atau tindakannya.

Repositori mendeklarasikan identitas stabil dan titik masuk bootstrap di `manifest.json`:

<!-- prettier-ignore -->
```json
{
  "uuid": "123e4567-e89b-42d3-a456-426614174000",
  "id": "example-module",
  "version": "1.0.0",
  "entrypoints": { "bootstrap": "bootstrap.js" }
}
```

Bootstrap menyumbangkan perilaku hanya melalui konteks terbatasnya dan mengembalikan pembersihan untuk sumber daya miliknya:

<!-- prettier-ignore -->
```js
export async function bootstrapModule(ctx) {
  ctx.registerFlow({ id: 'example-module:constructPage', stages: ['content'] });
  ctx.flow.extend('example-module:constructPage', 'content',
    { id: 'example-module:content' }, async () => ({ ready: true }));
}
```

Administrator memasang repositori dari **Modul**, meninjau integritas dan dependensinya, mengaktifkannya secara eksplisit, lalu dapat menonaktifkannya untuk menghapus semua perilaku UI dan backend yang terdaftar tanpa memulai ulang Cognis.

Di **Modul → Pengaturan**, pilih interval terpisah untuk pemeriksaan dan pembaruan otomatis. Keduanya dinonaktifkan secara bawaan. Interval 1, 6, 12 atau 24 jam dimulai pada tengah malam UTC. Pengaturan tetap tersimpan setelah server dimulai ulang. Modul yang dikecualikan tetap menampilkan pembaruan dan dapat diperbarui secara manual.

Saat mengikuti tur pasar modul, buka Pengaturan ketika diminta untuk mempelajari kedua jadwal dan pengecualian modul terpasang.

Pembaruan otomatis menggunakan katalog terakhir yang disimpan serta sumber dan kanal terpasang. Jika kedua jadwal bertepatan, pemeriksaan berjalan lebih dahulu. Tinjau kanal yang hilang, versi yang tidak jelas dan penurunan versi secara manual. Mulai ulang Cognis setelah memperbarui modul aktif.

Operasi yang dikonfirmasi tetap berjalan di server setelah tab ditutup. Semua administrator dapat melihat antrean, operasi aktif dan 100 hasil terakhir sejak server dimulai. Tunggu hingga operasi selesai sebelum memulai tindakan lain pada modul yang sama. Tindakan pada modul yang terhubung melalui dependensi wajib saling menunggu. Modul yang tidak terkait dapat diproses secara paralel. Saat pembaruan terjadwal menonaktifkan modul, halaman Modul yang terbuka menyegarkan navigasi dan menghapus kontrol modul tersebut dari peramban.

Gulir katalog setelah lima baris. Pilih satu atau beberapa kategori untuk menampilkan modul yang cocok dengan salah satu pilihan. Jumlah mengikuti tampilan saat ini. Operasi terbaru di bagian bawah mencakup operasi dalam antrean, berjalan, selesai, dan gagal, termasuk penyegaran katalog manual dan otomatis. Gunakan Sebelumnya dan Berikutnya untuk melihat sepuluh entri per halaman.

## Hasil yang Diharapkan

Siklus hidup modul memiliki rute dan registrasi; penonaktifan menghapus kontribusinya.

## Pemecahan Masalah

Periksa validasi paket, dependensi, dan log. Deklarasi fitur tidak memberi akses ke implementasi privat komponen lain.
