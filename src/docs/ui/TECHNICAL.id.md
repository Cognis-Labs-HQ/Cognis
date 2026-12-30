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

Halaman langsung khusus daring dapat mendaftarkan konten yang sudah terpasang melalui `ctx.capabilities.get("offline:registerLiveView")(root, { signal, active, view })`. Predikat bernilai benar hanya saat sesi langsung aktif; callback view mengembalikan elemen konten miliknya. Saat terputus, host mempertahankan pemasangan, menyembunyikan dan menonaktifkan interaksi pada konten, lalu melanjutkan setelah pemulihan koneksi dan sesi bersama untuk rute dan identitas yang sama. Ini tidak mengizinkan navigasi offline, menyimpan konten pribadi dalam cache, atau mengotorisasi permintaan. Pemilik melakukan pemeriksaan ulang tanpa perubahan dan mematuhi masa berlaku sesi server.

Router SPA memuat halaman yang dideklarasikan dan membatalkan mount yang tergantikan; URL langsung memakai titik masuk yang sama. Aset shell terpisah dari halaman milik gateway/adaptor.

Service worker menyimpan aset publik, bukan respons API pribadi atau dokumen terautentikasi. Sumber daya yang berubah dapat mengembalikan salinan cache sambil melakukan penyegaran jaringan sesuai permintaan, paling sering sekali per menit. Aset dengan hash konten memakai ulang data tetap. Pembaruan worker menunggu tab yang dikendalikan ditutup. Pemulihan koneksi menawarkan penyegaran terlindungi.

Peramban menentukan kuota penyimpanan bersama untuk situs. Worker menyimpan hingga 128 berkas publik opsional dengan ukuran maksimum 1 MiB per berkas, terpisah dari berkas awal dan revisi modul. Worker memeriksa ruang yang tersedia jika memungkinkan dan menjeda penulisan saat ruang menipis. Jika izin wajib tidak dapat disimpan, navigasi offline yang dilindungi tetap diblokir. Percobaan berikutnya memeriksa persetujuan terkini. Pembersihan cache mempertahankan salinan pribadi dan antrean perubahan. Saat menulis, worker memeriksa apakah berkas masih ada di cache agar penyegaran yang tertunda tetap mengikuti batas yang sama.

Salinan offline pribadi dan antrean perubahan terikat pada akun/sesi serta pemiliknya. Kode publik dalam cache tidak memberikan akses data. Banner, indikator pemuatan, dan popup mengikuti siklus hidup host; kegagalan penyedia dicatat melalui gateway.

`showToast()` membuat pemberitahuan dan mengembalikan fungsi untuk menutupnya tanpa menunggu `toast.css` selesai dimuat. Pemanggilan bersamaan menggunakan satu proses pemuatan. Setiap upaya memiliki batas waktu lima detik. Jika terjadi kesalahan atau batas waktu terlampaui, pemuat mencoba lagi satu kali. Pemuat hanya menghapus elemen `<link>` buatannya sendiri yang gagal memuat lembar gaya. Jika kedua upaya gagal, pemanggilan berikutnya memulai proses pemuatan baru. Fungsi panggil balik animasi melewati pemberitahuan yang sudah ditutup.

Pengiriman implisit formulir yang terikat ditangani di tempat tanpa meminta dokumen browser. Penangan pengiriman komponen tetap menerima kejadian tersebut. Pengalihan internal menggunakan router SPA; tujuan yang dirender server tetap menghormati keputusan perubahan belum tersimpan dan memeriksa kembali ketersediaan offline saat dilanjutkan.

`openPopup({ signal })` mengikat popup pada pemiliknya. Pembatalan sinyal menutup popup beserta konfirmasi pembuangan dan membersihkan pendengar, pewaktu, pelacakan formulir serta kunci gulir. Pembuangan pemilik tidak meminta untuk mempertahankan isi dari halaman atau identitas yang sudah tidak berlaku. Upaya pembatalan bersamaan berbagi satu keputusan.

Overlay halaman dipasang pada badan dokumen agar posisi viewport tidak dipengaruhi filter latar dan blok pembatas ruang kerja. Papan gambar tetap dibatasi area halaman yang terlihat dan mempertahankan posisi hasil seretan saat menggulir.

### Masa Aktif dan Tombol Menu

`openHamburgerMenu(button, { items, signal })` mengembalikan `Promise<string|null>`. `signal` opsional mengikat persiapan dan menu terbuka pada halaman atau komponen saat ini. Tangkap sinyal pemasangan tersebut sebelum menunggu hasil. Item aktif yang dipilih mengembalikan ID tindakan yang sudah ada; penutupan, pembatalan, penghapusan tombol pembuka, atau penggantian oleh pembukaan lebih baru mengembalikan `null`. Daftar kosong dan daftar tanpa tindakan aktif mengembalikan `null`. Pembatalan juga berlaku saat menunggu lembar gaya atau antrean menu. Memindahkan fokus dari tombol pembuka atau menu membatalkan pembukaan, termasuk saat menunggu lembar gaya atau giliran antrean. Kontrol lama yang masih disimpan tidak dapat memilih tindakan atau menutup menu lebih baru.

Menu tindakan memakai `ui:floatingMenus` dengan prioritas 50 dan menunggu reservasi tutorial berprioritas lebih tinggi melepaskan giliran. Jika reservasi berprioritas lebih tinggi mengambil alih menu yang sudah terbuka, menu ditutup tanpa mengembalikan fokus. Permukaan tertunda dan terbuka berbagi kepemilikan siklus hidup melalui `ui:transientSurfaces`; pemanggil dalam bundel dan yang disajikan langsung memakai kepemilikan yang sama. Pengguna dan Modul mempertahankan target tutorial dan penanganan tindakan yang ada. Kontrak UI bersama ini tidak memiliki versi paket tersendiri.

Pembukaan memfokuskan item aktif pertama. Panah Bawah dan Panah Atas berpindah di antara item aktif; Home dan End menuju item pertama dan terakhir. Escape menutup dan mengembalikan fokus hanya ke tombol pembuka yang masih berlaku dan terhubung. Tab menutup sambil mempertahankan perpindahan fokus normal. Penutupan melalui penunjuk di luar menu tidak mengembalikan fokus ke tombol pembuka. Tindakan nonaktif tidak dapat dipilih. Label terlokalisasi, nilai HTML yang telah di-escape, tampilan bahaya, dan posisi responsif yang ada tetap didukung.

Menu yang dibuka oleh kontrol di dalam dialog memakai delegasi kepemilikan fokus `ui:popupFocus` yang sudah ada. Navigasi menu dan Escape bekerja pada menu tanpa menutup dialog induknya. Memindahkan fokus ke kontrol lain di dalam dialog tersebut menutup menu dan mempertahankan fokus baru. Membuka dialog bersarang atau menutup induknya mencabut kepemilikan menu. Kontrak dialog tetap sama.

### Navigasi Papan Ketik Dialog

Setiap dialog memiliki judul aksesibel tersendiri, termasuk konfirmasi perubahan yang belum disimpan dan dialog beberapa halaman. Tab dan Shift+Tab tetap berada di dalam dialog aktif. Mempertahankan draf mengembalikan fokus ke editor; menutup dialog terakhir mengembalikan fokus ke kontrol pembukanya yang masih tersedia, atau ke halaman jika kontrol tersebut sudah hilang. Dialog kosong mempertahankan fokus hingga kontrol tersedia. Pembatalan saat navigasi melepaskan fokus dialog tanpa mengembalikannya ke halaman lama. Animasi penutupan tidak mempertahankan kendali papan ketik. Kontrol bersama ini juga berlaku untuk dialog yang dibuka dari tutorial terpandu.

### Masa Aktif Pembukaan Dialog

`onOpen` berjalan secara sinkron setelah dialog dipasang dan sebelum animasi pembukaan. Jika penyiapan awal melempar galat, `openPopup` menolak dengan galat yang sama setelah menghapus dialog yang gagal serta melepaskan fokus, pendengar peristiwa, timer, pelacak perubahan, dan hak penguncian gulirnya. Kegagalan penyiapan tidak meminta persetujuan pembatalan atau menampilkan konfirmasi buang perubahan. Penutupan atau pembatalan pemilik yang sudah menyelesaikan hasil tetap final. Promise yang dikembalikan fungsi inisialisasi tidak ditunggu.

Dialog induk yang aktif atau pembukaan yang lebih baru mempertahankan kepemilikan fokus dan gulirnya sendiri. Pratinjau Gambar memakai pembersihan yang sama jika penyiapan sinkronnya gagal; galat terjemahan tetap dinyatakan secara eksplisit. Animasi buka dan tutup normal, dialog wajib, callback tindakan, konfirmasi perubahan, dan callback halaman berulang mempertahankan kontrak yang ada. Galat callback halaman berikutnya bukan kegagalan pembukaan awal.

Target tutorial, ID pemilik dan penyelesaian, Berikutnya, Kembali, Mulai Ulang, dan pemutaran ulang tetap sama. Dialog anak yang gagal mengembalikan kepemilikan kepada tutorial induk aktif yang diterima; pembersihan tidak mendaftarkan dialog gagal sebagai target tutorial baru. UI bersama tidak memiliki paket atau manifes dengan versi tersendiri.

### Kontrak Tindakan Dialog

Enter dan Spasi mengaktifkan kontrol asli yang sedang difokuskan, sehingga Batal tidak memilih tindakan lain di bagian bawah dialog. Dialog perubahan yang belum disimpan mula-mula memfokuskan Batal yang aman; Buang menggunakan tampilan bahaya. Menahan Enter tidak mengulang aktivasi dialog. Tindakan yang sedang berjalan tidak dapat dikirim ulang; Tutup dan Batal yang dipilih secara langsung tetap tersedia. Kontrol lama atau dialog yang sedang ditutup tidak dapat memanggil tindakan.

Enter biasa pada kolom teks, pencarian, email, URL, telepon, atau kata sandi satu baris di luar formulir asli menggunakan tindakan bawah pertama yang tersedia dengan `variant: "confirm"`. Deskriptor tindakan saat ini menyatakan hasil konstruktif tersebut; kelas CSS dan ID tindakan tidak memberikan kewenangan sebagai tindakan bawaan. Pemanggil harus menandai akibat merusak sebagai `cancel` dan penutupan aman sebagai `neutral`. Pengiriman formulir asli, tombol, tautan, area teks, konten yang dapat diedit, pilihan, kontrol gabungan, kombinasi tombol, dan komposisi IME mempertahankan perilakunya sendiri. Kontrol yang dinonaktifkan, tersembunyi, inert, atau telah dihapus tidak memenuhi syarat.

Bagian bawah awal maupun setelah pergantian halaman menggunakan `button type="button"` asli dengan tepat satu kelas akibat bersama. Tindakan netral, termasuk Selesai, mempertahankan tampilan netral khusus dialog serta memakai aturan pembungkusan teks dan target sentuh bersama. Halaman dapat menambah atau menghapus bagian bawah; tindakan pada isi pengganti memakai siklus hidup callback yang sama. Target tutorial, label, ID penyelesaian, dan perilaku pengulangan tetap sama; Berikutnya dan Kembali mempertahankan tindakan papan ketiknya sendiri. Dialog host bersama tidak memiliki versi komponen atau manifes tersendiri.

Kontrol penyelesaian terdaftar pada isi boleh sengaja disembunyikan dan diaktifkan secara programatis, seperti pada verifikasi email. Kontrol tersebut tidak pernah menjadi tindakan papan ketik bawaan dan tetap mengikuti pemeriksaan aktif, inert, tindakan tertunda, serta masa hidup dialog.

Dialog pembuat formulir dengan `includeSubmitButton: false` menyatakan `data-form-submit="external"`. Kolomnya dapat memakai tindakan bawah yang konstruktif, dan callback tindakan tetap bertanggung jawab atas validasi. Tombol kirim asli atau masukan gambar yang terkait dengan formulir itu didahulukan, termasuk kontrol di luar elemen formulir.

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

### Hasil tindakan modul

Aktifkan dan Nonaktifkan tetap sibuk selama permintaan perubahan dan pemeriksaan status lanjutannya berjalan. Pembacaan status menetapkan status yang diamati saat ini, bukan membuktikan bahwa permintaan ini diterapkan. Meninggalkan halaman Modul tidak membatalkan perubahan yang sudah dikirim. Halaman lama tidak boleh menampilkan umpan balik terlambat atau mengubah tampilan pengganti. Pergantian akun membatalkan wewenang pekerjaan antrean dan hasil terlambat. Respons yang hilang memicu satu pembacaan status baru dengan batas lima detik, tanpa mengulangi perubahan secara otomatis. Jika hasil belum pasti, Periksa status menggantikan tindakan modul. Pembacaan berikutnya dan kunjungan SPA tetap mengunci tindakan jika status yang diamati masih berlawanan. Tindakan kembali hanya setelah status yang diminta diamati. Panduan penyiapan opsional dan pembaruan katalog yang dibatalkan tidak mengubah aktivasi yang telah dikonfirmasi menjadi penolakan. Pembatalan konfigurasi wajib tetap membatalkan aktivasi satu kali. Jika respons pembatalan hilang, hasilnya dicocokkan sebagai nonaktif hanya ketika pembacaan otoritatif menunjukkan status nonaktif. Jika tidak, hasilnya tetap belum pasti.

Tutorial marketplace menyertakan Periksa status hanya jika kontrolnya tersedia dan melewati tindakan biasa ketika hasil belum pasti. Identitas pemilik dan penyelesaian serta masa aktif popup dan tutorial konfigurasi tetap dipertahankan. Halaman Modul tidak memiliki paket komponen atau manifes berversi tersendiri. Versi dan hash API, Core, serta penyedia opsional tidak berubah.

Peristiwa hasil rekonsiliasi ditandai observed-state, berbeda dari acknowledged-response. Status yang diamati tidak membuktikan bahwa permintaan ini diterapkan. API tidak menyediakan tanda terima operasi yang persisten. Kepemilikan klien yang belum terselesaikan dipertahankan antar-mount SPA, bukan setelah pemuatan ulang browser penuh. Setelah itu hanya status server saat ini tersedia; hasil akhir permintaan sebelumnya belum dapat dipastikan.

Modul tidak dapat memenuhi dependensi selama tindakan modul masih berjalan atau hasilnya belum pasti, termasuk penonaktifan dan pembatalan penyiapan. Tindakan berulang dan kunjungan SPA mempertahankan batasan ini, dan aktivasi dalam antrean memeriksa kesiapan lagi saat mulai dijalankan tanpa mengulangi pilihan dependensi opsional. Aktivasi yang diamati tetap berbeda dari penyiapan yang selesai; pembatalan yang ditolak juga membuat penyiapan belum selesai. Menyimpan pengaturan dapat mengonfirmasi penyiapan, tetapi tidak menyelesaikan ketidakpastian perubahan. Status nonaktif yang diharapkan dan dibaca secara otoritatif memungkinkan aktivasi eksplisit biasa.

Pengaturan serta tindakan pembaruan dan pergantian kanal memakai pemeriksaan akun, status sibuk, dan hasil yang sama, termasuk aktivasi sementara, penonaktifan, dan pembatalan. Setiap aktivasi dan pemulihan memeriksa kembali dependensi yang dipilih. Pemulihan setelah instalasi hanya diizinkan setelah penolakan pengajuan yang pasti atau hasil akhir pekerjaan yang telah dikonfirmasi. Respons pengajuan atau status yang hilang serta tanda terima pekerjaan yang tidak tersedia tetap belum pasti, tanpa pemulihan atau pengulangan. Instalasi dengan hasil yang hilang tetap diblokir selama sesi halaman. Periksa status memperbarui katalog, tetapi tidak membuktikan pekerjaan telah selesai. Pemuatan ulang penuh membuang ketidakpastian lokal ini tanpa membuktikan penyelesaian; tanda terima persisten dan pemulihan setelah pemuatan ulang penuh tidak tersedia.

### Batalkan Sebelum Pengiriman

Klien luring UI bersama meneruskan AbortSignal pemanggil melalui tahap permintaan terdaftar, pembacaan antrean tertunda, dan penantian pengiriman. Pembatalan sebelum permintaan jaringan atau penulisan antrean permanen dimulai mencegah tindakan baru tersebut. Kotak keluar memeriksa pembatalan lagi di dalam kunci penyimpanannya.

Kontrak tambahan adalah `deliverOrQueue(ctx, owner, id, payload, send, { signal } = {})` dan `outbox.submit(owner, id, payload, { signal } = {})`. Pemanggil tanpa sinyal dan pemutaran ulang tersimpan tetap berperilaku sama. Pembatalan kemudian tidak pernah menghapus catatan antrean yang diterima atau membatalkan permintaan yang sudah dikirim. Konfirmasi yang hilang dapat membuat hasil tidak pasti dan tidak boleh memicu pengiriman ulang tanpa pemeriksaan.

Kontrak ini dimiliki aset UI bersama, bukan paket gateway atau adaptor. Rilis aset bersama yang diperbarui bersama Profile 4.0.1. Profil, Pesan, Kalender, dan email Notify memakai klien HTTP bersama; gambar Study, pustaka, favorit, dan Flashcards juga memakai pembantu pengiriman opsional. Panggilan tanpa sinyal mempertahankan kontrak yang ada. Perilaku waktu jalan Kalender tidak disesuaikan secara khusus.

### Kontrak Pemilihan Pencarian

Pilih hasil dengan penunjuk atau Enter, lalu tunggu tindakannya selesai. Setiap popup hanya mengizinkan satu callback pemilihan selama proses berjalan. Selama pemilik Pencarian masih aktif, galat yang dilempar atau promise yang ditolak mempertahankan kueri, kategori, dan pilihan jamak serta menampilkan toast terjemahan. Periksa tujuan sebelum mencoba lagi: pesan kegagalan tidak membuktikan bahwa operasi belum dikirim. Hasil yang tidak lagi tersedia meminta Anda mencari kembali.

`openSearchPopup` dan `createSearchBar` menerima `signal` opsional dan memberikan konteks pemilihan sebagai argumen kedua callback, termasuk `context.signal`. Callback sinkron dan hasil sukses `undefined` mempertahankan perilakunya; promise ditunggu sebelum popup ditutup setelah sukses. Hanya `false` yang menjadi hasil pembatalan tambahan untuk membiarkan Pencarian terbuka tanpa galat selama pemiliknya masih aktif. Tindakan bagian bawah memakai aktivasi `click` asli, termasuk aktivasi papan ketik dan browser; `mousedown` tidak memanggil callback pemilihan.

Tutup, Escape, perpindahan rute atau pelepasan halaman, berakhirnya masa aktif penyedia, dan pergantian akun membatalkan kewenangan penyelesaian UI yang tertunda. Membatalkan registrasi penyedia hasil membatalkan kewenangan pemilihan miliknya. Penyelesaian lama tidak dapat menutup popup pengganti atau menampilkan pesan terlambat, tetapi pembatalan tidak dapat mengurungkan operasi yang sudah dikirim. Pemanggil harus memberikan sinyal masa aktifnya dan mematuhi sinyal callback sebelum mengirim pekerjaan.

Pemilihan pada bilah navigasi meneruskan hasil `false` dari `navigateTo` sebelum pelepasan rute, sehingga Pencarian tetap terbuka tanpa galat jika navigasi ditolak. Setelah `route-will-change` atau `pagehide` terjadi, Pencarian ditutup sebagai pembatalan siklus hidup meskipun halaman tujuan kemudian gagal dimuat. Umpan balik hasil selanjutnya menjadi tanggung jawab tujuan atau router, bukan popup Pencarian yang sudah ditutup.

Tutorial ruang kerja menjelaskan pemilihan, penantian, dan percobaan ulang yang aman, dengan tetap mempertahankan target, ID penyelesaian, Berikutnya, Kembali, dan pemutaran ulang. Pencarian merupakan UI bersama tanpa paket atau manifes berversi tersendiri.

### Bantuan Kontekstual

Gunakan `renderInfoTooltip(localizedText, localizedLabel, optionalId)` di samping label atau judul yang ada. Ambil teks bantuan dan label tombol dari katalog XML pemiliknya; gunakan teks biasa untuk deskripsi. Komponen bantuan bersama ini tidak memiliki versi komponen tersendiri.

Arahkan penunjuk ke tombol informasi atau fokuskan tombol untuk membaca bantuan. Bantuan tetap terbuka selama tombol memiliki fokus atau penunjuk berada di tombol maupun panel. Memasuki tombol bantuan lain memilih penjelasan tersebut; saat meninggalkannya, penjelasan lain yang masih difokuskan atau ditunjuk akan muncul kembali. Escape menutup bantuan tanpa memindahkan fokus atau menghentikan penangan Escape lainnya. Interaksi yang ditutup harus berakhir sebelum tombol tersebut dapat membuka bantuan lagi. Menggulir dan mengubah ukuran tetap menutup panel.
Saat fokus papan ketik mengganti penjelasan sementara penunjuk tetap di panel bersama, interaksi penunjuk tersebut menjadi milik penjelasan yang baru ditampilkan sampai penunjuk meninggalkan panel atau bantuan ditutup.

Panel yang tidak dapat menerima fokus menggunakan `role="tooltip"`; tombol aktif menambahkan ID panel ke `aria-describedby` tanpa mengganti deskripsi lain. Menghapus tombol menutup bantuannya. Penggantian dokumen melepaskan pendengar dan pengamat lama, dan meninggalkan halaman membersihkan bantuan aktif. Panel tetap bertema mempertahankan aturan penempatannya serta menjembatani celah dengan area penunjuk transparan, tanpa pemanggilan balik tertunda.

### Validasi Formulir

Kolom yang telah diperiksa dan dinyatakan tidak valid memiliki `aria-invalid="true"`. Atribut `aria-describedby` menghubungkan kriteria terjemahan yang belum terpenuhi, bersama deskripsi yang diberikan pemanggil. Setelah kolom diperbaiki, pembuat formulir hanya menghapus status tidak valid dan rujukan deskripsinya sendiri. Kontrol yang belum disentuh dan kriteria yang belum dapat ditentukan (`null`) tidak mendapat status ARIA tidak valid sebelum diperiksa. Aturan kolom wajib, opsional, dan nilai hasil validasi tetap berlaku; validitas bawaan peramban dan pemilihan tab tetap terpisah dari kriteria khusus.

Setiap kriteria yang ditampilkan memiliki ID unik, termasuk saat beberapa formulir menggunakan nama kolom yang sama. `detach()` pada pengontrol dan sinyal pembatalan pengaitan menghapus pendengar peristiwa dan status ARIA miliknya; pemanggilan validasi secara eksplisit tetap tersedia. Pemilik halaman dan dialog harus mengakhiri pengaitan saat masa aktif formulir berakhir. Perilaku tampilan ini tidak mencatat nilai kolom.

Perubahan `aria-invalid` oleh pemanggil, termasuk penghapusan, tetap dipertahankan setelah pemeriksaan tidak valid berikutnya serta perbaikan atau pembersihan. Penulisan nilai `true` yang sama oleh pemanggil tidak dapat dibedakan dari nilai pembuat formulir yang sudah ada. Jika kriteria khusus mengakhiri pengaitan, pemeriksaan kolom atau seluruh formulir yang terputus tetap mengembalikan hasil validasinya, tetapi tidak memperbarui tampilan setelah pembersihan. Pemanggilan validasi secara sengaja setelah pembersihan memulai pemeriksaan baru yang dapat dibersihkan kembali.

### Cakupan tutorial

Ikuti persyaratan kolom, perbaiki kriteria yang belum terpenuhi, lalu coba kembali tindakan pada formulir. Tutorial administrasi pendaftaran dan Keamanan mempertahankan kontrol, target, ID penyelesaian, dan navigasi yang ada. Panduan Keamanan sudah menjelaskan persyaratan kata sandi, konfirmasi, dan pembatalan. Validasi bersama tidak menambah tindakan atau langkah tutorial. UI bersama tidak memiliki paket atau manifes dengan versi tersendiri.

### Tindakan Email Pengaturan

Jadikan utama memakai gaya tindakan konstruktif dan Hapus memakai gaya destruktif. Keduanya berbagi satu penguncian selama tindakan berlangsung di seluruh daftar email, termasuk saat halaman yang sama digambar ulang. Penolakan, perubahan yang diakui, perubahan dalam antrean, dan hasil yang belum dikonfirmasi memiliki notifikasi lokal yang berbeda. Perubahan tersimpan tidak dilaporkan gagal hanya karena pemuatan ulang daftarnya gagal. Keluar dari halaman, berganti akun, atau menghapus penyedia meniadakan notifikasi penyelesaian yang sudah tidak berlaku.

Segarkan memeriksa daftar tanpa mengulangi perubahan. Hasil yang diakui atau belum diketahui memakai pembacaan khusus daring tanpa penyanggaan melalui klien publik Notify dengan `cache: "no-store"`. Pembacaan ini tidak memakai respons tersimpan, pembacaan tertunda bersama, atau proyeksi antrean keluar. Daftar yang valid harus menunjukkan penghapusan atau pilihan utama yang diminta sebelum penguncian dilepas. Hasil dalam antrean tetap memakai daftar proyeksi biasa Notify dan tidak dinyatakan sudah dikonfirmasi server. Pembacaan pemulihan yang gagal, tidak valid, luring, atau belum berubah mempertahankan penguncian dan petunjuk. Jika hasil belum dapat dipastikan, buka kembali Pengaturan dan periksa daftar sebelum memulai perubahan baru. Penguncian ini hanya berlaku pada halaman saat ini; membuka ulang tidak membuktikan hasil sebelumnya, dan tidak ada bukti perubahan permanen yang ditambahkan.

Tutorial Umum mempertahankan target daftar email, pemilik, dan ID penyelesaiannya untuk daftar berisi maupun kosong. Petunjuk tindakan tertunda, antrean, dan Segarkan diperbarui dalam keempat bahasa. Penanganan verifikasi, pengiriman ulang, Tambah, kata sandi, dan tindakan siklus akun tetap sama. Aset UI bersama tidak memiliki versi paket terpisah.

### Label Kontrol Administrasi

Bagian Keamanan menghubungkan batas waktu sesi, mode validasi, dan sakelar persetujuan dengan judul terjemahan yang terlihat. Nilai angka tetap memakai nama batas waktu sesi masuk bawaan; pemilih Satuan menyertakan konteks tersebut beserta labelnya sendiri. Tombol informasi berada di luar label kontrol. Nilai keamanan tetap mengikuti alur Simpan dan Buang yang sudah ada.

Gaya sakelar bersama tetap mengekspos kotak centang asli alih-alih memakai `display: none`, dengan garis fokus pada penggeser yang terlihat. Ini juga berlaku untuk Siaran, yang label dan draf dalam memorinya tidak berubah. Status tercentang dan nonaktif asli tetap menjadi acuan; ukuran baris komponen dan aturan perlindungan sakelar tetap dipertahankan.

### Masa Aktif Pilihan Karusel

Karusel horizontal menjaga urutan pilihan, status ditekan, dan jumlah pilihan tetap selaras. Karusel dengan pengenal yang sama menggabungkan nilai yang dipilih, sedangkan tindakan Tambah dapat menambahkan item tanpa memilihnya. Pratinjau melalui fokus dan penunjuk tetap dimiliki oleh karusel yang terpasang.

Teruskan `AbortSignal` milik pemilik ke `mountHorizontalCarousels`. `onActivate` dapat langsung mengembalikan nilai dan label item atau menyelesaikannya melalui promise; hasil `false` membatalkan pemilihan. Hasil sinkron tetap diproses secara sinkron. Setelah sinyal dibatalkan, hasil aktivasi yang masih tertunda tidak boleh mengubah pengenal, label, pilihan, status ARIA, atau penghitung, maupun memberi tahu pemilik yang telah berakhir melalui `onChange`. Pembatalan di dalam callback aktivasi, pengurutan, atau perubahan juga menghentikan pekerjaan widget berikutnya sehingga pemasangan baru pada elemen akar yang sama tetap terjaga. Sinyal yang sudah dibatalkan saat pemasangan tidak mengubah elemen akar. Hal ini tidak membatalkan atau mengembalikan pekerjaan yang dilakukan di dalam callback pemilik.

Tutorial pembuatan yang ada mempertahankan target isi editor, bagian, dan bagian bawah, pengenal penyelesaian, serta alur Berikutnya, Kembali, dan pengulangan. Pemilihan karusel tidak menambah panduan atau tindakan tersendiri. Aset karusel bersama tidak memiliki versi paket komponen terpisah.

### Persiapan Dialog

`openPopup` yang sudah dibatalkan mengembalikan `null` tanpa mengambil sumber daya. Pembatalan selama persiapan stylesheet atau bahasa juga segera mengembalikan `null`, tanpa membatalkan pembukaan lain atau inisialisasi bahasa bersama. Pembukaan yang gagal atau dibatalkan tidak mengambil dialog, fokus, atau kunci gulir. Kegagalan bahasa tetap dilaporkan secara eksplisit dan memungkinkan percobaan inisialisasi berikutnya.

Gaya dialog berbagi `ui:popupPreparation` antara pemanggil bundel dan pemanggil yang dimuat langsung. Setiap pembukaan eksplisit berbagi satu percobaan dengan batas lima detik, termasuk hingga satu detik untuk stylesheet lengkap dalam cache atau pembaruan cache yang sedang berlangsung. Pembacaan cache yang tidak tersedia, tidak sehat, kosong, ditolak, atau macet beralih ke jaringan dalam percobaan tersebut. Tautan yang sudah dimuat digunakan kembali; tautan tertunda diamati. Kegagalan hanya menghapus tautan milik pemuat, mempertahankan tautan yang diadopsi, dan mengecualikan tautan gagal dari percobaan berikutnya. Batas waktu dan kegagalan pemuatan menolak `openPopup`, bukan melaporkan penutupan atau membuka dialog pemblokir tanpa gaya. Pemanggil aktif menerima satu toast kesalahan terlokalisasi per percobaan gagal. Pemanggil yang dibatalkan tidak menampilkan pemberitahuan terlambat. Pembukaan eksplisit berikutnya mencoba lagi; tidak ada pengulangan otomatis.

`primePopupStylesheet()` tetap memperbarui stylesheet lengkap untuk pemulihan luring, menggabungkan pembaruan bersamaan, dan mencatat kegagalan tanpa menolak. Pembaruan dibatasi lima detik. Operasi terlambat tidak dapat memasang atau mengganti gaya DOM setelah batas waktu; penulisan Cache Storage yang sudah diserahkan ke peramban tidak dapat ditarik kembali. Kegagalan persiapan cache tidak menonaktifkan pemulihan dialog berikutnya. Pratinjau berjangkar mempertahankan pengontrol sinkron, menangani kegagalan persiapan, menyembunyikan pratinjau gagal, dan mencoba lagi pada `show` berikutnya; `hide` dan `destroy` mencegah pemberitahuan terlambat. Penanganan kesalahan waktu jalan yang ada mengenali kegagalan stylesheet milik pemuat tanpa melaporkannya secara rekursif.

Target tutorial, ID penyelesaian, tindakan, Berikutnya, Kembali, Mulai Ulang, dan pemutaran ulang tidak berubah. Kontrak fokus dialog yang terlihat, dialog bertingkat, konfirmasi pembuangan, tindakan, batas waktu, dan pemulihan tetap sama. UI bersama tidak memiliki versi paket tersendiri.

Batas lima detik hanya berlaku untuk percobaan stylesheet, bukan seluruh persiapan `openPopup`. Inisialisasi bahasa yang ketat mempertahankan masa hidupnya tanpa batas waktu baru; proses ini dapat menunda pemberitahuan kegagalan terlokalisasi dan penolakan, tetapi sinyal pembukaan tetap segera membatalkan. Pratinjau berjangkar yang berhasil tidak menginisialisasi sumber daya bahasa dialog.

### Gestur jendela mengambang

`ui:makeFloatingWindow`

Perilaku bersama: [Kontrol Mengambang](/docs/focus-control/technical).

Pembatalan pemanggil atau penghapusan penyedia menghentikan pratinjau gambar yang tertunda tanpa menunggu persiapan bahasa atau stylesheet popup. Hasil persiapan yang terlambat tidak membuka kembali penampil yang dibatalkan atau menampilkan pesan kegagalannya. Pemanggil lain tetap berbagi persiapan secara normal.

Tindakan open publik ditolak dengan AbortError saat dibatalkan; penutupan yang disengaja tetap selesai secara normal. Mengganti thumbnail dengan sinyal pemanggil yang masih aktif mempertahankan tampilan gambar aslinya. Tanpa sinyal pemanggil, penampil tetap dimiliki penyedia; perubahan rute yang tidak terkait tidak menutupnya. URL gambar tetap dimiliki pemanggil. Target dan tindakan tutorial Library yang ada tidak berubah; pembatalan tidak menambah langkah pengguna.

### Tombol Konten Terstruktur

Gunakan `renderStructuredContent(groups)` dari `src/ui/reuse/structured-content.js` untuk kontribusi deklaratif Pengaturan dan Administrasi. Sediakan teks dan label aksesibilitas yang dilokalkan oleh komponen pemilik.

```js
renderStructuredContent([
    {
        items: [
            {
                type: "button",
                id: "inspect",
                text: inspectLabel,
                variant: "neutral",
            },
        ],
    },
]);
```

Deskriptor tombol memetakan `variant: 'confirm'` ke `btn-confirm` dan `variant: 'danger'` ke `btn-cancel`. Varian yang dihilangkan, `neutral`, dan nilai lainnya menggunakan `btn-neutral`; nilai yang tidak dikenal tidak ditolak. Setiap tombol memiliki tepat satu kelas konsekuensi selain `structured-content__button` dan `btn-animated`. Pemilik memilih varian pembuatan atau penghapusan secara eksplisit; label dan ID tidak pernah menentukan konsekuensi.

`type="button"` bawaan, teks dan atribut yang di-escape (`id`, `name`, `ariaLabel`, `disabled`, `checked`), grup, serta pemisah tetap dipertahankan. Renderer mengembalikan markup tanpa menjalankan tindakan atau mengirim formulir. Penanganan peristiwa dan status nonaktif sementara tetap menjadi tanggung jawab pemanggil; deskriptor tidak menyediakan API pemuatan atau kelas bebas. Host harus memuat gaya tombol bersama dan konten terstruktur yang sudah tersedia. Kelas baku mengikuti aturan bersama untuk pembungkusan teks, pewarisan fon, dan ukuran bagi perangkat penunjuk kasar.

Panduan Pengaturan dan Administrasi mempertahankan target serta alurnya: renderer ini tidak menambahkan tindakan atau langkah tutorial. Pemilik kontribusi tetap bertanggung jawab atas tindakan dan panduannya sendiri.

### Aksi tata letak native

Perilaku bersama: [Page Composer](/docs/page-composer/technical).

### Pilihan menu samping

Kapabilitas `ui:sideMenu` menyediakan `createSideMenu` untuk pilihan berkelompok. Setiap item dirender sebagai `button type="button"` bawaan: pemilihan memperbarui status aktif, memanggil `onSelect` dengan ID item, dan menggulir ke `targetId` opsional tanpa mengirim formulir yang membungkusnya. Label dan pengenal di-escape. Tautan navigasi tetap menjadi tanggung jawab pemanggil.

Berikan sinyal pembatalan masa hidup pemilik ke `mount(root, { signal })` dan batalkan sebelum memasang ulang. Grup yang dapat dilipat menyimpan status terbukanya di bawah `storageKeyPrefix`; grup tetap tidak memiliki pengalih. Panduan Dokumentasi, Catatan Perubahan, Kartu Belajar, dan Pustaka mempertahankan target navigasi dan langkah yang ada.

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
