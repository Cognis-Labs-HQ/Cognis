# Referensi Teknis

Host browser memiliki perutean, tampilan bersama, pelokalan, dan pemulihan aset publik.

## Antarmuka

`uiCtx.capabilities` meresolusikan penyedia browser aktif; `bindCapability(id)` menunda panggilan awal secara terbatas hingga registrasi tersedia. `ui:log` mengirim diagnostik ke [Logging](/docs/gateways/logging/technical). Halaman menerima AbortSignal dan melepaskan registrasinya saat selesai. [Page Composer](/docs/page-composer/technical), [Tutorial](/docs/tutorials/technical), dan [jendela komponen](/docs/focus-control/technical) mendefinisikan kontrak UI publiknya.

### Judul Formulir Bersama

Pembuat formulir bersama mengelompokkan setiap judul kolom dan penanda wajibnya dalam satu wadah teks. Label dapat membungkus pada formulir sempit; penanda menggunakan spasi tanpa pemisah baris dan tetap sejajar, bukan menjadi bagian kisi tersendiri. Label kontrol asli, atribut wajib, tautan pada label, dan tombol keterangan tetap berfungsi. `setFieldRequired` memperbarui judul yang sama untuk kolom teks, pilihan, area teks, kotak centang, dan tombol radio.
Judul mencegah pemisahan antara isi dan penandanya, sementara teks label di dalamnya tetap dapat membungkus, termasuk kata panjang tanpa spasi.

## Konfigurasi

Bahasa, tema, dan fon berasal dari Pengaturan akun. Label bersama memakai kunci datar `ui.reuse.*`; katalog komponen memakai namespace pemilik. Resolusi mencoba bahasa terpilih lalu Inggris; kunci Inggris yang hilang merupakan galat. Permukaan memakai token tema. [Profile](/docs/adapters/social/profile/technical) memiliki penyimpanan preferensi akun.

### Label Formulir Kata Sandi

Formulir kata sandi lintas komponen memakai `ui.reuse.password_requirements` dan `ui.reuse.passwords_match` dari katalog XML host. Auth dan Registration menggunakan kunci yang sama dalam bahasa Inggris, Jerman, Indonesia, dan Jepang.

## Perilaku

Router SPA memuat halaman yang dideklarasikan dan membatalkan mount yang tergantikan; URL langsung memakai titik masuk yang sama. Aset shell terpisah dari halaman milik gateway/adaptor.

Service worker menyimpan aset publik, bukan respons API pribadi atau dokumen terautentikasi. Sumber daya yang berubah dapat mengembalikan salinan cache sambil melakukan penyegaran jaringan sesuai permintaan, paling sering sekali per menit. Aset dengan hash konten memakai ulang data tetap. Pembaruan worker menunggu tab yang dikendalikan ditutup. Pemulihan koneksi menawarkan penyegaran terlindungi.

Peramban menentukan kuota penyimpanan bersama untuk situs. Worker menyimpan hingga 128 berkas publik opsional dengan ukuran maksimum 1 MiB per berkas, terpisah dari berkas awal dan revisi modul. Worker memeriksa ruang yang tersedia jika memungkinkan dan menjeda penulisan saat ruang menipis. Jika izin wajib tidak dapat disimpan, navigasi offline yang dilindungi tetap diblokir. Percobaan berikutnya memeriksa persetujuan terkini. Pembersihan cache mempertahankan salinan pribadi dan antrean perubahan. Saat menulis, worker memeriksa apakah berkas masih ada di cache agar penyegaran yang tertunda tetap mengikuti batas yang sama.

Salinan offline pribadi dan antrean perubahan terikat pada akun/sesi serta pemiliknya. Kode publik dalam cache tidak memberikan akses data. Banner, indikator pemuatan, dan popup mengikuti siklus hidup host; kegagalan penyedia dicatat melalui gateway.

`showToast()` membuat pemberitahuan dan mengembalikan fungsi untuk menutupnya tanpa menunggu `toast.css` selesai dimuat. Pemanggilan bersamaan menggunakan satu proses pemuatan. Setiap upaya memiliki batas waktu lima detik. Jika terjadi kesalahan atau batas waktu terlampaui, pemuat mencoba lagi satu kali. Pemuat hanya menghapus elemen `<link>` buatannya sendiri yang gagal memuat lembar gaya. Jika kedua upaya gagal, pemanggilan berikutnya memulai proses pemuatan baru. Fungsi panggil balik animasi melewati pemberitahuan yang sudah ditutup.

Pengiriman implisit formulir yang terikat ditangani di tempat tanpa meminta dokumen browser. Penangan pengiriman komponen tetap menerima kejadian tersebut. Pengalihan internal menggunakan router SPA; tujuan yang dirender server tetap menghormati keputusan perubahan belum tersimpan dan memeriksa kembali ketersediaan offline saat dilanjutkan.

`openPopup({ signal })` mengikat popup pada pemiliknya. Pembatalan sinyal menutup popup beserta konfirmasi pembuangan dan membersihkan pendengar, pewaktu, pelacakan formulir serta kunci gulir. Pembuangan pemilik tidak meminta untuk mempertahankan isi dari halaman atau identitas yang sudah tidak berlaku. Upaya pembatalan bersamaan berbagi satu keputusan.

Overlay halaman dipasang pada badan dokumen agar posisi viewport tidak dipengaruhi filter latar dan blok pembatas ruang kerja. Papan gambar tetap dibatasi area halaman yang terlihat dan mempertahankan posisi hasil seretan saat menggulir.

### Navigasi Papan Ketik Dialog

Setiap dialog memiliki judul aksesibel tersendiri, termasuk konfirmasi perubahan yang belum disimpan dan dialog beberapa halaman. Tab dan Shift+Tab tetap berada di dalam dialog aktif. Mempertahankan draf mengembalikan fokus ke editor; menutup dialog terakhir mengembalikan fokus ke kontrol pembukanya yang masih tersedia, atau ke halaman jika kontrol tersebut sudah hilang. Dialog kosong mempertahankan fokus hingga kontrol tersedia. Pembatalan saat navigasi melepaskan fokus dialog tanpa mengembalikannya ke halaman lama. Animasi penutupan tidak mempertahankan kendali papan ketik. Kontrol bersama ini juga berlaku untuk dialog yang dibuka dari tutorial terpandu.

### Fokus Tutorial Terbatas

Kapabilitas tambahan `ui:popupFocus` mengoordinasikan pemilik dialog melalui `register(overlay, handlers)`, `delegate(overlay, { signal, surfaces, contains, focus, onRevoke })`, dan `restore(overlay, preferred)`. Registrasi dilakukan oleh perender dialog. Tutorial hanya mendelegasikan dialog aktif yang diterima secara eksplisit oleh langkah saat ini. Delegasi menyediakan target dan kontrol yang diizinkan, permukaan yang masih terhubung pada dokumen yang sama, serta fungsi fokus. Sinyal pembatalan wajib, penghapusan permukaan, atau penutupan dialog mencabut delegasi. Dialog yang lebih baru tetap memiliki fokus eksklusif, termasuk sebelum animasi pembukaan. Menutup atau mengulang tutorial memulihkan kendali papan ketik biasa tanpa membuka kembali halaman yang telah ditutup. Opsi `openPopup` tidak berubah.

Fungsi `onRevoke` yang wajib menghapus penangan kejadian delegasi secara sinkron sebelum fokus dikembalikan.

Fungsi delegasi bersifat sinkron, dan `contains` harus mengembalikan nilai boolean. Galat, nilai predikat yang tidak valid, hasil asinkron, atau upaya fokus rekursif mencabut delegasi, mencatat metadata diagnostik yang aman, dan memulihkan penanganan fokus biasa. Kegagalan fungsi maupun pencatatan tidak boleh menghambat penutupan dialog atau membiarkan hasilnya tertunda.

### Gestur daftar bahasa

Seret baris bahasa, atau pegangannya pada layar sentuh, ke posisi yang diinginkan dalam daftar pilihan. Titik tengah baris tujuan menentukan penyisipan sebelum atau sesudahnya; area tabel lainnya menambahkan bahasa di akhir. Bahasa Inggris tetap menjadi bahasa cadangan pilihan. Perubahan tetap berupa draf hingga disimpan; membuang perubahan mengembalikan urutan tersimpan. Mode luring mengizinkan pengurutan bahasa pilihan, tetapi tidak mengubah keanggotaannya.

Pengaturan dan pendaftaran menggunakan tabel pemindahan yang sama. `createTransferTables` di `src/ui/reuse/transfer-tables.js` menampilkan setiap pasangan tabel serta menangani pemindahan dengan Enter dan Spasi, pemulihan fokus, dan urutan penyisipan. Pemanggil menyediakan katalog, pilihan, aturan kelayakan, dan fungsi perubahan. Tabel memakai `bindListDropzones` di `src/ui/reuse/dropzones.js` untuk seret bawaan, sentuhan, pena, penanda tujuan, dan penangkapan penunjuk. `cancel()` membersihkan gestur sebelum perenderan ulang; `dispose()` atau sinyal yang diberikan menghapus pendengar. Pembatalan, hilangnya penangkapan, Escape, perpindahan halaman, dan penempatan tidak valid tidak menerapkan perubahan. Kegagalan pemeriksaan kelayakan melepaskan gestur sebelum diteruskan; pelepasan penangkapan tidak menerapkan perubahan setelah pembatalan, penghentian pengendali, atau penggantian baris. Tutorial bahasa di Pengaturan mempertahankan sasaran daftar tersedia/pilihan dan menjelaskan alur seret lalu simpan yang sama.

### Pratinjau Gaya Pesan

Tampilan memperlihatkan percakapan fiktif berlabel di bawah Gaya Pesan. Contoh pesan masuk dan keluar memakai tampilan Messages dengan nama serta tanggal dan waktu setempat. Mengganti gaya menampilkan pilihan yang belum disimpan; Simpan menerapkannya dan Buang mengembalikan tata letak tersimpan. Panduan tampilan menyertakan pratinjau hanya saat tersedia. Contoh tidak memuat tautan, tindakan profil, tanda baca pesan, atau percakapan nyata. Jika Messages tidak tersedia, pemilih dan alur preferensi tetap dapat digunakan. Penggambaran ulang bagian mempertahankan pilihan tertunda, dan meninggalkan Pengaturan membatalkan penggambaran yang belum selesai.

Pratinjau Gaya Pesan memerlukan penyedia tampilan versi 2 yang siap. Jika Profile atau Messages tidak tersedia, hanya contoh yang disembunyikan; pemilih dan pilihan yang belum disimpan tetap dapat digunakan. Pilihan saat ini muncul otomatis saat penyedia pulih. Langkah tutorial pratinjau opsional mengikuti area terlihat yang sama. Rilis aset Settings yang sesuai bersama Messages 2.8.1 dan Profile 3.0.19.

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
