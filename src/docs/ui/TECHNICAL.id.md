# Referensi Teknis

Host browser memiliki perutean, tampilan bersama, pelokalan, dan pemulihan aset publik.

## Antarmuka

`uiCtx.capabilities` meresolusikan penyedia browser aktif; `bindCapability(id)` menunda panggilan awal secara terbatas hingga registrasi tersedia. `ui:log` mengirim diagnostik ke [Logging](/docs/gateways/logging/technical). Halaman menerima AbortSignal dan melepaskan registrasinya saat selesai. [Page Composer](/docs/page-composer/technical), [Tutorial](/docs/tutorials/technical), dan [jendela komponen](/docs/focus-control/technical) mendefinisikan kontrak UI publiknya.

### Judul Formulir Bersama

Pembuat formulir bersama mengelompokkan setiap judul kolom dan penanda wajibnya dalam satu wadah teks. Label dapat membungkus pada formulir sempit; penanda menggunakan spasi tanpa pemisah baris dan tetap sejajar, bukan menjadi bagian kisi tersendiri. Label kontrol asli, atribut wajib, tautan pada label, dan tombol keterangan tetap berfungsi. `setFieldRequired` memperbarui judul yang sama untuk kolom teks, pilihan, area teks, kotak centang, dan tombol radio.
Judul mencegah pemisahan antara isi dan penandanya, sementara teks label di dalamnya tetap dapat membungkus, termasuk kata panjang tanpa spasi.

## Konfigurasi

Bahasa, tema, dan fon berasal dari Pengaturan akun. Label bersama memakai kunci datar `ui.reuse.*`; katalog komponen memakai namespace pemilik. Resolusi mencoba bahasa terpilih lalu Inggris; kunci Inggris yang hilang merupakan galat. Permukaan memakai token tema. [Profile](/docs/adapters/social/profile/technical) memiliki penyimpanan preferensi akun.

## Perilaku

Router SPA memuat halaman yang dideklarasikan dan membatalkan mount yang tergantikan; URL langsung memakai titik masuk yang sama. Aset shell terpisah dari halaman milik gateway/adaptor.

Service worker menyimpan aset publik, bukan respons API pribadi atau dokumen terautentikasi. Sumber daya yang berubah dapat mengembalikan salinan cache sambil melakukan penyegaran jaringan sesuai permintaan, paling sering sekali per menit. Aset dengan hash konten memakai ulang data tetap. Pembaruan worker menunggu tab yang dikendalikan ditutup. Pemulihan koneksi menawarkan penyegaran terlindungi.

Peramban menentukan kuota penyimpanan bersama untuk situs. Worker menyimpan hingga 128 berkas publik opsional dengan ukuran maksimum 1 MiB per berkas, terpisah dari berkas awal dan revisi modul. Worker memeriksa ruang yang tersedia jika memungkinkan dan menjeda penulisan saat ruang menipis. Jika izin wajib tidak dapat disimpan, navigasi offline yang dilindungi tetap diblokir. Percobaan berikutnya memeriksa persetujuan terkini. Pembersihan cache mempertahankan salinan pribadi dan antrean perubahan. Saat menulis, worker memeriksa apakah berkas masih ada di cache agar penyegaran yang tertunda tetap mengikuti batas yang sama.

Salinan offline pribadi dan antrean perubahan terikat pada akun/sesi serta pemiliknya. Kode publik dalam cache tidak memberikan akses data. Banner, indikator pemuatan, dan popup mengikuti siklus hidup host; kegagalan penyedia dicatat melalui gateway.

`showToast()` membuat pemberitahuan dan mengembalikan fungsi untuk menutupnya tanpa menunggu `toast.css` selesai dimuat. Pemanggilan bersamaan menggunakan satu proses pemuatan. Setiap upaya memiliki batas waktu lima detik. Jika terjadi kesalahan atau batas waktu terlampaui, pemuat mencoba lagi satu kali. Pemuat hanya menghapus elemen `<link>` buatannya sendiri yang gagal memuat lembar gaya. Jika kedua upaya gagal, pemanggilan berikutnya memulai proses pemuatan baru. Fungsi panggil balik animasi melewati pemberitahuan yang sudah ditutup.

Pengiriman implisit formulir yang terikat ditangani di tempat tanpa meminta dokumen browser. Penangan pengiriman komponen tetap menerima kejadian tersebut. Pengalihan internal menggunakan router SPA; tujuan yang dirender server tetap menghormati keputusan perubahan belum tersimpan dan memeriksa kembali ketersediaan offline saat dilanjutkan.

`openPopup({ signal })` mengikat popup pada pemiliknya. Pembatalan sinyal menutup popup beserta konfirmasi pembuangan dan membersihkan pendengar, pewaktu, pelacakan formulir serta kunci gulir. Pembuangan pemilik tidak meminta untuk mempertahankan isi dari halaman atau identitas yang sudah tidak berlaku. Upaya pembatalan bersamaan berbagi satu keputusan.

Overlay halaman dipasang pada badan dokumen agar posisi viewport tidak dipengaruhi filter latar dan blok pembatas ruang kerja. Papan gambar tetap dibatasi area halaman yang terlihat dan mempertahankan posisi hasil seretan saat menggulir.

## Keamanan

Pemilik memvalidasi izin sebelum pembacaan dan mutasi; navigasi tersembunyi hanya aturan tampilan. Jangan menaruh data akun, kredensial, atau HTML terautentikasi dalam API cache publik. Teks kaya memakai renderer yang sesuai.

## Referensi

- [src/ui/reuse/ui-ctx.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/ui-ctx.js)
- [src/ui/reuse/app-router.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/app-router.js)
- [src/ui/reuse/i18n.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/i18n.js)
- [src/ui/public/sw.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/public/sw.js)
- [src/ui/reuse/form-builder.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/form-builder.js)
- [src/ui/reuse/popup.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/popup.js)
- [src/ui/reuse/page-overlay.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-overlay.js)
