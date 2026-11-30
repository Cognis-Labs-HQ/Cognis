# Referensi Teknis

Host HTTP mengirim permintaan ke rute terdaftar serta menyediakan penemuan komponen dan dokumentasi berversi.

## Antarmuka

`GET /api/v1/system/healthcheck` merupakan pemeriksaan keaktifan ringan. `GET /api/v1/system/health` menyertakan kesehatan komponen. `GET /api/v1/ui/capability-providers` memfilter penyedia berdasarkan sesi dan akses; pemanggil anonim hanya menerima penyedia publik tanpa kebijakan peran.

Metode dokumentasi, bidang respons, dan pemilihan bahasa dijelaskan dalam [referensi server](/docs/components/api/technical). Endpoint domain dimiliki [Auth](/docs/gateways/auth/technical), [Calendar](/docs/gateways/calendar/technical), [Share](/docs/gateways/share/technical), dan komponen terkait.

## Konfigurasi

Runtime sumber membaca `PORT` (bawaan `3000`) dan `LISTEN_HOST` (bawaan `0.0.0.0`). `COGNIS_GATEWAYS_ROOT` serta `COGNIS_ADAPTERS_ROOT` mengubah akar penemuan. Pengaturan kontainer dan koneksi tersedia di [DevOps](/docs/devops/technical); pengaturan driver ada pada [DB](/docs/gateways/db/technical).

## Perilaku

Bootstrap memuat rute gateway dan deskriptor UI. Rute host mengirim permintaan HTTP; pemilik domain menangani validasi, penyimpanan, dan otorisasi. Penemuan browser mengikuti sesi dan diperbarui saat identitas berubah. Pemeriksaan keaktifan publik tidak menjalankan pemeriksaan komponen opsional yang lambat.

Respons GET sesi yang dideklarasikan komponen dan ditangani cache pembacaan menyertakan `x-cognis-read-source: live` hanya untuk panggilan yang memulai pembacaan transport, `shared` untuk panggilan yang bergabung dengan pembacaan yang sudah berlangsung, atau `cached` untuk hasil tersimpan atau hasil pemulihan komponen. Respons bersama tidak menetapkan titik pembacaan baru; panggilan berikutnya yang memulai pembacaan transport lain mendapat `live`, meskipun muatannya sama. Penanda mengikuti hasil sebenarnya, bukan status koneksi saat selesai. Status respons, header, dan muatan hasil proyeksi yang sudah ada tetap tidak berubah. Pengguna cache dapat mengamati asal yang sama untuk setiap panggilan melalui argumen kelima opsional: `read(key, load, canCache, refresh, onSource)`. Callback menerima `live`, `shared`, atau `cached` saat berhasil; pembacaan biasa tetap mengembalikan nilai aslinya. Pembacaan cache di latar depan mempertahankan asalnya meskipun validasi ulang di latar belakang selesai. Cuplikan lama atau yang diganti secara eksplisit tetap mendapat `cached`, termasuk ketika dikembalikan kepada panggilan yang bergabung dengan pembacaan yang sedang berlangsung. Metadata cuplikan mengikuti batas cache, invalidasi akun/sesi, dan pembersihan pemilik yang sudah ada.

Permintaan yang tidak dideklarasikan, kredensial tamu, header Authorization eksplisit, dan pembacaan dengan `bufferOffline: false` mengembalikan Response asli tanpa perubahan. Response kesalahan berstatus nol atau buram juga diteruskan tanpa perubahan dan tanpa penanda tambahan. Penerima kesalahan HTTP yang dikelola memperoleh aliran isi yang dapat dibaca secara independen. Nilai ini menjelaskan hasil pembacaan pada klien, bukan revisi server atau keputusan otorisasi; pemeriksaan kepemilikan dan akses yang ada tetap berlaku.

### Keputusan Administrasi

Dialog Nonaktifkan menempatkan Batal yang netral terlebih dahulu dan menandai Nonaktifkan sebagai tindakan berbahaya. Aktifkan tetap positif. Batal, tutup, dan Escape tidak mengubah status komponen. Kontrol yang sedang memproses tidak memulai operasi yang sama lagi. Meninggalkan tampilan komponen, mengganti halaman Administrasi, atau mengubah sesi membatalkan pekerjaan yang belum dikirim. Permintaan yang sudah dikirim tidak dapat dibatalkan kembali. Permintaan yang ditolak menghentikan perubahan dependennya. Jika hasilnya tidak pasti atau pembacaan gagal setelah perubahan diterima, kontrol tetap tidak tersedia hingga Administrasi dimuat ulang untuk membaca status terkini. Saat meninggalkan draf, Tetap bersifat netral dan Buang dan Lanjutkan bersifat destruktif; hanya pilihan kedua yang menghapus draf.

Adaptor yang dikunci secara individual tetap dikelola oleh gateway-nya. Tindakan gateway tidak mengirim perubahan individual untuk adaptor tersebut atau menawarkannya sebagai pilihan Aktifkan adaptor.

## Keamanan

Klaim sesi/Bearer dan kebijakan rute diperiksa sebelum pekerjaan terlindungi. Peran tidak menggantikan pemeriksaan sumber daya. Kredensial, payload pribadi, dan keputusan otorisasi tidak boleh berada dalam dokumentasi publik atau URL diagnostik.

## Referensi

- [src/api/main.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/main.ts)
- [src/api/server.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/server.ts)
- [src/api/reuse/route-registry.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/route-registry.ts)
- [src/api/routes/docs/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/routes/docs/index.ts)
