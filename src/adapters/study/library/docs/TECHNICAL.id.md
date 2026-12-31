# Referensi Teknis

Antarmuka publik dan aturan operasional Pustaka Pembelajaran.

## Antarmuka

### Kontrak API HTTP

Semua jalur di bawah relatif terhadap `/api/v1/study/library`. Rute terlebih dahulu meminta sesi terautentikasi; layanan memakai akun dan peran sesi, bukan aktor dari klien. Respons JSON yang berhasil memakai `{data: ...}`; pembacaan biner langsung mengembalikan byte. Masukan JSON harus berupa objek dan dibatasi 5 MiB. `location` adalah `{scope: "global" | "class" | "user", scopeId?: string}`; layanan memvalidasi tujuan dan akses. `entry` adalah `LibraryEntryInput` dengan `schemaId`, `layer`, `label` wajib serta bidang dan relasi sesuai skema. Tipe dan kapabilitas pemilik didefinisikan di `types.ts` dan `contracts.ts`.

| Metode dan jalur                              | Masukan                                                                   | Status dan data berhasil                                         |
| --------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /schemas`                                | `language?`                                                               | `200 LibrarySchema[]`                                            |
| `GET /forms`                                  | —                                                                         | `200 LibraryFormContribution[]`                                  |
| `GET /locations`                              | `language?`                                                               | `200 {readable: LibraryLocation[], writable: LibraryLocation[]}` |
| `GET /entries`                                | `scope?, scopeId?, schemaId?, layer?, entryId*, sourceRecordId*`          | `200 LibraryEntry[]`                                             |
| `GET /entries/:id`                            | —                                                                         | `200 LibraryEntry`                                               |
| `POST /entries`                               | `{location, entry}`                                                       | `201 LibraryEntry`                                               |
| `PUT /entries/:id`                            | `{entry}`                                                                 | `200 LibraryEntry`                                               |
| `POST /entries/deletion-plan`                 | `{entryIds: string[]}`                                                    | `200 {entryIds, entries: {id, label}[]}`                         |
| `DELETE /entries`                             | `{entryIds: string[], blacklistContentHashes: boolean}`                   | `200 {deleted, entryIds}`                                        |
| `GET /entries/:id/trace`                      | —                                                                         | `200 {entry, references, usedBy}`                                |
| `GET /viewed-entries`                         | —                                                                         | `200 string[]`                                                   |
| `PUT /viewed-entries`                         | `{entryIds: string[]}`                                                    | `200 {entryIds}`                                                 |
| `POST /import`                                | `{location, document}`                                                    | `201 {entries, ids}`                                             |
| `POST /resolve`                               | `{location, entry: {schemaId, schemaVersion?, layer, label}}`             | `200 LibraryResolutionProposal[]`                                |
| `GET /lookup/providers`                       | `schemaId, schemaVersion?, layer`                                         | `200 {id, metadata, fields?, capabilities?, searchable?}[]`      |
| `POST /lookup`                                | `{providerId, entry: {schemaId, schemaVersion?, layer, label, refresh?}}` | `200 LibraryLookupSuggestion[]`                                  |
| `GET /dictionary/providers`                   | `language?`                                                               | `200 {id, metadata, schemaId, layers}[]`                         |
| `POST /dictionary/search`                     | `{providerId, schemaId, query}`                                           | `200 {query, cached, cachedAt, results}`                         |
| `POST /definitions/localize`                  | `{translations, languages}`                                               | `200 {translations, missingLanguages}`                           |
| `GET /push-requests`                          | `status?`                                                                 | `200 LibraryPushRequest[]`                                       |
| `POST /push-requests`                         | `{entryId, destination}` / `{entryId, proposedEntry}`                     | `201 LibraryPushRequest`                                         |
| `PATCH /push-requests/:id`                    | `LibraryEntryInput`                                                       | `200 LibraryPushRequest`                                         |
| `PUT /push-requests/:id`                      | `{decision: "approved" \| "rejected"}`                                    | `200 LibraryPushRequest`                                         |
| `DELETE /push-requests/:id`                   | —                                                                         | `200 LibraryPushRequest`                                         |
| `POST /entries/:id/merge`                     | `LibraryEntryInput`                                                       | `200/201 {entry, request?}`                                      |
| `POST /entries/:id/relocate`                  | `{destination}`                                                           | `200 {entry} / 201 {request}`                                    |
| `POST /entries/:id/move-to-personal`          | —                                                                         | `201 LibraryPushRequest`                                         |
| `PUT /images`                                 | `Content-Type + bytes`                                                    | `201 {value}`                                                    |
| `DELETE /images`                              | `{value}`                                                                 | `200 {discarded}`                                                |
| `GET /entries/:id/images/:field/:index`       | —                                                                         | `200 bytes`                                                      |
| `GET /push-requests/:id/images/:field/:index` | —                                                                         | `200 bytes`                                                      |
| `GET /assets/:publisher/:pack/:version/:path` | —                                                                         | `200 bytes`                                                      |
| `PUT /audio`                                  | `Content-Type + bytes`                                                    | `201 {value}`                                                    |
| `GET /entries/:id/audio/:field`               | —                                                                         | `200 bytes`                                                      |
| `POST /entries/:id/audio/:field`              | `{transformation?, refresh?: boolean}`                                    | `200 bytes`                                                      |

Parameter kueri opsional ditandai `?` dan yang dapat diulang `*`. Nilai bawaan `scope` adalah `global`; ID jalur dikodekan dalam URL. Pada `POST /push-requests`, nilai `proposedEntry` yang tidak null dan bernilai benar memilih permintaan sunting serta mengabaikan `destination`; jika tidak, `destination` menentukan promosi. Nilai status: `pending`, `approved`, `rejected`, `withdrawn`.

Daftar dan detail disaring menurut pendaftaran bahasa akun saat ini, termasuk administrator. Pencarian kamus tanpa pendaftaran menampilkan hasil penyedia tanpa kecocokan Pustaka khusus akun. Rencana penghapusan hanya baca; penghapusan memerlukan pilihan daftar blokir Boolean eksplisit. Permintaan peninjauan bukan mutasi yang diterapkan; penggabungan dan pemindahan dapat langsung mengembalikan hasil (200) atau membuat permintaan (201).

Pembacaan media mengembalikan tipe MIME tersimpan, panjang byte, dan `X-Content-Type-Options: nosniff`. Gambar dan aset paket memakai `Cache-Control: private, no-store` serta `Content-Security-Policy: sandbox; default-src 'none'`; audio entri memakai `private, no-cache`. Kedua unggahan menerima byte mentah dengan tipe MIME yang didukung dan batas 5 MiB. Layanan memvalidasi akses dan format media; unggahan gambar mengembalikan referensi berkas sementara.

Kesalahan memakai `{error: {code, ...}}`: 400 untuk kesalahan validasi yang dikenali, 401 tanpa autentikasi, 403 untuk operasi terlarang atau tidak dapat diedit, 404 jika sumber daya tidak ditemukan, 409 untuk konflik yang dikenali dengan ID konflik valid atau audio yang berubah, 413 untuk data terlalu besar, 502 untuk kegagalan penyedia Jisho yang dikenali, serta 500 dengan `request_failed` untuk kegagalan tak terduga. Pemetaan tepat terdapat di `routes/failures.ts`. Detail yang hilang atau tidak diizinkan mengembalikan `not_found`.

### Resolusi, API, dan UI

Anak bersarang tetap tersedia sebagai subpohon lengkap: mengarahkan penunjuk atau memfokuskan anak yang terbuka menampilkan semua anak langsungnya tanpa menutup jalur saudara. Petunjuk tekan lama tampil dalam satu baris terpotong di area bawah kartu yang disediakan saat diarahkan, sehingga teks bantuan yang membungkus tidak menutupi isi pratinjau. Kartu anak yang diarahkan mempertahankan permukaan terangkat yang sepenuhnya opak agar kartu di bawahnya tidak terlihat menembus.

Resolver `grapheme` memakai grafem Unicode, sedangkan `longest-match` memakai blok yang dipisahkan secara eksplisit. Keduanya mengembalikan usulan dan unit yang belum terselesaikan tanpa membuat entri diam-diam. Penyedia lookup dipasang melalui `registerLookupProvider`, mengembalikan saran berperingkat beserta asalnya, dan dapat dilepas melalui callback registrasi. Pembuatan, resolusi, dan lookup mengikuti flow ctx bernama.

Gateway Study menyediakan penemuan skema, daftar, pembuatan, detail, penelusuran dua arah, pratinjau resolusi, dan saran lookup. UI berbasis skema menyembunyikan lapisan definisi dan partikel yang bersifat internal dari penjelajahan langsung. Lapisan yang dapat dijelajahi memakai tab, filter metadata, kartu entri, pil metadata, dan ikon cakupan. Detail popup pakai ulang menampilkan definisi dan makna di bawah judul entri yang lebih besar. Unsur penyusun yang dikenali, termasuk partikel kalimat, muncul sebagai subkotak yang dapat dinavigasi di dalam judul tersebut alih-alih bagian Komponen terpisah; detail partikel tetap hanya-baca. Referensi berbasis resolver hanya ditampilkan sebagai kotak sorotan yang dapat dinavigasi; judul relasi dan operator komposisi yang berulang dihilangkan. Label unsur dan pelafalan disajikan melalui kontrak item judul dan judul sekunder popup; isi detail tidak pernah mengulanginya melalui wadah pelafalan atau komponen terpisah. Contoh penggunaan hanya tampil pada entri yang dirujuk langsung oleh rekaman berurutan, tidak pernah secara transitif melalui entri terkait lain. Filter metadata tampil sebagai pil yang langsung diterapkan dan memakai grup detail skema jika disediakan modul. Akses global, pengguna, dan kelas tetap ditegakkan pada batas layanan. Pemfilteran metadata hanya mengevaluasi kartu dasar yang membawa nilai filter terserialisasi sehingga kartu varian mengambang tidak meneruskan nilai tak terdefinisi ke penguraian JSON. Kartu karakter yang memiliki varian menampilkan petunjuk tekan lama yang terlokalisasi saat diarahkan dan hanya membuka kartu anak setelah ambang tahan tercapai. Grup tetap terbuka selama fokus berada pada induk atau anak dan menutup saat kehilangan fokus. Relasi varian tidak diulang dalam bagian detail khusus. Kartu anak yang dibuka memakai panah arah serta garis tepi hijau, dengan jarak dari induknya yang sama seperti jarak antarkartu biasa.

Pemilik konten, administrator, dan pemilik sistem dapat memilih beberapa entri yang terlihat lalu menghapusnya secara permanen beserta relasinya. Konten modul yang dihapus dipulihkan melalui siklus pengaktifan modul saat tidak ada. Konfirmasi penghapusan juga dapat memasukkan hash konten terpilih ke daftar blokir agar rekaman identik tidak dapat diimpor lagi. Tindakan pilihan ganda memakai bilah tindakan mengambang milik penyusun halaman setelah klik kanan; klik kartu biasa atau tindakan tutup keluar dari mode pemilihan. Tautan relasi berpindah ke lapisan entri rujukan yang dapat dijelajahi dan memakai penyorot target bersama. Referensi definisi diterapkan langsung pada teks yang ditampilkan, dan hanya relasi resolver yang dideklarasikan skema yang menghasilkan kotak unsur sehingga tautan sistem tulisan yang ganda atau tidak terkait tidak muncul. Kontrol audio gelap secara eksplisit menetralkan saturasi panel bawaan.

Kisi minimal memperoleh lebar bagan terbatas dan skala kartu proporsional dari `grid.rowSize`; item kosong eksplisit tetap menjadi sel kisi berdimensi agar kolom bagan tidak pernah runtuh.

### Kontrak editor milik penyedia

Setiap bidang yang dapat diedit mendeklarasikan jenis input dan semua label terlokalisasi dalam skema penyedia. Klasifikasi tetap terkunci setelah dibuat; pemilihan dan unggahan audio dibatasi pada prefiks bahasa dalam namespace gateway File. Komposisi wajib merujuk lapisan terdekat yang tersedia: 日本語 merujuk 日本 dan 語, sedangkan 日本 merujuk 日 dan 本.

Tombol entri terkait tidak mengulang labelnya dalam lapisan hover. Tautan kosakata menyertakan pelafalan dari penyedia sehingga unit leksikal satu karakter yang sah seperti `人 ひと` tetap dapat dibedakan dari rekaman unit tulisan `人` tanpa menyembunyikan kata satu karakter yang bermakna. Petunjuk varian memakai sudut bawah kartu yang ringkas dan tidak menutupi konten utama. Permukaan kartu tema gelap dipadukan ke latar aplikasi, bukan ke warna putih.

Cabang varian yang terbuka tetap dibatasi oleh kisi dasar. Cognis lebih dahulu menghormati arah pilihan penyedia, lalu menguji arah alternatif terhadap batas kisi yang dirender dan memilih opsi pertama yang muat; preferensi penyedia dipulihkan saat cabang ditutup. Petunjuk tekan lama dibuat statis agar teks tetap tajam dan memakai label 25% lebih besar.

Kartu yang ditampilkan mempertahankan posisi yang ditetapkan sementara turunannya disesuaikan secara mandiri. Jika pemangkasan jalur menyisakan arah yang lebih sedikit daripada jumlah saudara, anak tambahan ditumpuk ke luar pada baris atau kolom yang sama tanpa tumpang tindih atau memindahkan induknya.

Saat cabang kartu anak terbuka, kartu induk yang tidak terkait mempertahankan permukaan normalnya tanpa bereaksi terhadap hover, dan ikon cakupan/visibilitasnya ikut diburamkan di latar belakang. Induk aktif beserta jalur turunannya yang terlihat tetap tajam dan interaktif.

Popup detail unit leksikal menampilkan label kosakata hanya pada judul popup. Detail judul hanya memuat definisi yang dilokalkan untuk bahasa Cognis aktif sehingga ejaan atau pelafalan tidak terduplikasi di samping judul.

Saat tautan entri terkait membuka unit leksikal tanpa definisinya sendiri, popup mewarisi definisi terlokalkan yang ditampilkan kartu sumber. Definisi yang disediakan catatan kosakata selalu diutamakan sehingga beberapa catatan kosakata yang tertaut ke satu unit tulisan tetap dapat memiliki makna khusus yang berbeda. Kontrol sebelumnya/berikutnya dan tautan komposisi judul tidak membawa konteks cadangan ini.

Kartu dapat merujuk beberapa catatan definisi sesuai urutan penyedia. Definisi terlokalkan pertama ditonjolkan pada detail judul kecuali isinya sama dengan judul kartu; definisi berikutnya ditampilkan dalam bagian Definisi Tambahan yang dihilangkan ketika kosong. Konteks yang diwarisi dari sumber navigasi tetap hanya menjadi cadangan saat kosakata tujuan tidak menyediakan definisi.

Penyesuaian saat jalan mencadangkan kartu akar dan setiap kartu anak yang telah ditempatkan pada cabang terlihat. Anak mempertahankan arah pilihan penyedia jika slot terbatas tersebut kosong; jika tidak, Cognis memilih kandidat dalam batas dengan tumpang tindih kartu paling kecil. Hal ini mencegah kartu saudara menumpuk pada satu slot sambil tetap mendukung penumpukan ke luar pada baris atau kolom ketika posisi terdekat habis.

Untuk urutan leksikal terurut, hanya relasi dengan `presentationRole: composition` (atau tanpa peran untuk relasi komposisi lama) yang digunakan untuk merekonstruksi label. Tautan pelafalan dan ejaan alternatif dapat menargetkan lapisan leksikal serta memakai ulang posisi tanpa dianggap sebagai unsur kalimat.

Tampilan detail menyembunyikan kelas `composite`. Kelas konten lainnya disederhanakan menjadi segmen akhir yang mudah dibaca dan ditampilkan sebagai pil (misalnya, `lexical:noun` menjadi **Noun**). Judul komposit menempatkan bacaan alternatif dan pelafalan di bawah bacaan utama, sementara definisi tetap berada di kolom sebelah. Navigasi kosakata terbalik menyembunyikan entri leksikal berlabel sama agar relasi ejaan kata-ke-unit-tulisan yang benar tidak tampak berulang ke dirinya sendiri. Ejaan bertaut pada detail judul juga dihilangkan ketika teks ternormalisasi dan tujuannya sama dengan tautan yang sudah menyusun judul utama. Relasi tanpa peran resolver atau presentasi adalah sisi dependensi saja: relasi tetap tersedia untuk navigasi balik dan kebijakan penghapusan tanpa dianggap sebagai komposisi judul. Tampilan detail menggabungkan penggunaan kosakata dan dependensi masuk lainnya ke dalam satu bagian **Digunakan Oleh**, dengan memprioritaskan target kosakata ketika beberapa rekaman memiliki label ternormalisasi yang sama. Judul popup komposit menggunakan jarak baris yang rapat antara judul utama dan detail bacaan, sementara pratinjau kartu menjaga teks judul dan definisi yang tersisa tetap terpusat setelah deduplikasi.

### Kontrak paket eksternal

`study:library` adalah batas resmi bagi penyedia yang dapat dieksekusi dan paket konten khusus data. Paket memiliki tepat satu namespace yang sama pada manifes dan skema. Label skema, lapisan, bidang, relasi, konstruktor, dan opsi berupa peta terlokalisasi. Metadata penyedia dapat menambahkan nilai yang kompatibel dengan JSON; Cognis memvalidasi setiap nilai, menyimpan skema lengkap, dan mengembalikannya tanpa perubahan melalui `listSchemas()` serta `GET /api/v1/study/library/schemas`. Jenis bidang yang belum dikenal hanya diterima dengan aturan `validation` deklaratif. Jenis bawaan mencakup string, angka hingga, bilangan bulat aman, boolean, daftar, teks terlokalisasi, serta referensi aset/audio tunggal atau daftar. Perlindungan paket, peran semantik, grid, petunjuk detail, kompatibilitas aktivitas, pelokalan definisi, minat, lisensi, dan aset merupakan bagian kontrak berversi ini. Fixture sintetis di `tests/fixtures/` adalah acuan kompatibilitas untuk CI penyedia.

Registrasi skema langsung yang dapat dieksekusi tetap tidak dapat diubah untuk setiap versi skema. Namun, rilis baru paket konten otoritatif dapat merevisi dokumen skema tersimpan pada versi kompatibilitas yang sama apabila semua pemilik terpasang untuk versi skema tersebut memiliki penerbit dan ID paket yang sama. Cognis menolak benturan dengan skema yang didaftarkan secara independen atau dimiliki pihak lain, memperbarui skema dan entri dalam satu transaksi, lalu menyegarkan skema dalam memori setelah transaksi berhasil.

Rekaman konten dapat mendeklarasikan nilai `class` bernamespace seperti `lexical:noun` atau `lexical:verb`. Pustaka memvalidasi dan mempertahankan klasifikasi netral-penyedia ini untuk perenderan dan aktivitas berbasis kelas pada masa depan. Referensi audio lokal berbentuk daftar di-cache satu per satu, daftar aset ditulis ulang menjadi URL terautentikasi, dan tanda terima pemasangan mempertahankan metadata manifes.

## Konfigurasi

Pustaka memerlukan adaptor Classes untuk memeriksa pendaftaran bahasa pada daftar dan tautan langsung.

Penyedia bahasa memasok skema, konstruktor, dan paket versi. Filter serta presentasi mengikuti deklarasi; visibilitas, tinjauan, dan edit bersifat per sumber daya.

## Perilaku

### Spesifikasi Teknis

Setiap entri memerlukan `key` lokal unik, `schemaId` terpasang, `layer`, `label`, serta semua bidang dan hubungan wajib lapisan tersebut. Cognis menerapkan nilai bawaan konstruktor dan versi skema saat ini. Kunci pelokalan definisi dibuat otomatis. Karakter atomik dan partikel hanya dapat dibuat penyedia konten. Pola goresan harus mengikuti format terstruktur tervalidasi yang digunakan penyusun kartu.

```json
{
    "format": "cognis-library",
    "version": 1,
    "entries": [
        {
            "key": "room-definition",
            "schemaId": "japanese-core",
            "layer": "definitions",
            "label": "room",
            "fields": {
                "translations": {
                    "en": "room"
                }
            }
        },
        {
            "key": "classroom",
            "schemaId": "japanese-core",
            "layer": "words",
            "label": "教室",
            "fields": {
                "pronunciation": ["きょうしつ"]
            },
            "references": [
                {
                    "relation": "definitions",
                    "entryId": "room-definition"
                }
            ]
        }
    ]
}
```

Gunakan `key` entri lain sebagai `entryId` di `references` atau `referenceGroups`. Cognis membuat UUID terlebih dahulu, mengganti kunci, dan memproses ketergantungan yang siap dalam kelompok per lapisan. UUID yang sudah ada harus terlihat dalam cakupan tujuan. Target hilang, lapisan tidak cocok, siklus, goresan tidak valid, bidang wajib kosong, atau konten duplikat membatalkan seluruh transaksi. Respons berisi entri dan pemetaan UUID `ids`.

Setiap kartu mendukung maksimal 8 tag, 16 pelafalan, dan 10 definisi, selain batas panjang bidang dan jumlah hubungan. Impor JSON memvalidasi batas tersebut. Impor kamus memangkas nilai berlebih sebelum menyimpan. Penyusun menolak definisi kesebelas.

### Aksi Peramban yang Diperluas

Penyedia Library menerbitkan `study:library:client` melalui ctx yang dibatasi siklus hidupnya. Setiap operasi klien gateway menjalankan `study:library:<clientFunction>` melalui `before`, `execute`, dan `after`. Misalnya, perluas `study:library:createLibraryEntry` pada `before` untuk memeriksa atau mengubah `input.args` (argumen posisi fungsi klien), atau lempar galat untuk menolak sebelum permintaan. Tahap `after` menerima `data.result` dan dapat menyesuaikan nilai hasil. Otorisasi dan validasi server tetap berlaku. Pembacaan, resolusi kamus, impor, permintaan publikasi, dan perubahan media menggunakan batas yang sama. Pelepasan penyedia membatalkan permintaan aktif serta menghapus kapabilitas, alur, dan hook; pemanggilan lama ditolak. Pengaktifan ulang mendaftarkan aksi baru.

Nama relasi berkelompok diperlakukan sebagai data, termasuk constructor, tanpa mewarisi properti objek.

Perubahan JSON Library menerima paling besar 5 MiB dan menolak aliran lebih besar dengan HTTP 413 sebelum menjalankan perubahan. JSON bidang kartu serta bentuk pencarian ternormalisasinya masing-masing dibatasi 50.000 byte UTF-8 agar tersedia ruang bagi judul dan tag. Lampiran audio harus memakai jalur unggahan yang tepat; lintasan keluar direktori dan jalur bersarang ditolak sebelum mengakses penyimpanan. Pembuatan dan penyuntingan kartu berbagi penulis referensi kanonis untuk kelompok, posisi, dan transformasi pilihan. Kegagalan memuat lokasi ditampilkan sebagai notifikasi terlokalisasi; jawaban dari tampilan yang dibatalkan tidak mengubah kontrol tampilan aktif.

Aset paket memakai study_library_asset_chunks dengan identitas SHA-256 dari penerbit, paket, versi, dan jalur aset lengkap serta posisi bilangan bulat. URL publik dan byte asli tetap dipertahankan. Indeks paket membatasi penghapusan. Skema tetap memakai identitas skema/versinya dengan fragmen utama dan study_library_schema_parts. Kedua muatan memakai fragmen aman Unicode paling besar 60.000 byte UTF-8. Pembacaan menyusun fragmen berurutan; impor menggantinya dalam transaksi yang sudah ada. Konflik versi, penggantian oleh penerbit tunggal, pembatalan transaksi, dan penggantian lebih pendek tetap berlaku.

Referensi biasa mempertahankan kunci yang ada. Penempatan berkelompok menggunakan study_library_reference_groups dengan reference_id deterministik yang menyertakan kelompok dan posisi. Inisialisasi skema memindahkan baris berkelompok secara transaksional sebelum penulisan; kegagalan mempertahankan graf lama untuk percobaan ulang. Pembacaan, referensi balik, penghapusan, penyuntingan, dan pemangkasan menggunakan kedua penyimpanan relasi aktif. Pembersihan referensi impor memproses 500 ID sumber per kelompok sambil mempertahankan perubahan penyedia. Notifikasi kartu baru dikirim setelah transaksi pembuatan terluar berhasil dikomit.

Bootstrap modul eksternal memiliki batas waktu bawaan dua menit agar impor paket konten tervalidasi selesai sebelum kapabilitas dipublikasikan. Pengaturan batas waktu eksplisit dari host tetap berlaku. Kegagalan dan habisnya waktu menghapus kontribusi terdaftar serta menjaga modul tetap tidak tersedia. Audio bawaan menggunakan kembali rekaman berversi yang tersimpan saat aktivasi ulang, dan membuat ulang berkas yang hilang melalui gateway Files. Rekonsiliasi catatan dan relasi pustaka tetap berjalan, termasuk untuk paket yang tidak berubah.

Saran penyusun kartu menempati baris terpisah agar masukan dan tombol Simpan Pelafalan tetap stabil. Memilih hasil kamus mengubah ejaan yang belum dikomit menjadi referensi karakter kanonis, termasuk unit tulisan tersembunyi seperti っ kecil. Komposisi yang sudah dikomit tetap dipertahankan; unit tersembunyi tidak ditampilkan dalam penelusuran.

Editor kartu meminta konfirmasi sebelum membuang perubahan. Pilihan karusel menambahkan penempatan kartu berulang, dan seret mengurutkan ulang setiap penempatan. Pratinjau pelafalan kalimat membingkai setiap komponen sumber; umpan balik masukan yang berlebihan dihilangkan. Pratinjau saat kursor berada di atas kartu hanya menampilkan pelafalan dan definisi utama di dalam area layar.

Kisi bagan menyediakan inset sebesar jarak kartu agar garis tepi kartu dan fokus tetap terlihat sepenuhnya. Penempatan anak spasial mengukur kapasitas tersisa pada setiap arah, hanya mencadangkan koordinat yang dipakai jalur leluhur aktif sehingga turunan dapat memakai kembali slot cabang alternatif yang dipangkas oleh kursor, dan mengutamakan arah yang dapat memuat cabang turunan sebelum memakai kapasitas terlihat terbesar sebagai pilihan cadangan.

### Skema milik konsumen

Adapter Pustaka menyimpan materi studi generik yang saling terhubung. Konsumen mendaftarkan skema berversi dan tetap melalui kapabilitas ctx `study:library`. Skema mendefinisikan bahasa, lapisan, bidang bertipe, dan relasi terarah; istilah seperti alfabet, kata, atau kalimat tidak ditetapkan adapter.

Relasi menentukan lapisan target, kardinalitas, urutan, dan resolver opsional. Setiap penulisan memvalidasi bidang, versi skema, target, visibilitas, dan kardinalitas. Definisi alternatif dimodelkan sebagai lapisan dan relasi deklaratif milik konsumen.

Lapisan dapat menargetkan dirinya sendiri dalam suatu hubungan sehingga satu entri dapat secara eksplisit memperluas entri lain pada lapisan yang sama. Hubungan dalam lapisan yang sama ditampilkan sebagai komposisi secara default; hanya hubungan yang ditandai sebagai varian atau secara eksplisit diberi `alternateSpelling` yang menggunakan tampilan ejaan alternatif.

### Paket konten deklaratif

Paket bahasa terpasang memanggil `inspectContentPack(root)` untuk validasi atau `ingestContentPack(root)` untuk memasang Pustaka khusus data. Akar paket berisi `manifest.json`, berkas skema yang dirujuk, serta direktori konten dengan subdirektori ID lapisan. Berkas memuat array rekaman dengan ID stabil dan relasi eksplisit. Cognis memvalidasi seluruh graf, membuat ID bernamespace, mencatat digest dan tanda terima, lalu menulis skema, entri, serta edge secara atomik. ID entri tetap stabil di seluruh versi paket, dan pemasangan langsung memperbarui rekaman stabil. Hierarki spasial memerlukan `child: true`; `variant: true` juga dapat menandai bentuk alternatif, tetapi tidak mengaktifkan atau menonaktifkan pembukaan. Rekaman dengan `hidden: true` tidak pernah menerima penempatan spasial, meskipun relasinya adalah anak. Peramban memberi setiap anak yang dideklarasikan slot kisi terbatas dan membuka rantai anak secara rekursif hingga empat tingkat. Rekaman yang hanya menjadi target komposisi menetapkan `hidden: true`; rekaman tersebut tetap dapat diresolusi dan ditautkan mendalam dalam detail, tetapi tidak pernah tampil sebagai kartu bagan. Rekaman anak merujuk induk konseptualnya yang sebenarnya dan tetap menjadi entri Pustaka mandiri. Pengguna penunjuk dapat berpindah ke varian mengambang untuk membuka detailnya. Lapisan dapat mendefinisikan `grid` dengan `rowSize` serta urutan `items` berisi ID rekaman konten, nilai numerik `displayId`, atau ruang kosong eksplisit `{ "blank": true }` (`null` tetap didukung); peramban mempertahankan posisi bagan tersebut dan menskalakan setiap kartu mengikuti lebar baris yang diminta. Bagi pemilik konten dan administrator yang berhak, kotak pilihan tetap tersembunyi hingga kartu diklik kanan, lalu muncul di seluruh Pustaka dengan dukungan tema gelap. Kontrak penulisan lengkap berada di `study-language-framework.id.md`. Grup filter metadata dapat mendeklarasikan `required: true` agar satu tag selalu terpilih serta `defaultTag` untuk memilih tag awal yang ditentukan modul; grup yang hanya merender satu tag akan memilihnya secara otomatis. Lapisan dapat menetapkan `minimal: true` untuk hanya merender label utama setiap entri dalam kartu ringkas, sambil mempertahankan interaksi klik, varian tekan lama, dan pemilihan seperti biasa. Rekaman kalimat paket konten harus sepenuhnya diwakili oleh referensi unit leksikal dan partikel yang berurutan; impor menolak label yang mengandung teks tanpa tautan. Rekaman dapat menetapkan `hidden: true` agar tetap dapat dirujuk dan tersedia dalam popup detail, tetapi tidak muncul dalam penjelajahan langsung bersama seluruh keturunannya.

### Definisi yang dilokalkan

Setiap lapisan dengan peran semantik `definition` mendeklarasikan awalan kunci string milik modul serta bidang kunci dan teks terlokalnya. Definisi dikelola hanya ketika menyunting entri yang membutuhkannya; definisi tidak dapat dijelajahi atau disunting secara langsung sebagai bagian Pustaka tersendiri. Bahasa Inggris tetap menjadi teks sumber wajib, kunci yang dihasilkan tetap disimpan pada rekaman definisi, dan kapabilitas opsional `localization:translateString` dapat melengkapi bahasa yang kosong.

### Pelafalan dan audio unit tulisan

Skema satuan tulisan mendeklarasikan bidang standar `pronunciation` (`stringList`) dan `audio` (`audio`). Penyedia menentukan apakah nilai pelafalan wajib; karakter sumber dengan bacaan yang tidak diketahui dapat mengosongkan pelafalan opsional tanpa mengarang bacaan. Bidang pelafalan wajib tetap menolak nilai yang tidak tersedia. Paket konten menyediakan berkas MP3, Ogg, WAV, WebM, atau M4A sebagai aset paket yang diautentikasi. Pustaka menyimpan berkas tersebut melalui gateway Berkas dalam namespace `study-library-audio` yang dikelola komponen. Penyimpanan persisten, kuota, dan pengelolaan berkas fisik tetap menjadi tanggung jawab gateway Berkas, sementara setiap permintaan pemutaran tetap menegakkan cakupan entri. Pelafalan karakter dan karakter alternatif tampil di samping unit tulisan pada kartu dan judul detail; pelafalan kata dan kalimat tetap berada di bawah teksnya. Modul dapat memodelkan kata satu karakter yang bermakna dengan memberi rekaman `lexicalUnit` satu referensi karakter. Detail karakter kemudian menampilkan relasi kata masuk tersebut tanpa membuat konten secara otomatis di Pustaka. Pelafalan unit tulisan di samping judul popup memakai kontrak judul sekunder yang di-escape dengan teks lebih kecil dan berbobot normal. Permukaan audio menolak penggantian warna paksa dan menetralkan saturasi kontrol bawaan dalam mode gelap.

### Grup filter metadata

Kolom lencana dapat difilter secara bawaan. Penyedia juga dapat menetapkan `detail.filterable: true` pada kolom metadata primitif atau terlokalisasi lainnya agar nilainya tersedia sebagai filter bagi pelajar. Kolom yang dapat difilter dapat memakai `detail.group` untuk mengelompokkan filter terkait dan `detail.exclusive` untuk mengatur pilihan. Jika setiap kolom dalam grup menetapkan `exclusive: true`, memilih satu pil akan menghapus pilihan grup sebelumnya. Nilai bawaan `false` mengizinkan beberapa pil terpilih. Semua kolom dalam grup bernama harus memakai pengaturan eksklusivitas yang sama.

### Pemutaran audio terautentikasi

Klien gateway Study mengambil audio entri melalui klien API terautentikasi dan memberikan URL objek sementara kepada pemutar. URL dicabut ketika jendela detail ditutup. Kontrol pemutar asli mendukung skema warna terang dan gelap serta mengikuti tema aplikasi yang aktif.

### Tampilan terstruktur

Metadata terlokalisasi setiap lapisan menentukan nama yang ditampilkan. Lapisan selain karakter dapat menetapkan `displayDefinition: true`; hal ini mewajibkan relasi definisi dan referensi tersebut pada setiap entri impor. Modul bahasa dapat menyumbangkan definisi kalimat gabungan, termasuk dampak partikel khusus bahasa, melalui `study:library:composeEntryDetail`. Cognis tidak menciptakan konten bahasa. Hanya bidang yang dideklarasikan, tidak kosong, dan terlihat yang dirender secara generik. Kisi menerima ID rekaman, nilai numerik `displayId`, serta `{ "blank": true }` sebagai ruang kosong.

Entri definisi tidak pernah dapat dibuka atau ditautkan secara langsung; entri tersebut hanya menyediakan teks terlokalisasi bagi entri lain. Terjemahan yang terlihat hanya ditampilkan dalam bahasa antarmuka aktif. Relasi resolver memakai `presentationRole` untuk membedakan `composition`, `alternateSpelling`, dan `pronunciation`, sehingga pelafalan berupa kata lengkap tidak tampil sebagai rangkaian karakter yang ambigu.

Jika komposisi hanya memuat satu entri dengan label yang sama seperti entri saat ini, blok komposisi duplikat disembunyikan dan tautan dalamnya menggantikan judul popup.

Widget page composer menyesuaikan lebarnya dengan skema Perpustakaan dan tetap dibatasi oleh lebar yang tersedia, sehingga lebar widget yang tidak terpakai tidak menimbulkan luapan horizontal.

Penghapusan menyelesaikan kaskade relasi akhir dan mengotorisasi setiap entri yang terdampak dalam transaksi yang sama. Karena itu, relasi yang ditambahkan secara bersamaan tidak dapat memperluas penghapusan melampaui konten yang diizinkan bagi pelaku.

Untuk unit leksikal dan urutan leksikal terurut, relasi dengan tampilan `alternateSpelling` muncul sebagai ejaan sekunder yang dapat dinavigasi tepat di bawah judul detail utama. Anak struktural atau anak varian tidak diulang sebagai bagian ejaan alternatif dalam konten detail.

Pelafalan yang sama dengan ejaan utama atau sekunder hanya ditampilkan sekali. Teks pelafalan tetap menjadi metadata judul biasa dan tidak diubah secara heuristik menjadi tautan ke catatan unit tulisan dengan label serupa; tautan relasi tetap hanya berasal dari referensi Pustaka yang dideklarasikan.

### Peningkatan paket konten

Peningkatan paket memangkas rekaman yang tidak disertakan penerbit karena penyedia terpasang merupakan sumber resmi bagi namespace miliknya. Manifes hanya boleh menetapkan `pruneOmittedRecords` ke `false` bila sengaja menerbitkan kumpulan rekaman parsial.

### Administrasi dan halaman pelajar

`/study/library` adalah editor data khusus administrator. Menu samping mengelompokkan seluruh rekaman bahasa terpilih berdasarkan skema dan lapisan, termasuk rekaman definisi dan relasi. Memilih lapisan langsung memindahkan status menu aktif dan menampilkan daftar baris yang bersih. Klik pada baris membuka varian hanya-baca dari popup edit berbasis skema; klik kanan mengaktifkan mode multi-pilih, sedangkan pensil kecil yang mengikuti tema membuka varian yang dapat disunting.

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/study-language-framework/technical).

### Kartu dan penyuntingan terfokus

Pratinjau kartu pelajar sengaja dibuat ringkas: label utama dan pelafalan berbagi satu baris, dengan hanya ikon cakupan di sampingnya. Definisi, metadata, relasi, dan konten pendukung lain tetap berada di popup detail, tempat tautan dalam bekerja tanpa bagian ganda.

Popup penyuntingan administrator membentuk kontrol dari skema bidang dan relasi setiap lapisan, bukan menampilkan JSON mentah. Teks terlokalisasi, daftar, boolean, angka, string, dan target relasi mendapatkan kontrol yang sesuai, sedangkan perlindungan penutupan melacak bidang yang berubah sebelum popup dapat ditutup.

### Pelacakan konten baru

Pustaka menyimpan UUID entri yang telah dilihat untuk setiap akun. Pembaruan penyedia mempertahankan status ini dan hanya memberi tahu akun aktif tentang ID entri stabil yang baru diperkenalkan, bukan seluruh isi paket yang diperbarui. Entri global dari paket penyedia atau kontribusi pengguna dan administrator yang disetujui memicu notifikasi Pustaka bagi akun aktif yang mempelajari bahasa tersebut. Daftar dan tautan langsung memeriksa bahasa yang sedang diikuti. Entri yang belum ada dalam cache tampilan akun menampilkan pil **Baru** pada pratinjau. Hover atau membuka detail maupun editor, termasuk melalui tautan langsung dan relasi, mencatat status untuk akun tersebut. Penulisan berhasil langsung menghapus penanda pratinjau terkait dan mempertahankan status setelah pemuatan ulang.

### Kontribusi, permintaan visibilitas, dan pencarian

Pengguna dapat membuat kartu di namespace pribadi, guru juga di kelas miliknya, dan administrator juga secara global. Penyedia bahasa membentuk bidang formulir khusus lapisan melalui `study:library:registerConstructor`; visibilitas, pemilihan kelas, dan kontrol pratinjau definisi tetap dimiliki adapter. Sebelum pembuatan pribadi atau kelas, Pustaka menunjukkan entri global terlihat yang identik dan meminta konfirmasi eksplisit. Pembuatan memakai cakupan pribadi secara bawaan; administrator yang berhak dapat memilih publikasi global, sedangkan pengajar hanya dapat memilih kelas yang dapat ditulis dan bahasanya cocok dengan skema aktif.

Kartu pribadi dapat diterbitkan ke kelas yang diikuti untuk ditinjau gurunya atau ke koleksi global untuk ditinjau administrator. Permintaan tertunda dapat ditarik oleh pengirim atau administrator yang berwenang. Persetujuan memindahkan kartu asli, bukan menyalinnya. Pengirim tetap tercatat sebagai pembuat dan dapat mengajukan perubahan konten global; administrator yang mengubah draf menjadi pemilik bersama. Perubahan cakupan dan penghapusan tetap mengikuti izin tujuan. Manifest penyedia dapat menetapkan `protected: true`; entri terlindungi tidak dapat dipindahkan atau dihapus. Rekaman impor dan buatan pengguna menyimpan teks pencarian ternormalisasi, dan pencarian menu samping memeriksa semua lapisan serta menyembunyikan hasil kosong.

### Konstruktor kartu milik bahasa

Paket bahasa dapat menambahkan `cardConstructor` pada setiap lapisan yang dapat dibuat di dalam skemanya. Spesifikasi ini menyediakan label utama terlokalisasi, urutan ID bidang dan relasi, nilai awal penyedia, serta pilihan untuk menampilkan sakelar kartu tersembunyi atau pratinjau definisi. Cognis menambahkan kontrol visibilitas dan kelas sesuai peran; lapisan tanpa konstruktor sengaja hanya-baca untuk pembuatan.

Pembuatan menampilkan seluruh koleksi hubungan tanpa bilah gulir atau kontrol arah. Pratinjau saat diarahkan memakai definisi dalam bahasa antarmuka saat ini. Item yang dipilih atau disarankan menjadi blok komposisi yang dapat diseret; ID stabilnya menghasilkan referensi hubungan, dan pelafalan diturunkan secara rekursif dari unit tulisan yang dirujuk. Pembuatan definisi meminta terjemahan untuk semua bahasa antarmuka yang didukung.

Modul bahasa saat runtime juga dapat mengambil kapabilitas ctx publik `study:library:provider`, memanggil `ingestContentPack(moduleRoot)`, lalu `registerConstructor(...)`. ID konstruktor divalidasi terhadap skema terdaftar sebelum formulir tersedia. Fungsi penghapus yang dikembalikan memungkinkan konstruktor dilepas saat modul dinonaktifkan.

### Permintaan penerbitan

Permintaan penerbitan berada pada halaman Study **Permintaan**. Administrator aktif menerima notifikasi Study mengenai permintaan masuk dan keputusan administrator lain.

### Administrasi dan pembuatan

Pustaka administrasi hanya menampilkan lapisan untuk bahasa Study yang sudah dipilih dan memakai menu lapisan yang tidak dapat diciutkan. Editor menempatkan label dan kelas konten paling atas, membedakan mode Lihat dan Edit, melindungi perubahan yang belum disimpan, serta hanya menyediakan Simpan saat menyunting. Rekaman definisi selalu tersembunyi, memakai kelas `definition`, dan tidak menampilkan sakelar pratinjau atau visibilitas; urutan teratur memakai kelas `composite`. Rekaman konten dapat menetapkan `editable: false`, dan lapisan partikel tidak pernah dapat disunting. Pembuatan hanya tersedia sebagai tindakan halaman `+` pada halaman lapisan pengguna dan memandu pengguna melalui visibilitas, konten, dan relasi. Pengirim dapat melihat dan menarik permintaan penerbitannya sendiri pada halaman Permintaan.

Saat membuat kartu, kartu yang telah diselesaikan tetap berada di dalam kontrol Input dan pelafalan diturunkan secara waktu nyata dari rekaman yang dipilih serta karakter atomik yang belum diselesaikan. Label karusel duplikat disatukan ke pratinjau definisi terlokalisasi terbaik. Hubungan ditampilkan sebagai peta induk/kartu/anak hanya-baca, sedangkan tab Definisi dapat membuat dan menautkan beberapa set terjemahan lengkap melalui dialog bertingkat. Penulis di ruang pribadi dan kelas tidak menerima kontrol administratif Tersembunyi; penerbitan global diberi label Terbitkan dan menjelaskan permintaan peninjauannya melalui tooltip informasi.

Pembuatan langsung mengecualikan lapisan definisi; definisi hanya dibuat ketika diciptakan dan ditautkan dari penyusun kartu lain. Dialog penyusun menggunakan perlindungan perubahan yang belum disimpan setelah pemilihan jenis. Audio detail memakai kontrol pengeras suara ringkas: kartu memutar audionya sendiri atau, untuk komposit, audio setiap komponen berurutan, dan tetap dinonaktifkan bila ada komponen tanpa audio. Bidang `strokePattern` menyimpan koordinat ternormalisasi berurutan, waktu monotonik, tekanan opsional, dan toleransi penerimaan untuk latihan menulis deterministik.

Pembuatan kartu membatasi setiap karusel hubungan menjadi dua baris yang bergulir secara vertikal dan memakai pengontrol popup tertambat bersama untuk pratinjau stabil yang sadar area pandang. Hubungan definisi tidak menampilkan karusel; dialog khusus set pelokalannya membuat dan menautkan rekaman secara pribadi. Resolusi Input membandingkan seluruh nilai ternormalisasi untuk kecocokan tepat, dan diagram hubungan hanya menampilkan rekaman komposisi yang dipilih secara eksplisit. Kontrol Terbitkan tetap satu baris, tindakan buat memakai tanda tambah terpusat tanpa garis tepi, tindakan gambar/edit memiliki label hover, dan aset pengeras suara memiliki varian terang serta gelap.

Karusel hubungan tetap memiliki dua baris tetapi bergulir secara horizontal. Muatan pola goresan menjadi data implementasi khusus dan tidak pernah tampil dalam detail kartu. Tindakan gambar dan audio memakai aset terang/gelap berpasangan, dan masuk ke latihan menggambar menutup dialog detail.

Lapisan Jelajah yang terus bertambah memakai penyesuaian area tampilan Composer dengan area baca minimum. Pencarian dan filter tetap di atas kartu yang dapat digulir; bagan tetap dari penyedia seperti Alfabet mempertahankan tata letak dokumen yang ada. Pratinjau kartu memiliki tinggi yang konsisten. Kontrol tambah relasi membuka komposer bersarang dengan tipe yang sudah dikunci dan judul yang menyebutkan tipe kartu; dialog bersarang tampil di atas dialog induknya. Pratinjau karusel hanya dirender melalui portal di badan dokumen yang mengikuti ukuran konten dan langsung dihapus saat item kehilangan arah penunjuk atau fokus.

Sebuah bidang dapat mendeklarasikan `input.linkRelationships` agar nilai bacaan atau pelafalan dapat dinavigasi melalui beberapa relasi buatan penyedia. Host menggabungkan referensi yang cocok berdasarkan posisi yang ditulis, lalu mencocokkan setiap segmen yang ditampilkan dengan label atau alias pelafalan kartu tujuan sambil mempertahankan kartu asli tersebut sebagai tujuan tautan.

Tindakan buat mengambang menggunakan tanda tambah dua rem berwarna hitam atau putih sesuai tema aktif. Judul karusel komposer berasal dari metadata lapisan tujuan milik penyedia dan itemnya tetap dibatasi pada lapisan tujuan tersebut. Ikon pengeras suara audio beralih antara aset terang dan gelap secara eksplisit berdasarkan tema aplikasi, bukan preferensi warna sistem operasi.

Kartu Library menerima tag yang dapat dicari, seperti tingkat kemahiran. Penyedia runtime dapat mendaftarkan kontrak penyedia pencarian yang ada melalui `study:library:provider`; hasil pencarian dapat menyediakan bidang tervalidasi, termasuk `strokePattern`, beserta asal dan tingkat keyakinan.

### Penyedia pencarian penyusun

Penyedia konten runtime mendaftarkan implementasi pencarian melalui `study:library:provider.registerLookupProvider`. Penyedia memasok ID stabil, label layanan terlokalisasi, pemeriksaan dukungan skema/lapisan, dan pencarian asinkron yang menerima label mentah dari penyusun. Cognis menampilkan setiap penyedia yang kompatibel sebagai **Cari dengan: nama layanan** di bawah masukan. Penyedia terpilih dapat mengembalikan label kanonis, nilai bidang tervalidasi, referensi relasi berurutan, asal, dan tingkat keyakinan; penyusun menerapkan hasil dengan keyakinan tertinggi sementara kepemilikan endpoint tetap berada di klien gateway Study.

Pengaktifan modul memvalidasi kapabilitas server yang diperlukan terhadap konteks rute yang diinjeksi dan kapabilitas publik yang dikontribusikan ke ctx sistem. Karena itu, modul dapat mendeklarasikan `study:library:provider` dengan aman di `requiresCapabilities`; kapabilitas ctx privat tetap tidak tersedia.

Pembuatan dan penyuntingan mempertahankan relasi tak berurutan tanpa menghasilkan metadata posisi. Struktur relasi hanya terlihat dalam mode Tampilan; formulir sunting dan buat mempertahankan referensi tersebut melalui kontrol tersembunyi. Formulir unit tulisan gabungan menyediakan bidang **Masukan** bebas, memberi judul karusel referensi atomis dari bidang pelafalan penyedia, dan menampilkan tindakan pencarian sebaris hanya setelah masukan diisi. Pola goresan tetap menjadi data penyedia tersembunyi. Tindakan tambah definisi menggunakan kontrol netral yang lebih besar, dan pratinjau karusel menyesuaikan permukaannya dengan seluruh isi.

Kartu unit tulisan gabungan yang sudah ada menempatkan pemilih pelafalan di dalam bidang Pelafalan, bukan di atas tab Konten atau di samping kontrol masukan tag. Judul karusel memakai nama lapisan tujuan terlokalisasi dari penyedia konten. Penyunting mengurutkan unit tulisan atomis yang dipilih berdasarkan kemunculannya dalam pelafalan atau label kartu, lalu memperoleh pelafalan tersimpan dari urutan tersebut. Bidang audio yang sudah ada menampilkan nama berkas tersimpan, berkas yang baru diunggah mempertahankan nama yang mudah dikenali, dan aset pengeras suara mengikuti tema aplikasi aktif.

### Penyuntingan pelafalan yang ditautkan penyedia

Penyedia dapat menetapkan `input.linkRelationships` pada kolom pelafalan. Penyunting kemudian mengganti masukan tag bebas dengan karusel berurutan tepat untuk relasi tersebut dan memakai label penyedia yang dilokalkan untuk setiap lapisan tujuan. Menyimpan kartu yang dipasang penyedia menandai rekaman sebagai telah diubah pengguna, sehingga rekonsiliasi paket konten berikutnya mempertahankan kolom dan relasi pengguna.

Penyuntingan pelafalan memakai proses dua langkah yang dapat diulang: pilih kartu komponen yang sesuai dengan penyedia, lalu simpan bacaan yang diturunkan. Item karusel menampilkan pelafalannya, bukan label utamanya. Unit tulisan majemuk mengambil unit tulisan atomik, sedangkan urutan leksikal terurut mengambil unit leksikal seperti kosakata dan partikel. Unggahan audio memakai kunci objek kartu-dan-kolom yang stabil, sehingga unggahan pengganti menimpa objek sebelumnya.

Saat Latihan Menggambar terbuka, memilih kartu lain yang memiliki pola goresan akan memuat kartu itu ke pad yang sama alih-alih membuka dialog rinciannya.

Kartu kosakata, kalimat, dan gabungan menurunkan panduan menggambar secara rekursif dari referensi unit tulisan terurut dan tidak boleh mendeklarasikan pola goresannya sendiri. Karakter alternatif milik penyedia memakai ulang audio karakter terkait bila memungkinkan; audio yang diunggah secara eksplisit pada kartu milik pengguna tetap menjadi sumber utama.

Formulir pembuatan memakai pembuat formulir bersama untuk label wajib dan bidang definisi terlokalisasi. Masukan karakter alternatif berupa teks bebas, tetapi baru sah setelah dikonfirmasi penyedia kamus; hasil penyedia mempertahankan bidang wajib tersembunyi seperti pola goresan. Pemilih pelafalan berada di dalam bidang Pelafalan, kata dapat menyusun pelafalan dari kartu karakter, dan partikel tidak menjadi kelas konten yang dapat dipilih penulis. Penyelesaian gambar gabungan mengikuti tulisan utama sebelum tautan pelafalan.

Penyuntingan memvalidasi catatan yang ada terhadap skema penyedia terkini dan memigrasikan versi skema tersimpannya, sehingga pengambilan audio dan pembaruan tetap valid setelah peningkatan penyedia. Pelacakan detail mempertahankan izin penyuntingan setelah editor ditutup. Fitur menggambar dibatasi pada unit tulisan dan kosakata, sedangkan penyelesaian goresan kosakata memakai label tulisan utama, bukan tautan pelafalan.

Pembuatan mengecualikan lapisan partikel. Masukan kalimat dan gabungan memulihkan semua karusel relasi penyedia, termasuk kosakata, partikel, karakter alternatif, dan karakter, sambil menurunkan pelafalan tanpa editor pelafalan terpisah. Konstruktor kosakata dan karakter alternatif menyertakan pemilihan pelafalan berbasis karakter; pemilih tersebut menampilkan nilai utama karakter dan menampung ejaan terpilih sebelum pelafalan turunannya disimpan.
Komposisi pelafalan mengikuti komposisi input: ketik teks bebas pada input bertahap atau pilih kartu karakter atomik dari karusel karakter, lalu commit pelafalan gabungan. Pemilih pelafalan kosakata dan karakter alternatif tidak pernah mengganti karakter atomik dengan kartu kosakata.

Setiap payload `cardConstructor` menyediakan `input_carousels` dan `pronunciation_carousels`. Kedua larik berisi ID lapisan target milik constructor tersebut: karusel input menyusun nilai primer, sedangkan karusel pelafalan memenuhi setiap relasi bacaan terdeklarasi yang menargetkan lapisan itu. Untuk karakter alternatif, hanya batas minimum karusel pelafalan yang wajib; referensi primer yang belum terselesaikan tidak menghalangi pembuatan. Penyedia lookup boleh tidak mengirim metadata asal dan peringkat milik penyedia karena Library menormalisasi nilainya dari penyedia yang terdaftar.

Larik karusel constructor kartu wajib tersedia; larik yang hilang ditolak dan tidak disimpulkan. Kontribusi formulir runtime diterapkan pada validasi relasi sisi server serta penyajian skema. Formulir edit memakai karusel pelafalan terdeklarasi yang sama dengan formulir pembuatan. Unggahan audio memakai label kartu yang dinormalisasi dan ID bidang sebagai nama berkas penyimpanan sehingga unggahan pengganti menimpa objek yang sama.

Konstruktor kartu menjadi satu-satunya kontrak formulir untuk pembuatan dan penyuntingan. Daftar `fields` menentukan bidang skalar yang terlihat, sedangkan `relationships`, `input_carousels`, dan `pronunciation_carousels` menentukan carousel relasi yang tersedia. Konstruktor karakter alternatif dapat membiarkan Input tanpa batasan dan menempatkan relasi karakter di Pelafalan. Konstruktor kosakata dapat menempatkan relasi karakter, karakter alternatif, dan kosakata di Input; konstruktor kalimat dan gabungan dapat menempatkan relasi partikel, karakter alternatif, dan kosakata di sana. Pelafalan kosakata, kalimat, dan gabungan diturunkan secara rekursif dari bagian-bagian terurutnya, sehingga konstruktornya menghilangkan bidang pelafalan.

Setiap kali bidang pelafalan terlihat dalam formulir pembuatan atau penyuntingan, Library merender composer pelafalan alih-alih textarea daftar generik. `pronunciation_carousels` milik konstruktor tetap menentukan carousel relasi khusus lapisan yang muncul di dalamnya.

Aturan konstruktor saat ini menggantikan pemilih pelafalan kosakata sebelumnya: kosakata memakai carousel karakter, karakter alternatif, dan kosakata hanya di Input. Kalimat dan gabungan memakai carousel partikel, karakter alternatif, dan kosakata di Input. Hanya karakter alternatif yang memakai carousel karakter di Pelafalan sementara Input tetap bebas. Pelafalan kosakata, kalimat, dan gabungan dihitung ulang saat penyimpanan dari seluruh grafik relasi terurut.

Formulir kosakata, kalimat, dan gabungan tidak pernah merender penyunting nilai daftar generik untuk pelafalan, meskipun payload penyedia menyertakan bidang turunan tersebut. Bidang penyedia bernilai daftar lainnya memakai area teks biasa yang dipisahkan per baris, bukan chip tag yang dapat dihapus; tag klasifikasi entri tetap memakai kontrol metadata khususnya.

Kartu kosakata dan kalimat memutar audio dependensi terurutnya sebagai satu rangkaian ketika tidak memiliki audio unggahan sendiri. Unggahan audio opsional pada kartu menggantikan rangkaian turunan tersebut. Jika salah satu dependensi tidak memiliki audio, ikon pengeras suara yang dinonaktifkan menjelaskannya saat penunjuk diarahkan.

Carousel pelafalan memuat setiap relasi yang tersirat oleh deklarasi lapisan carousel milik konstruktor, meskipun kontribusi formulir runtime menghilangkan relasi itu dari daftar relasi skalarnya. Memilih item carousel langsung memperbarui nilai pelafalan; input teks bebas dan tombol commit pelafalan yang berlebihan telah dihapus dari formulir pembuatan dan penyuntingan.

Unit tulisan gabungan menyusun pelafalan dari unit tulisan atomik. Unit leksikal memakai unit tulisan atomik untuk pelafalan serta unit tulisan atau leksikal untuk masukan. Urutan leksikal berurutan menurunkan pelafalan dari unit leksikal dan partikel yang dipilih. Peran semantik ini menentukan kontrak composer terkini.

Profil composer semantik bawaan menerapkan kontrak carousel yang diminta secara langsung: karakter alternatif memakai Input bebas dan carousel Pelafalan karakter atomik; kosakata memakai carousel Input karakter atomik, karakter alternatif, dan kosakata serta carousel Pelafalan karakter atomik; kalimat memakai carousel Input partikel, karakter alternatif, dan kosakata tanpa pelafalan yang dapat disunting. Pelafalan kosakata dipraisi secara rekursif dari nilai lapisan karakter, sedangkan pelafalan kalimat tetap sepenuhnya diturunkan.

Lapisan karakter atomik dan partikel adalah data katalog yang tidak dapat diubah. API Library menolak pembuatan, pembaruan, permintaan pembaruan, dan penghapusan untuk lapisan tersebut bagi semua peran, termasuk administrator dan pemilik. Respons kemampuan UI menyembunyikan kontrol sunting dan hapus sambil mempertahankan penjelajahan hanya-baca.

Pilihan berurutan memakai satu urutan posisi komposisi yang sama di seluruh karosel Input. Lencana posisi menggambarkan urutan kartu yang disimpan dan tidak dimulai ulang dari satu pada setiap karosel relasi.

Formulir penulisan tidak menampilkan pemilih kelas konten internal Cognis. Nama lapisan penyedia yang dilokalkan mengidentifikasi kartu dalam tampilan detail, dan rekaman urutan teratur memakai ID lapisan penyedia, bukan label semantik `sentence` atau `composite`. Pelafalan turunan diserialkan sesuai kontrak bidang yang dideklarasikan penyedia, termasuk bidang pelafalan bernilai daftar.

Serialisasi bidang turunan mengambil kontraknya dari skema penyedia, bukan dari lapisan editor yang telah difilter konstruktor. Karena itu bidang pelafalan wajib tetap dapat ditemukan walaupun composer sengaja menghilangkan kontrol input langsungnya.

Setiap kali konstruktor mendeklarasikan lapisan karosel Input atau Pelafalan, judul terkait menyertakan bidang kartu terpilih yang persisten di atas karosel tersebut. Bidang ini diinisialisasi untuk entri yang sudah ada, langsung diperbarui bersama pilihan karosel, mempertahankan urutan komposisi, dan memungkinkan penulis menghapus kartu terpilih secara langsung.

Bidang berbasis karosel menerima boolean `multi_value` milik penyedia pada tingkat bidang. Bidang multi-nilai menambahkan tindakan **Simpan {bidang}** yang eksplisit, mempertahankan nilai yang telah disimpan sebagai pil yang dapat dihapus di atas komposisi aktif, serta memungkinkan nilai tersimpan dibuka kembali untuk diganti. Setiap bidang komposisi karosel hanya menerima teks yang diselesaikan menjadi kartu yang ditawarkan karosel terkonfigurasinya; teks yang tidak terselesaikan membuat formulir tidak valid. Penghapusan kartu terpilih atau nilai tersimpan harus memakai kontrol × khusus dan konfirmasi. Editor kartu yang sudah ada memasang karosel relasi yang sama dengan formulir pembuatan.

Boolean `multi_value` pada tingkat bidang adalah satu-satunya deklarasi multi-nilai. Pil tersimpan tidak mengisi kembali komposisi sementara saat diklik. Area sementara multi-nilai dimulai kosong, kontrol × ringkasnya hanya menghapus kartu sementara tanpa konfirmasi, dan referensi baru disimpan melalui tindakan Simpan khusus bidang yang terlihat. Nilai tersimpan tidak berubah ketika kartu sementaranya dihapus. Label kartu dibuat dari komposisi Input utama yang berurutan, bukan ditampilkan sebagai nilai terpisah yang dapat diedit, dan pratinjau kartu yang terlihat langsung diperbarui setelah penyimpanan berhasil.

Kartu karosel kembali menampilkan pratinjau saat diarahkan atau difokuskan dengan papan ketik untuk setiap item, termasuk entri tanpa definisi. Pratinjau karosel dan tooltip audio yang tidak tersedia dirender dalam portal berjangkar pada tingkat body sehingga luapan kartu, karosel, dan popup tidak memotongnya.

Relasi berkelompok mempertahankan larik referensi bertingkat untuk bidang multi-nilai. Dengan demikian, setiap pelafalan dapat memiliki urutan karakter terurut tersendiri yang tetap berkelompok selama pemeriksaan paket konten, validasi, penyimpanan, pengeditan API, dan penyajian judul tertaut, bukan diratakan menjadi satu daftar ambigu.

Kartu tersembunyi dikecualikan dari setiap karosel dan daftar kandidat saran ketik. Dependensi tersembunyi yang sudah ada tetap dipertahankan dalam kontrol relasi dasar saat kartu diedit, tetapi tidak pernah ditawarkan sebagai pilihan karosel yang dapat dipilih penulis.

Relasi berkelompok yang dimuat dari penyimpanan dipadatkan sebelum entri diurutkan berdasarkan posisi. Dengan demikian, indeks grup yang hilang tidak dapat menggagalkan endpoint entri Pustaka, sedangkan urutan setiap grup pelafalan tersimpan tetap deterministik.

Pratinjau kartu Pustaka menampilkan paling banyak dua pelafalan berbeda pertama. Tampilan detail entri tetap menyediakan seluruh rangkaian pelafalan tanpa membuat kartu penjelajahan terlalu tinggi atau padat.

Tampilan pelafalan menyatukan setiap urutan karakter bertingkat menjadi bacaan lengkap sebelum membandingkannya dengan label kartu. Pelafalan berkelompok seperti `["さ", "き"]` karena itu ditampilkan sebagai `さき` dan dihilangkan ketika kartu sudah memakai nilai yang sama.

Judul pelafalan tertaut juga dideduplikasi berdasarkan tampilan UI yang sebenarnya: label karakter tertaut digabungkan, spasi dan bentuk Unicode dinormalisasi, lalu bacaan hasilnya dibandingkan dengan nilai kartu. Dengan demikian, urutan tertaut `さ` + `き` tidak mengulang judul `さき` meskipun representasi pelafalan yang tersimpan berbeda.

Satu grup bidang multinilai dapat mencakup beberapa relasi tautan yang dideklarasikan. Indeks grup sejajar di seluruh relasi tersebut, sehingga validasi membandingkan jumlah nilai bidang dengan jumlah grup relasi tertaut terbesar, bukan menjumlahkan semuanya. Ini mendukung pelafalan yang disusun bersama dari segmen bacaan bermakna dan akhiran karakter langsung.

Ketika pelafalan tertaut mengeja nilai utama kartu secara tepat, detail judul turun satu tingkat presentasi dan menampilkan nilai pelafalan milik kartu tertaut. Ejaan Kana seperti `さ` + `き` karena itu dapat menampilkan bacaan lapisan karakternya alih-alih mengulang `さき`.

Deduplikasi referensi judul memperlakukan ejaan terurut sebagai satu kesatuan, bukan menghapus karakter yang cocok satu per satu. Ketika ejaan lengkap itu sama dengan nilai utama, kartu karakter tertaut menampilkan nilai pelafalannya; fragmen parsial tidak dapat menghasilkan judul dengan pelafalan tampak yang berbeda dari nilai utama. Tampilan detail Kanji tetap menampilkan daftar bacaan lengkap yang ditulis penyedia, bukan bacaan yang disimpulkan dari kartu tetangga.

Menghapus kartu composer yang sedang disiapkan mengharuskan klik tepat pada tombol × yang ringkas; pil kartu terpilih di sekitarnya dan area komposisi kosong tidak memicu penghapusan. Sebelum popup pembuatan ditutup, composer juga memeriksa setiap jumlah minimum relasi yang diwajibkan penyedia. Definisi yang kurang menampilkan toast validasi standar dan membiarkan popup, kartu terpilih, teks masukan, serta definisi bertingkat tetap utuh untuk diperbaiki.

Rincian pelafalan dan definisi yang panjang pada judul entri mempertahankan posisi awalnya, tetapi menggunakan paling banyak 40% lebar judul dan membungkus ke baris tambahan. Tanda pisah memisahkan definisi dari pelafalan dengan lebih jelas. Komposer pembuatan menerima maksimal 8 tag, 10 definisi, dan 16 pelafalan serta menampilkan toast yang dilokalkan saat batas tercapai.

Judul dengan banyak pelafalan memakai susunan empat kolom hanya ketika bacaan tersedia: pengeras suara berada di bawah ikon cakupan, kelompok pelafalan menggunakan hingga 40% judul, dan definisi membungkus secara mandiri di sebelah kanannya. Batas 8 tag, 10 definisi, dan 16 pelafalan berlaku sama pada komposer pembuatan dan pengeditan.

Saat cabang anak karakter yang diperluas akan melewati kisi Pustaka yang terlihat, penyesuaian waktu proses memeriksa semua slot diagonal sebelum beralih ke arah utama yang berlawanan. Semua kartu akar yang terlihat juga dianggap terisi, sehingga diagonal pertama yang berada dalam batas dan bebas tabrakan dipilih agar kartu anak beserta penghubungnya tetap berada di kanvas.

### Komposisi kalimat dan transformasi

Setiap item `tag_carousels` wajib mendeklarasikan `excludeFromBrowse`: `false` mempertahankan kosakata terlihat dalam penjelajahan biasa; `true` mencadangkannya untuk composer. Keputusan penyedia ini terpisah dari kartu bantu pelafalan tersembunyi. Perilaku pemilihan filter metadata yang sudah ada tetap dipertahankan.

`literal_carousels` menyediakan satu baris tanda baca berulang yang hanya dapat dibaca; penyedia mencantumkan tanda baca bahasanya, misalnya `, . ? !` untuk bahasa Inggris atau `？！。、` untuk bahasa Jepang.

Penyedia menandai bentuk dasar verba dan adverbia dengan `verb` atau `adverb`, lalu mendeklarasikan tampilan lapisan `views` dengan `layout: transformTree`. Tampilan bernama memfilter entri hanya saat dipilih secara eksplisit; tagnya tidak menghapus kata leksikal dari penjelajahan biasa. Paket konten hanya boleh mengirim entri leksikal bentuk dasar (misalnya `歩く`), bukan satu kartu untuk setiap infleksi. Deklarasi `transformSets` tingkat skema memasok transisi keadaan deterministik. Setiap aturan menentukan keadaan asal dan tujuan serta mengganti satu sufiks melalui `removeSuffix` dan `append`; beberapa aturan dapat keluar dari keadaan yang sama dan aturan lanjutan dapat bekerja pada keadaan hasil. `matchTags` memilih kelas bentuk dasar yang sesuai agar keluarga konjugasi dapat dibedakan dengan tag seperti `godan-ku`.

```json
{
    "transformSets": [
        {
            "id": "godan-ku",
            "matchTags": ["verb", "godan-ku"],
            "baseState": "base",
            "rules": [
                {
                    "id": "potential",
                    "fromState": "base",
                    "toState": "potential",
                    "removeSuffix": "く",
                    "append": "ける"
                },
                {
                    "id": "negative",
                    "fromState": "base",
                    "toState": "negative",
                    "removeSuffix": "く",
                    "append": "かない"
                },
                {
                    "id": "desiderative",
                    "fromState": "base",
                    "toState": "desiderative",
                    "removeSuffix": "く",
                    "append": "きたい"
                }
            ]
        }
    ]
}
```

Tag transisi kalimat memilih carousel composer khusus dan dikeluarkan dari carousel masukan biasa. Visibilitas dalam penjelajahan biasa mengikuti pengaturan eksplisit penyedia `excludeFromBrowse`. Komposer pengeditan merekonstruksi token tanda baca berulang dari label kalimat tersimpan dan referensi berurutan. Pohon transformasi memiliki simpul yang dapat dijalankan: memilih bentuk hasil memperbarui pratinjau jalur, sementara kartu bentuk dasar tetap menjadi entri kanonis yang disimpan. Validasi kontrak menolak literal tanda baca duplikat, set transformasi kosong, transisi keadaan duplikat, dan aturan tanpa perubahan.

Cabang kartu anak mempertahankan setiap posisi kartu yang telah disesuaikan saat turunan yang lebih dalam dibuka. Turunan yang baru ditampilkan diukur berdasarkan kedalaman dan hanya diarahkan ke slot kanvas yang terlihat serta bebas tabrakan, sehingga mencegah lompatan leluhur, tumpang tindih kartu, dan konektor yang berdesakan selama navigasi pohon alami.

Jalur kartu anak diagonal menyediakan koridor penunjuk berkelanjutan yang lebih besar, perubahan cabang menunggu sejenak untuk memastikan niat arah penunjuk, dan kartu aktif memakai cincin fokus stabil alih-alih animasi berdenyut. Arah alternatif tetap dekat dengan sumbu pilihan sebelum mempertimbangkan slot jauh, sehingga tata letak awal lebih rapat dan konsisten.

Komposisi input dan pelafalan memakai perender input token yang dapat digunakan kembali serta implementasi karosel relasi yang sama. Karosel input tampil tepat di bawah bidang tokennya, memakai kontrol hapus ringkas dan status pilihan yang sama, serta hanya menawarkan pembuatan dependensi jika lapisan tujuan mendukung kartu buatan pengguna. Dependensi baru dimasukkan melalui perender item karosel kanonis yang dapat digunakan kembali pada komposer buat maupun edit.

Dependensi baru yang dibuat dari carousel relasi dimasukkan melalui alur pemilihan normal carousel tersebut, sehingga kartu yang dikembalikan langsung dipilih dan ditambahkan ke tahap komposisi aktif. Composer pelafalan karakter alternatif juga memperlakukan setiap relasi karakter atomik sebagai sumber pelafalan, meskipun penyedia memakai peran presentasi relasi yang lebih umum.

Composer kartu yang mendukung guratan menampilkan bagian khusus **Pola Guratan**. Penyedia pencarian mendeklarasikan ID bidang yang dapat mereka isi; penyedia yang mengiklankan bidang guratan ditampilkan di sana sebagai tindakan ringkas **Cari**, dan data guratan ternormalisasi yang dimuat digambar dalam pratinjau persegi kecil berukuran empat rem. Validasi editor bertab menandai setiap tab yang memuat data wajib tidak valid, membuka tab yang berisi bidang tidak valid paling awal, lalu memindahkan fokus ke bidang tersebut atau ke tindakan pembuatan definisi ketika definisi wajib belum ada.

Definisi pada judul popup ditampilkan tanpa awalan tanda pisah panjang. Kelompok pelafalan dan definisi menempati baris judul dan disejajarkan secara vertikal dengan judul utama kartu.

Skema lapisan dapat menetapkan `dictionary_lookup: false` untuk menyembunyikan penyedia pencarian yang mendeklarasikan kapabilitas `dictionary`. Penyedia pencarian mendeklarasikan kapabilitas netral dan ID bidang yang diisinya agar tindakan pencarian guratan hanya ditempatkan di bagian Pola Guratan. Composer karakter alternatif memperlakukan relasi non-definisi sebagai sumber pelafalan dan tidak mewajibkan definisi. Tag ditampilkan terakhir pada setiap formulir Konten. Tab wajib mempertahankan gaya normal dan hanya menampilkan tanda bintang merah; definisi wajib yang belum ada juga menandai tindakan tambahnya.

Editor Library mendelegasikan aktivasi tab, penanda tab tidak valid, dan fokus ke bidang tidak valid pertama kepada pengontrol `bindTabbedFormValidation` milik composer formulir pakai ulang. Kode Library hanya menyediakan target fokus definisi dan kelas penanda wajib yang khusus domain.

Payload formulir karakter alternatif menyalin `pronunciation_carousels` langsung dari payload formulir kosakata pada skema yang sama. Composer memakai payload yang sudah selaras itu tanpa inferensi carousel atau penyaringan relasi khusus karakter alternatif. Perutean pencarian guratan tetap menempatkan aksi **Cari** milik penyedia di dalam Pola Guratan. Rute lapisan Library menerima segmen tampilan opsional untuk tampilan Kata Kerja dan Kata Keterangan dari penyedia.

Penyelarasan payload formulir karakter alternatif memperbarui `pronunciation_carousels` beserta ID relasi yang merender carousel tersebut. Relasi milik carousel pelafalan Kosakata yang diganti dihapus, lalu relasi karakter yang digunakan carousel pelafalan kartu Kosakata dimasukkan. Karena itu formulir karakter alternatif menampilkan carousel karakter dan tidak menampilkan Kosakata di bawah Pelafalan.

Penurunan pelafalan berhenti pada pelafalan eksplisit pertama dan hanya memakai label sebagai cadangan untuk kartu karakter atomik, sehingga kata dan kalimat baru tidak diratakan menjadi bacaan karakter. Pembuatan menolak duplikat yang terlihat berdasarkan input ternormalisasi saja; konfirmasi menjelaskan bahwa melanjutkan akan memilih kartu yang ada, bukan membuat baris lain. Penyimpanan dan peninjauan permintaan push mengenali jenis `update` dan `merge`.

Definisi popup menempati baris grid kedua yang dimulai tepat di bawah judul kartu, bukan kolom khusus di sisi kanan. Bacaan tetap berada di tengah baris judul, sedangkan definisi panjang membungkus secara alami di bawah judul.

Resolusi pelafalan partikel bersifat terminal seperti karakter atomik: pelafalan partikel eksplisit dipakai terlebih dahulu, dan jika tidak ada, label partikel dipakai. Resolver tidak menelusuri referensi karakter partikel, sehingga partikel peka konteks seperti は dan が tetap dilafalkan sesuai penulisan.

Menyimpan tahap pelafalan kosong menampilkan toast kesalahan. Kartu pelafalan tersimpan menempatkan kontrol hapus di dalam kartu; memilih kartu tersimpan memindahkan referensi komponen berkelompok kembali ke tahap dan memilih ulang kartu carousel terkait untuk diedit.

Kontrol “Selalu tampilkan definisi dalam pratinjau kartu” berada di tab Definisi di samping ringkasan definisi. Editor kartu yang sudah ada juga menyediakan aksi tambah definisi; definisi baru langsung dipilih dan ditambahkan ke ringkasan yang terlihat.

Atribusi induk pada judul popup kartu menggunakan penempatan bacaan dan disisipkan sebelum penempatan definisi. Kartu yang mewarisi definisi induk mempertahankan atribusi secara utuh pada baris judul, sementara definisi tetap utuh di bawah judul.

Tag entri paket konten divalidasi, disertakan dalam identitas konten, serta disimpan pada kolom tag entri Pustaka dan teks pencarian. Kosakata bertag dari penyedia karena itu tetap tersedia bagi tampilan yang dideklarasikan seperti Kata Kerja dan Kata Keterangan setelah penyerapan.

Set transformasi mendukung aturan berantai dan bercabang tanpa batas, termasuk operasi sufiks pelafalan opsional serta penggantian definisi yang dilokalkan. Tampilan kata kerja dan kata keterangan merender jalur ini sebagai pohon teknologi yang terhubung. Memilih kartu korsel yang dapat ditransformasi membuka pohon yang sama dan menyisipkan bentuk terpilih ke dalam kalimat tersusun sambil mempertahankan referensi ke kartu dasar kanonis. Saat referensi yang ditransformasi dibuka kembali, bentuk yang ditulis akan dikenali, kartu dasar dibuka dengan bentuk tersebut, dan seluruh jalur ditampilkan bersama pelafalan serta definisi khusus transformasi.

Penyesuaian kartu anak memperlakukan setiap kartu leluhur sebagai zona terlarang mutlak. Arah diagonal dan kardinal diperiksa pada jarak yang makin besar, sehingga kartu anak yang terhalang dipindahkan dua slot atau lebih ke luar bila diperlukan, bukan melintasi atau menghilang di belakang kartu mana pun dalam rantai induknya.

Tampilan pohon transformasi dimulai sebagai kisi kartu padat selebar halaman. Kartu tanpa transformasi yang tersedia tetap tidak aktif. Membuka kartu yang dapat diperluas memindahkannya ke atas, menganimasikan kartu lainnya hingga menghilang, dan mengembangkan pohon tepat di bawah akar yang dipusatkan sepanjang lebar konten; kontrol tutup mengembalikan kisi. Memilih transformasi menyorot dan terus menganimasikan seluruh jalurnya kembali ke akar, sedangkan label transformasi ditumpuk di atas nilai agar tidak meluber pada kartu sempit.

Pohon transformasi mempertahankan kartu kata kerja atau kata keterangan sumber sebagai akar visual yang tidak berubah dan menghapus ringkasan bentuk terpilih yang berulang di bawahnya. Segmen penghubung bertemu tanpa celah dan beranimasi terus-menerus di seluruh pohon, sementara jalur asal yang dipilih tetap ditonjolkan. Mengklik kartu sumber yang sudah terbuka membuka tampilan detail standarnya.

Entri verba dan adverbia tetap berada di halaman Kosakata, dengan tag transformasi penyedia sebagai filter. Setiap aturan dapat mendeklarasikan `definitionTransform` terlokalisasi dengan batas opsional `matchPrefix` dan `matchSuffix` serta `template` wajib. Templat disusun sepanjang jalur yang dipilih dan mendukung `{{ definition }}`, `{{ stem }}`, `{{ prefix }}`, serta `{{ suffix }}`, sehingga penyedia dapat menyatakan perubahan tata bahasa alih-alih penanda tetap. Setelah Varian dipilih, tampilan detail menggambar ulang judul, pelafalan, definisi, dan masukan gambar hasil transformasi sambil menonaktifkan penyuntingan.

Graf transformasi menempatkan setiap kedalaman pada satu baris horizontal, menaruh definisi di bawah kartu, menyediakan kolom definisi selebar empat belas rem, serta membatasi luapan horizontal dan vertikal pada area graf. Kontrol popup tetap terlihat sementara konjugasi yang dalam atau sangat bercabang tetap mudah dibaca.

Transformasi definisi juga dapat mendeklarasikan `replacements` terlokalisasi yang berurutan. Substitusi pertama yang cocok menulis ulang transformasi sebelumnya sebelum templat cadangan digunakan, sehingga mendukung rantai kontekstual seperti `to (want to) exist` → `to (have wanted to) exist`; templat dengan `{{ definition }}` dapat menambahkan makna, misalnya `to (want to) exist (and then)`. Entri tanpa transformasi ditampilkan sebagai kartu akar yang terpusat di atas baris transformasi pertama.

Referensi kalimat dapat mendeklarasikan `transformation: { "setId": "...", "path": ["rule-id", "..."] }`. Cognis memvalidasi bahwa jalur tersebut berlaku pada entri dasar yang dirujuk, menyimpannya bersama relasi, lalu menemukan bentuk hasil yang tepat tanpa heuristik label. Detail hasil transformasi memakai penanda anak standar untuk menampilkan **Dari: {induk}**; memilih anotasi induk tersebut membuka verba atau adverbia kanonis.
Komposisi judul cadangan mengikuti hierarki pustaka: kalimat dapat menaut ke kata, kata dapat menaut ke unit tulisan majemuk dan atomik, serta unit tulisan majemuk dapat menaut ke unit tulisan atomik. Entri kosakata homograf tidak pernah dianggap sebagai komponen ejaan entri kosakata lain; entri seperti bacaan bahasa Jepang untuk bunga dan hidung `はな` masing-masing menaut secara mandiri ke `は` dan `な`.

Pembuatan kartu secara inline menyimpan pilihan karakter pelafalan yang masih disiapkan sebelum kartu dibuat. Menyimpan bacaan yang sudah diberikan oleh pencarian melampirkan tautan karakter terpilih tanpa menambahkan pelafalan duplikat. Nilai pencarian langsung ditampilkan ulang dengan format baris daftar pelafalan, dan bacaan kosakata serta kalimat yang disusun otomatis tetap terlihat saat masukan utama berubah. Judul detail mencocokkan kelompok bacaan berdasarkan bacaan lengkapnya, bukan posisi dalam daftar, dan dapat menghubungkan bacaan yang belum tertaut ke kartu karakter kanonis.

Judul dan pelafalan kosakata yang ditransformasi menautkan satuan tulisan kanonis dari bentuk yang ditampilkan. Digunakan Oleh juga mencakup komposisi ejaan dan pelafalan kanonis yang lengkap, sehingga kana gabungan dapat menautkan kembali ke kosakata meskipun referensi tersimpan menunjuk satuan yang lebih kecil. Hubungan langsung tetap terlihat; komposisi yang tidak lengkap tidak menghasilkan tautan sebagian.

Daftar hubungan dalam detail menampilkan tetangga langsung. Digunakan Oleh, Contoh Penggunaan, dan pohon hubungan mengecualikan entri yang hanya dicapai melalui induk ejaan atau pelafalan lain, termasuk referensi berkelompok. Tautan langsung tetap tersedia, dan referensi siklik tidak menyebabkan penelusuran berulang. Item Serupa tetap menampilkan entri pada lapisan yang sama.

Hubungan langsung tetap terlihat meskipun jalur melalui entri perantara mencapai kartu yang sama. Referensi tersimpan, referensi berkelompok, dan komponen judul kanonis mempertahankan tautan langsung, mendukung あ → ある + あるく serta あ → ある → あるく. Hanya hubungan yang dicapai semata-mata melalui induk lain yang dikecualikan.

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/adapters/study/flashcards/technical).

Penulisan ketergantungan memeriksa visibilitas setiap hubungan, termasuk referensi berkelompok. Kartu pribadi dapat memakai kartu bersama yang dapat dibaca dan komponen pribadinya sendiri; kartu kelas memerlukan komponen global atau dari kelas yang sama; kartu global memerlukan komponen global. Usulan pembaruan memvalidasi skema referensi sebelum pengajuan, persetujuan penerbitan memeriksa kembali ketergantungan terkini, dan perubahan tidak boleh membatalkan keabsahan penerbitan yang tertunda. Konten bersama tidak dapat dikembalikan ke cakupan pribadi jika kartu bersama yang bergantung padanya atau permintaan tertunda masih memerlukan visibilitas yang lebih luas. Petunjuk izin dikembalikan setelah pembuatan dan perubahan serta mengikuti akses tulis kelas.

Penghapusan mengonfirmasi semua kartu turunan yang dapat dihapus berdasarkan aturan kaskade dan pembatasan, termasuk referensi berkelompok. Kartu yang hanya dipisahkan tetap disimpan. Transaksi memeriksa kepemilikan, akses kelas, perlindungan, dan peninjauan tertunda pada setiap kartu sebelum menghapus apa pun. Kartu terbatas yang dicapai melalui kaskade lain tidak gagal akibat urutan penelusuran. Pembuatan kartu bersama menawarkan penyimpanan pribadi jika cakupan ketergantungan terlalu sempit. Bantuan penerbitan dapat mengajukan komponen terbawah yang memenuhi syarat, termasuk definisi tersembunyi, sebelum mengajukan kartu induk setelah persetujuan.

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Impor kamus dan draf

Hasil kamus dapat ditinjau sebelum menerapkan pelafalan, klasifikasi, tag, referensi, dan definisi tiap makna. Pelafalan yang diimpor langsung muncul dengan kontrol yang sama seperti pelafalan yang disimpan manual. Pelafalan otomatis mengikuti perubahan masukan utama sambil mempertahankan alternatif pengguna. Tab wajib memiliki satu penanda dan tombol tambah definisi lebih ringkas.

Kontrak lookup umum menerima `class`, `tags`, `definitions` (terjemahan lokal dan asal), serta `sourceUrl`. Data khusus penyedia disimpan dalam bidang yang dideklarasikan penyedia; modul Jepang mendeklarasikan `dictionary_data` tersembunyi untuk menyimpan rekaman Jisho lengkap. Aturan cakupan, deteksi konflik, validasi dependensi, dan pembersihan saat pembatalan juga berlaku bagi definisi yang diimpor.

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Pembuatan oleh administrator dan pencarian pola goresan

Administrator membuat kartu langsung di ruang nama global tanpa kontrol Publikasikan. Definisi yang dibuat langsung atau diimpor dari kamus menggunakan tujuan global yang sama; dependensi pribadi harus diterbitkan sebelum penyimpanan. Pencarian Pola Goresan langsung menerapkan pola penyedia tanpa membuka pratinjau kamus.

### Pencarian mengisi penyusun kartu

Nilai penyusun yang sudah ada memerlukan konfirmasi penggantian sebelum pencarian (kecuali impor hasil pencarian yang sudah dipilih). Penolakan, hasil kosong, atau kegagalan permintaan sebelum penerapan mempertahankan draf. Pencarian pola goresan terfokus hanya menerapkan saran pertama jika berisi goresan, tanpa membuka pemilih. Impor kamus mengikuti kontrak pemilihan di bawah. URL sumber disimpan dalam data sumber tersembunyi, bukan sebagai tautan.

### Impor yang terselesaikan dan definisi yang dapat diedit

Impor kamus memetakan ID catatan penyedia ke kartu terpasang yang dapat diakses sebelum menambahkan tautan biasa atau berkelompok. Target yang hilang atau ambigu membiarkan nilai hasil tanpa tautan dengan peringatan, bukan menghalangi penyimpanan. Definisi yang telah disimpan memiliki tindakan Edit melalui editor kartu yang memeriksa izin, dan perubahan tersimpan memperbarui ringkasannya. Bidang skema tersembunyi, termasuk data sumber kamus, tidak ditampilkan dalam formulir tetapi nilai tersimpannya dipertahankan.

### Keadaan pencarian editor

Pencarian goresan disembunyikan saat pola yang berhasil diambil tersedia, termasuk pola dari hasil kamus atau kartu tersimpan. Menghapus pola menampilkan pencarian kembali. Editor definisi menampilkan terjemahan di Konten tanpa tab Definisi yang berlebihan. Makna kamus yang dipisahkan titik koma menjadi definisi tersendiri yang langsung disimpan, dengan terjemahan yang sesuai dan metadata sumber asli tetap tersimpan. Makna terstruktur menggantikan tautan definisi sumber gabungan.

### Tautan pelafalan kamus

Impor kamus menyelesaikan pelafalan lengkap ke Kana terpasang melalui kecocokan lengkap terpanjang, termasuk karakter gabungan seperti きょ dan っく serta posisi berulang. ID entri kanonis disimpan dalam kelompok bacaan berurutan; bacaan dengan karakter yang hilang tidak ditautkan sebagian. Definisi menggunakan kembali kartu yang cocok atau membuat kartu melalui alur editor biasa. Karusel tetap menjadi cara utama membuat kartu turunannya. Karakter dan partikel tetap menjadi lapisan hanya-baca yang dikelola penyedia. Editor kalimat tidak menawarkan pencarian kamus.

### Pemilihan hasil kamus

Pencarian penyusun memakai label lengkap termasuk komponen yang disusun. Pelafalan kosakata ditulis atau diimpor, bukan dihasilkan dari bacaan Kanji. Saran dengan label ternormalisasi yang sama dikelompokkan dengan menggabungkan bacaan, definisi, dan tag. Satu kecocokan persis setelah normalisasi langsung diterapkan. Jika tidak, pemilih menampilkan pratinjau; memilih kandidat langsung menerapkannya dan mengganti input jika label berbeda. Lanjutkan atau menutup pemilih tanpa pilihan memakai kecocokan persis jika tersedia; jika tidak, Lanjutkan dinonaktifkan. Tanpa kecocokan persis, penutupan tidak menerapkan apa pun atau membuat definisi. Perubahan teks bebas yang telah dikonfirmasi membatalkan persetujuan pencariannya. Pelafalan kalimat diturunkan dari komponen; pencarian kamus untuk kalimat dinonaktifkan.

### Input kosakata dipertahankan

Pencarian kamus kosakata mempertahankan teks yang ditulis, urutan komponen, dan kartu input yang dipilih sambil mengimpor bidang pendukung, pelafalan, dan definisi. Formulir menggunakan kembali definisi yang cocok dengan perbandingan ternormalisasi yang sama seperti API; definisi yang baru diimpor langsung disimpan dalam cache agar makna berulang tidak menyebabkan konflik. Penggunaan kembali menghormati cakupan tujuan dan mempertahankan terjemahan definisi yang ada.

### Kalimat bertransformasi dan cakupan

Pembuatan, penyuntingan, dan tampilan detail kalimat menurunkan pelafalan dari transformasi yang dipilih pada setiap referensi berurutan. Kata dasar yang berulang mempertahankan posisi dan jalur transformasi terpisah. Tanda baca yang dideklarasikan tetap terlihat tanpa menghalangi tautan judul di sekitarnya; tautan judul dan pelafalan membuka bentuk yang dipilih serta mempertahankan navigasi kembali ke kata dasar. Pemindahan cakupan menjalankan alur Study Library yang terdaftar, mengembalikan izin terbaru, dan mempertahankan kartu milik sendiri setelah dipindahkan. Aksi bernama “Pindahkan ke: Pengguna” karena kartu bersama kembali ke cakupan pengguna pembuat aslinya. Konten penyedia, kartu bersama yang bergantung, permintaan tertunda, dan pembatasan akses tetap mencegah pemindahan tidak valid. Instruksi kontribusi secara tegas melarang pengumuman kapabilitas, aksi, rute, atau alur tanpa implementasi yang dapat dijalankan.

### Komponen yang ringkas

Validasi masukan, pola pengenal, bahasa definisi, dan arah varian memakai fungsi bantu bersama yang terfokus. Penanganan audio konten memiliki modul tersendiri, dan paket konten langsung memakai identitas rekaman stabil.

### Pencarian kamus dan cache

Pencarian menerima string tidak kosong dengan panjang maksimum 100 unit kode UTF-16 sebelum dan sesudah normalisasi Unicode NFKC, pemangkasan dan penggabungan spasi. Penemuan dan pencarian memerlukan penyedia yang dapat dicari dengan kapabilitas `dictionary`; keduanya hanya memakai lapisan yang didukung penyedia dan tidak dinonaktifkan melalui `dictionary_lookup: false`. Kunci cache mencakup ID dan revisi cache penyedia, ID dan versi skema, serta kueri ternormalisasi. Hasil membawa ID skema dan lapisan serta sidik jari `dictionarySource: {cacheKey, resultKey}`; makna yang berbeda tetap terpisah terlepas dari peringkat. Cache bersama tidak memuat tautan kartu khusus akun. Setelah memperoleh hasil cache, Pustaka mencocokkan hanya kartu yang saat ini dapat dibaca dan tidak tersembunyi pada cakupan akun terdaftar; `existingEntryId` tidak ada jika tidak cocok atau akun tidak terdaftar pada bahasa tersebut. Pencarian baru dan dari cache menjalankan alur terdaftar `study:library:search`.

Core memiliki kebijakan cache melalui `core:cache`. Snapshot yang masih berlaku diperiksa ketika dipakai setelah satu jam, menerbitkan perubahan pada penggunaan berikutnya setelah interval penerbitan dua belas jam, dan kedaluwarsa setelah 24 jam tanpa pemeriksaan berhasil. Pemuatan bersamaan berbagi satu pemeriksaan. Kegagalan pemeriksaan snapshot yang masih berlaku mempertahankan hasil terbit; kegagalan pemuatan pertama atau setelah kedaluwarsa menggagalkan pencarian. Pustaka menyimpan snapshot setelah mulai ulang, menghapus yang kedaluwarsa saat menulis, dan membatasi penyimpanan hingga 1.024 kunci kueri dengan menghapus entri lain yang paling cepat kedaluwarsa terlebih dahulu. `cached` menandai snapshot tersimpan yang masih berlaku; `cachedAt` adalah waktu penerbitan, bukan waktu pemeriksaan terakhir. Modul mengambil hasil penyedia tanpa menjadwalkan penyegaran atau mengelola cache host. Pemeriksaan Jisho memerlukan respons pencarian biasa; tidak ada kontrol penyegaran manual.

### Peninjauan dan pemindahan

Administrator dan pemilik langsung memindahkan kartu pribadi ke cakupan bersama yang diizinkan; pelajar mengirim permintaan peninjauan. Seluruh teks dan ikon tujuan dapat diklik. Permintaan menampilkan kartu yang diajukan, perubahan yang diusulkan, cakupan, pembuat, waktu, status, dan tindakan ringkas sesuai izin. Riwayat keputusan, termasuk penarikan, tetap terlihat. Perubahan kartu dan keputusan berlangsung dalam satu transaksi basis data dengan perubahan status tertunda bersyarat. Validasi gagal membatalkan keputusan; keputusan usang atau berulang ditolak. Salinan pengajuan mempertahankan konten yang ditinjau dan mencegah persetujuan setelah sumber berubah.

### Resolusi Kamus yang Efisien

Hasil kamus ditampilkan setelah referensi berhasil dimuat. Pratinjau hanya mengambil ID entri atau ID penyedia yang dirujuk serta karakter dasar untuk pelafalan. Seluruh pustaka karusel dimuat saat membuka editor atau kartu tertaut. Daftar entri memuat referensi sekaligus, bukan per kartu. Daftar permintaan menggunakan baris yang tersedia dan tidak membaca sumber untuk permintaan tanpa izin atau yang sudah selesai. Pencarian dan tinjauan memakai pemilih visibilitas yang sama untuk kolom tersembunyi. Relokasi yang disetujui menjalankan alur terdaftar yang sama dengan relokasi langsung di dalam transaksi keputusan.

Daftar referensi mempertahankan urutan dan jumlah kemunculan setiap karakter. Untuk `test`, urutannya adalah `t`, `e`, `s`, `t`. Kedua huruf `t` menautkan kartu yang sama.

Jika input pembuatan memuat `dictionarySource`, Pustaka menyimpan kunci hasil hanya jika kedua hash memiliki format yang diharapkan dan snapshot tersimpan cocok dengan kunci hasil, skema, lapisan, dan label ternormalisasi. Sumber yang tidak terverifikasi tidak menghasilkan sidik jari kamus tersimpan.

Navigasi belajar hanya meminta tinjauan tertunda; halaman Permintaan tetap menampilkan riwayat status lengkap.

Permintaan Saya menampilkan riwayat semua status yang diajukan dalam mode baca saja. Tertunda adalah satu-satunya antrean peninjauan. Header menampilkan avatar profil dan tautan pemohon/peninjau; waktu keputusan tersedia pada label status. Judul kartu, pelafalan utama, dan definisi berbagi ringkasan yang dapat diperluas, dengan kartu terkait dikelompokkan menurut relasi. Penurunan visibilitas memakai gaya tombol batal. Arah pemindahan yang bertentangan atau tujuan yang tidak berubah menonaktifkan kontrol sampai pilihan yang bertentangan dihapus.

### Graf bacaan kamus

Data sumber kamus tetap menjadi metadata tersembunyi dalam penyusun kartu dan tampilan detail. Pelafalan impor memakai bacaan Kosakata tersembunyi dengan cakupan yang sama dengan kartu induknya. Kanji dengan beberapa bacaan memakai satu rekaman tersembunyi per bacaan, dengan tautan judul ke Kanji sumber dan tautan pelafalan Kana berurutan; Kanji dengan satu bacaan terhubung langsung ke Kana. Bacaan kata lengkap memakai segmen bacaan Kanji tersedia yang paling dekat dan Kana sisanya. Definisi ditautkan langsung ke bacaan tersembunyi. Cognis menyelesaikan identitas penyedia dan menyimpan graf secara atomik melalui validasi bidang, lapisan, dependensi, dan ACL biasa. Karakter dan partikel tetap dikelola penyedia. Gema Katakana berlebihan dari bacaan Hiragana setara disaring kecuali kamus menyatakan ejaan Katakana tersebut; bacaan on Kanji resmi dan bacaan kata serapan asli dipertahankan.

### Tahap operasi tervalidasi

Impor kamus berulang memakai ulang kartu bacaan tersembunyi yang cocok sehingga tidak menimbulkan konflik duplikat. Validasi dan persistensi berjalan dalam tahap ctx yang sesuai; penyuntingan memakai alur pembaruan dan penolakan hook membatalkan penulisan. Permintaan pencarian tidak valid menerima kode validasi aman; kegagalan internal tak terduga menerima kesalahan server generik. Validasi definisi bersama ditempatkan dalam reuse milik komponen.

Core 0.3.109 · Library 2.24.43 · Study 1.8.44

### Komposisi dan pemindahan

Menyorot kartu karusel menandai semua penempatan yang sesuai tanpa penghitung posisi. Seret penunjuk mengurutkan penempatan tanpa memilih teks. Saran kata kerja yang diketik membuka pemilih transformasi dua kolom yang lebih lebar. Definisi tertaut dapat dilepas melalui ikon tempat sampah dan mempertahankan urutan makna kamus. Pengikatan ulang mengganti pendengar sebelumnya; penghapusan kelompok hanya membuka satu konfirmasi.

Pemindahan kartu bersama ke ruang pribadi memerlukan konfirmasi dan permintaan peninjauan administrator, termasuk bagi administrator. Persetujuan menghitung ulang kartu turunan yang kehilangan akses dan menghapus kaskadenya secara atomik bersama pemindahan; kartu pribadi yang kompatibel tetap ada. Kartu terlindungi, konten penyedia, dan permintaan turunan yang masih tertunda menghalangi persetujuan. Izin penghapusan biasa tidak berubah. Permintaan berhasil menampilkan notifikasi singkat; pemilik kartu yang dihapus menerima pemberitahuan kategori Study. Endpoint move-to-personal mengembalikan HTTP 201 dengan permintaan tertunda, bukan kartu yang sudah dipindahkan.

### Transformasi kamus

Kartu transformasi menyelaraskan judul, bacaan, dan definisi dalam satu kolom. Tindakan bentuk dasar memakai gaya tombol netral. Saat menyeret, penanda sisipan vertikal tampil sebelum atau sesudah penempatan tujuan. Impor Jisho menyimpan tag keluarga konjugasi yang didukung pada kartu kosakata; kata kerja yang baru dibuat membuka pemilih transformasi sebelum ditambahkan ke komposisi induk. Kata keterangan mempertahankan kelasnya; skema Jepang saat ini tidak mendefinisikan transformasi kata keterangan.

Penyedia kamus dapat mengembalikan prerequisites berupa daftar { key, layer, label }. Setelah hasil dipilih dalam penyusun, Cognis menyelesaikan kartu tulisan gabungan yang sudah ada dalam cakupan tujuan atau mengambil dan membuat kartu yang belum ada beserta definisi dan graf bacaannya. Karakter atomik dan partikel tidak dapat dibuat melalui jalur ini. Kunci alias diganti dengan ID kanonis pada kartu utama dan referensi bacaan tersembunyi. Masukan kosakata tetap utuh; referensi tulisan impor hanya digunakan selama masukan masih sesuai dengan pencarian. Menelusuri hasil pencarian tidak membuat kartu prasyarat.

Kolom wajib yang belum ada dilengkapi melalui penyedia pencarian tambahan yang terdaftar sebelum penyimpanan; pola goresan Kanji berasal dari KanjiVG. Setiap Kanji, definisi, dan bacaan tersembunyinya disimpan sebagai satu graf tervalidasi dalam cakupan yang ditentukan.

### Identitas dan Impor Kartu

Konflik penggabungan menjalankan alur terdaftar: administrator menerapkan tambahan langsung, sedangkan pelajar mengajukan tinjauan untuk kartu bersama. Komposisi masukan dan nilai tunggal asli dipertahankan; bacaan, makna, tag, dan graf bacaan tersembunyi yang memenuhi syarat ditambahkan. Dependensi pribadi tidak dapat masuk ke graf bersama; penggabungan gagal mempertahankan draf. Bacaan impor ditelusuri melalui kartu tersembunyi ke Kana individual; penyuntingan mengganti tautan kelompok lama. Pembuatan berhasil menampilkan notifikasi singkat. Karusel dengan relasi sama mempertahankan pilihan satu sama lain, termasuk penghubung kalimat.

Filter mencerminkan konten terlihat pada lapisan terpilih. Relokasi mempertahankan identitas kartu dan mencatat `relocatedAt`; kartu yang dipindahkan tidak dilaporkan sebagai baru, termasuk setelah perpindahan pribadi/bersama berulang. Kartu global baru dan konten penyedia baru tetap mendapat notifikasi. Permintaan menyimpan konteks kartu turunan asli beserta detail dan makna. Riwayat berizin mempertahankannya setelah relokasi; sumber yang dihapus ditampilkan sebagai tidak tersedia.

### Tata letak kartu anak

Kartu anak yang dibuka menempati posisi kosong terdekat di sekitar cabang aktif; kartu latar yang diredupkan tidak mendorongnya ke ujung kisi. Posisi leluhur tetap stabil ketika anak yang lebih dalam dibuka. Jika cabang membutuhkan lebih banyak ruang vertikal, kisi menyediakan ruang tambahan yang dapat digulir dan melepaskannya saat ditutup. Perubahan ukuran jendela atau kartu menghitung ulang posisi. Penunjuk dan fokus papan ketik mengendalikan visibilitas cabang secara konsisten; menekan lama kartu anak melanjutkan cabang yang sedang aktif. Perhitungan tata letak tertunda digabungkan dan dibatalkan ketika cabang ditutup.

[Impor Pustaka Terstruktur](/docs/adapters/study/library/technical)

### Penelusuran dan Favorit Study

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/study-language-framework/technical).

### Hasil Pencarian Kamus

Pencarian kamus membuka `/study/library/search` tanpa parameter URL. Klien gateway menyimpan kueri, bahasa, dan penyedia terakhir dalam preferensi server per akun, yang diambil melalui sesi terautentikasi; akun lain tidak dapat membacanya. Beberapa hasil ditampilkan dalam baris pratinjau horizontal. Memilih pratinjau memperbarui satu tampilan detail dan mempertahankan posisi gulir. Satu hasil langsung membuka detail. Lencana tampil sekali, data mentah penyedia disembunyikan, dan pembuatan kartu memakai composer serta resolusi dependensi yang ada. Masa berlaku dan penyegaran cache tetap menjadi tanggung jawab Cognis core.

### Bentuk kata opsional dan pratinjau yang terjangkau

Setiap keluarga transformasi mendeklarasikan `flag` wajib, seperti `transform:verb` atau `transform:plural`, beserta `matchTags` gramatikalnya. Hanya kartu dasar dengan flag tersebut yang mengaktifkan keluarga. Flag yang tidak dikenal atau tidak produktif gagal divalidasi. Bentuk merupakan tampilan hanya-baca dengan UUID dasar kanonis dan `{setId, path}`; bentuk tidak boleh dibuat, diimpor, atau disertakan sebagai kartu mandiri. Homograf leksikal dengan kelas gramatikal berbeda tetap sah.

Komposisi judul kalimat eksplisit mempertahankan spasi di antara unsur tertaut, termasuk kartu multikata dan transformasi terpilih. Spasi tetap berupa teks biasa; kata kanonis dan tanda baca tetap dapat dinavigasi. Unsur yang hilang atau tanda baca yang tidak dideklarasikan tetap menyebabkan komposisi tidak lengkap ditolak.

### Audio pelafalan

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Audio kamus dan cache host

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Komposisi dengan jeda dan penggantian manual

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Sembunyikan jawaban menulis

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Umpan Balik dan Tautan

Tautan kartu Explore menyertakan identitas kanonis kartu pada `/study/explore/<language>/<layer>/<card-id>`. Ctrl-klik, Command-klik, dan Shift-klik mempertahankan perilaku bawaan peramban; kunjungan langsung membuka pratinjau kartu yang diminta. Membuka kartu yang belum dijawab dihitung sebagai percobaan dengan bantuan. Navigasi biasa mempertahankan antrean dek untuk tombol Kembali peramban.

### Media dan Pengiriman

Gambar referensi ditampilkan sebagai gambar mini pada editor Library dan tampilan detail hanya-baca, termasuk gambar bawaan modul. Kontrol hapus merah muncul saat gambar diarahkan atau mendapat fokus papan ketik, dan selalu terlihat pada layar sentuh. Penghapusan tidak memerlukan konfirmasi, mengosongkan draf serta pemilih berkas, dan membuang unggahan sementara yang belum digunakan. Menutup editor yang belum disimpan juga melepaskan pratinjau serta berkas sementara; kartu tersimpan dan riwayat permintaan mempertahankan gambar yang dirujuk. Tombol hapus memiliki latar buram agar tetap terbaca di atas foto. Berkas gambar khusus dan referensi tersimpan bertahan setelah server dimulai ulang dan penyedia dimuat ulang, termasuk pembaruan penyedia pada kartu yang disunting.

Perekaman mikrofon menunggu jawaban izin peramban, mencegah permintaan ganda dan penyimpanan saat izin belum dijawab, serta menghentikan aliran yang diberikan setelah editor ditutup. Penolakan izin dan ketidaktersediaan perekaman memiliki pesan terpisah. Mikrofon, Putar, dan Muat Ulang berada pada satu baris dengan ukuran sama. Jamak kolektif memakai satu kotak centang untuk keluarga nomina yang cocok; pilihan yang tidak sesuai tetap tersembunyi. Nama berkas audio disembunyikan. Putar memutar unggahan sementara atau rekaman mikrofon terbaru; respons audio tersimpan yang terlambat tidak menggantikannya. Saat merekam, hanya ikon mikrofon yang berwarna merah, termasuk saat diarahkan; tombol mempertahankan gaya tema biasanya.

Notifikasi Study mengambil kapabilitas saat pengiriman sehingga urutan mulai dan pengaktifan ulang komponen tidak menonaktifkan pengiriman secara permanen. Tanda terima diperiksa: pengiriman tanpa pengirim yang berhasil dilaporkan sebagai kegagalan, kegagalan sebagian dicatat, serta penerima dan pengirim yang berhasil dapat diaudit.

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/ui/technical).

### Media Belajar

Gambar referensi pada detail kartu membentuk deretan horizontal dengan bilah gulir tersembunyi. Pemutaran audio mengirim judul kartu, lapisan, Cognis sebagai artis, dan ikon aplikasi ke pusat media sistem, disertai kontrol putar/jeda/hentikan serta pembersihan saat tampilan ditutup. Berkas kalimat bawaan diprioritaskan daripada komposisi yang dibuat. Modul pendamping menyediakan 34 rekaman kalimat Jepang dan 45 rekaman kalimat Inggris secara langsung; 124 klip kana Jepang dibuat ulang dengan teks Jepang dan suara yang ditentukan secara eksplisit.

### Pembuatan Ulang Audio

Pembuatan ulang rekaman kartu global hanya memperbarui bidang audio dan indeks pencarian. Identitas wajib, skema, klasifikasi, kepemilikan, media khusus, dan referensi berkelompok tetap utuh. Pemeriksaan stempel waktu optimistis menolak perubahan bersamaan alih-alih menimpanya. Pemutaran berikutnya memakai rekaman baru yang tersimpan dalam cache.

### Kontrol Hapus Pelafalan

Chip pelafalan tersimpan menempatkan tombol hapus di samping komponen bacaan dengan jarak tersendiri, termasuk pada tata letak kanan ke kiri. Tombol X tidak menutupi bacaan pendek maupun panjang.

### Isolasi Bahasa Study Nonaktif

Study Library memeriksa kapabilitas bahasa aktif sebelum menyediakan skema, kartu, audio, gambar, aset paket, atau permintaan tinjauan tersimpan. Bahasa nonaktif hilang dari hasil penelusuran dan pembacaan langsung ditolak. Pengaktifan kembali memulihkan akses tanpa menghapus konten. Status penyedia runtime tetap terpisah dari penyimpanan konten.

### Pencarian Registri Bahasa Aktif

Ketersediaan pustaka membaca kontribusi bahasa dari registri sistem aktif, bukan penyimpanan kapabilitas lokal adaptor. Menonaktifkan satu bahasa tetap mengizinkan skema, kartu, dan dependensi dek awal bahasa lain; mengaktifkannya kembali memulihkan konten tersimpan. Registri publik diutamakan daripada salinan lokal yang sudah usang.

Pembaruan paket otoritatif mempertahankan entri penyedia yang dihilangkan jika masih dapat dijangkau dari kartu pengguna atau kartu penyedia yang disunting. Perlindungan mengikuti ketergantungan rekursif dan siklus; isi penyedia yang usang tanpa rujukan tersebut tetap dapat dipangkas.

Pratinjau kartu yang sesuai di kisi Explore diburamkan dan tidak dapat digunakan selama karakternya terbuka di papan gambar. Penempatan berulang dan yang baru dirender mengikuti keadaan yang sama; mengganti karakter, menutup papan, atau meninggalkan halaman memulihkannya tanpa mengubah ukuran kartu.

### Dekode Notifikasi Sekali

Notifikasi permintaan mendekode entitas XML dalam satu lintasan dan menyisipkan nilai akun serta permintaan sekali sebagai data literal. Teks entitas yang dikodekan tetap dikodekan pada tingkat berikutnya. Teks bahasa pilihan yang kosong atau tidak tersedia menggunakan nilai bahasa Inggris; nilai bahasa Inggris yang tidak tersedia menghasilkan galat eksplisit. Empat katalog sumber daya disimpan dalam cache selama masa hidup pemberi notifikasi, dan pembacaan yang gagal dapat dicoba kembali.

### Transformasi yang Dihasilkan

Aturan mengubah ejaan dan pelafalan melalui penghapusan dan penambahan akhiran, operasi awalan opsional, alternatif `suffixes` berurutan, serta `forms` per lema untuk tata bahasa tidak beraturan. Pengecualian menggantikan operasi teks umum. Jalur menggabungkan beberapa keadaan termasuk bentuk multikata; siklus yang terus berkembang ditolak. Templat definisi diinterpolasi sekali dan teks sisipan tetap diperlakukan sebagai data.

Detail, validasi kalimat, dan audio menggunakan resolver yang sama. Tampilan turunan mempertahankan gambar referensi tetapi menghapus bidang audio dan goresan dasar. Pencarian audio menggunakan ejaan turunan dan pelafalan utama; regenerasinya tidak mengubah kartu dasar. Latihan menulis menyusun pola karakter menurut ejaan turunan, mempertahankan kelompok goresan, dan mengabaikan spasi. Pengujian rekaman mewajibkan klip berjalur untuk setiap aturan aktif. Representasi kartu bentuk tersimpan dan alias kompatibilitas tidak didukung.

Kontrak penyedia publik mendeklarasikan `transformationModel: "generated"`; kedua modul bahasa mewajibkannya sebelum mendaftarkan penyedia. Setiap aturan keluarga aktif harus dapat diturunkan untuk sumber tersebut. Aturan dapat mendeklarasikan `resultClass` saat bentuk mengubah kelas gramatikal, misalnya adjektiva menjadi adverbia. Referensi eksplisit yang tidak valid ditolak alih-alih diganti bentuk dasar.

Penyedia UI Library menyediakan `study:library:presentation.titleComposition(detail, schemas)` bagi konsumen yang memerlukan unsur judul kanonis dan berurutan. Grup referensi yang ditulis, teks literal, dan transformasi terpilih diselesaikan dengan logika yang sama seperti judul detail Library. Kapabilitas dihapus saat penyedianya dinonaktifkan. Flashcards memerlukan penyedia ini dan menampilkan setiap unsur judul tertaut sebagai tombol bertema; perpindahan ke Explore mempertahankan transformasi terpilih.

### Klasifikasi pembelajaran terkurasi

`detail.tags` pada lapisan menentukan daftar eksplisit pil pembelajaran terlokalisasi; tag internal tetap tersimpan untuk transformasi dan penyuntingan. Hanya tag dengan `filterable` yang menjadi filter. Label pilihan dilokalisasi dan filter mengikuti urutan pilihan penyedia. Bidang opsional dapat memakai `detail.autoSelectSingle: false` agar tampilan awal tidak difilter.

Bidang string dapat mendeklarasikan `derivation: { kind: "rankedReferences", relationships, values, requireAll, transformationValues }`. Nilai diurutkan dari termudah hingga tersulit. Resolusi memakai ID referensi kanonis dan peringkat aturan transformasi yang dipilih. Nilai bidang yang ditulis menetapkan persyaratan tata bahasa minimum. Kalimat cocok tepat dengan persyaratan tersulit: N5 + N4 cocok dengan N4, sedangkan kalimat hanya N5 atau yang mengandung N3 tidak cocok dengan N4. Klasifikasi yang hilang, ambigu, atau tidak dapat diakses tetap tidak terklasifikasi saat `requireAll` aktif. Hasil dicache per render, tidak mengubah kartu tersimpan, dan diperbarui mengikuti isi referensi.

### Profil kesulitan generik

Kedua modul Study memakai bidang kanonis `difficulty_level`. Normalisasi dan uji kontrak yang identik membaca `data/library/difficulty.json`; label, urutan pilihan, pemetaan tag sumber, nilai dasar, serta persyaratan transformasi merupakan data. Bahasa Jepang menampilkan JLPT N5–N1; bahasa Inggris memakai kategori pemula/menengah/lanjutan yang sudah ada. Nilai tidak dikenal tetap tidak terklasifikasi. Host memberi peringkat pada bidang yang dideklarasikan tanpa aturan khusus bahasa atau nama bidang alternatif.

### Tandai setiap kartu yang dibuka sebagai dilihat

Membuka detail melalui tautan langsung, relasi, atau navigasi sebelumnya/berikutnya mencatat kartu kanonis untuk pengguna yang terautentikasi. Editor memakai jalur yang sama. Penulisan berhasil menghapus penanda pratinjau terkait dan memperbarui status lokal; permintaan dari hover dan pembukaan bersamaan digabungkan. Kegagalan tetap dapat dicoba lagi tanpa memblokir detail. Pembukaan yang gagal atau dibatalkan tidak menandai kartu yang belum dilihat; detail terbuka tidak menampilkan pil Baru yang sudah usang.

Kolom pilihan tunggal opsional menyertakan pilihan **Belum ditentukan** yang dilokalkan. Mengedit kartu tanpa klasifikasi tetap mempertahankan tingkat yang belum diketahui alih-alih otomatis memilih tingkat pertama.

Pembacaan konteks pencarian kamus memakai `study:library:readSearchContext` dengan tahap otorisasi dan resolusi. Penulisan tetap memakai `study:library:searchContext` dengan validasi sebelum penyimpanan agar ekstensi alur dapat menyesuaikan masukan sebelum validasi layanan. Kedua operasi menolak identitas tautan berbagi. Penulisan berhenti pada 16 KiB dengan HTTP 413; JSON rusak mengembalikan HTTP 400 tanpa mengganti status tersimpan. Kegagalan tak terduga hanya menampilkan kode kesalahan stabil.

### Notifikasi dan penyimpanan

Pengumuman konten dan penghapusan Library memuat teks bahasa Inggris, Jerman, Indonesia, dan Jepang dari katalog XML, memakai bahasa Inggris sebagai cadangan, serta melalui `study:library:notifyContent`. Label kartu tidak ditafsirkan ulang saat substitusi. Penulisan kelas dengan hak istimewa tetap membutuhkan kelas tujuan yang ada. Observasi papan peringkat dibatalkan saat penyimpanan gagal; pergantian musim menghitung ulang hasil akhir setelah proses dimulai ulang dan memulihkan keadaan jika gagal disimpan. Administrator terverifikasi dapat melepas ikatan sumber integrasi yang cocok tanpa menjadi anggota ruang.

### Halaman Study luring kosong

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/ui/technical).

### Aset Study Luring

Kedua varian tema ikon popup disiapkan melalui kapabilitas aset luring host yang mengikuti masa hidup penyedia. Penelusuran tersimpan dan menggambar tetap tersedia. Penyuntingan konten dinonaktifkan saat luring, termasuk Sunting pada popup terbuka ketika koneksi hilang. Ikon dekoratif yang tidak tersedia menampilkan label tindakan terjemahannya.

### Ketersediaan Luring

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/ui/technical).

### Favorit Study Bersama

Pengelolaan Library serta halaman pengeditan, pencarian, dan permintaannya memerlukan koneksi. Tautan navigasi yang diizinkan tetap terlihat tetapi dinonaktifkan saat luring, termasuk segera setelah koneksi terputus. Explore tetap tersedia untuk membaca konten tersimpan dan menggambar. Penyedia Library hanya mendaftarkan Explore sebagai rute sesi luring.

Persiapan bahasa yang diikuti menyimpan katalog skema bersama, katalog tiap bahasa, dan koleksi ringan yang diizinkan melalui kontrak Study. Konsumen menggunakan skema dan pembacaan koleksi tersebut tanpa kunjungan halaman sebelumnya. Sumber daya menggambar disiapkan sebelum penggunaan pertama. Audio, pengambilan kamus, pengeditan konten, dan pemeriksaan akses tetap mengikuti pembatasan yang ada.

### Notifikasi Berdasarkan ID Akun

Notifikasi permintaan dan konten Library menggunakan `accountId` yang tetap agar menjangkau pengguna SSO dengan nama pengguna publik yang berbeda. Keputusan permintaan mengecualikan akun pelaku berdasarkan ID yang sama.

### Pengiriman Notifikasi Study

Notifikasi permintaan, konten, dan penghapusan Study memakai kategori yang didaftarkan saat bootstrap Library. Pengiriman runtime hanya mencari kemampuan notifikasi terkini tanpa melakukan registrasi, sehingga pembatasan bootstrap SMTP tidak menghalangi pengiriman atau pemberitahuan perubahan visibilitas.

### Tampilan Baca Kartu

Pratinjau kartu belajar memakai permukaan pembaca bersama. Dialog mengikuti lebar tersedia, menjaga judul dan tindakan Sebelumnya/Berikutnya terlihat, serta menggulir konten panjang secara terpisah. Kontrol tablet dan sentuh tetap bersasaran 44px; rincian sempit disusun vertikal.

### Verifikasi Pengembang

Fungsi pembuat data uji dalam `tests/reuse/` menyediakan entri, skema, dan tiruan kapabilitas publik yang lengkap. Operasi yang belum dikonfigurasi menghasilkan galat, bukan keberhasilan diam-diam. Penulisan berkas mengembalikan metadata objek, dan transaksi basis data mempertahankan tipe hasilnya. Pengujian penyimpanan gambar menjalankan penyimpanan terstruktur dan pembatalan transaksi secara lokal. Jalankan pengujian Library dengan opsi Node `--experimental-vm-modules --import tsx --test`. Perubahan khusus pengujian ini tidak mengaktifkan pemeriksaan tipe seluruh repositori; integrasinya menunggu perbaikan komponen lain.

### Identitas Sesi

Perilaku bersama: [Study](/docs/gateways/study/technical).

## Keamanan

Referensi konten harus berupa UUID kanonis yang dapat diselesaikan. Kepemilikan, cakupan, dan visibilitas mengatur edit serta publikasi; keanggotaan kelas diperiksa saat operasi, bukan dari hasil cache lama.

## Referensi

### Cakupan inventaris referensi

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Rekaman bacaan utuh untuk referensi

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/gateways/study/technical).

### Gambar Referensi dan Tinjauan

Kartu dapat mendeklarasikan kolom opsional `imageList` dengan `input.control: "imageFiles"`. Unggah berkas PNG, JPEG, WebP, atau GIF hingga 5 MiB per berkas melalui editor kartu; tampilan detail menampilkan gambarnya. Gambar paket menggunakan jalur relatif dalam direktori aset paket konten dan menyertakan atribusi lisensi. Berkas unggahan tetap privat dan hanya dapat diambil melalui kartu atau permintaan yang diizinkan. `PUT /api/v1/study/library/images` menerima data gambar; `GET /api/v1/study/library/entries/:id/images/:field/:index` mengambil gambar kartu. Pratinjau permintaan yang diizinkan menggunakan jalur `push-requests` yang sesuai.

Permintaan menampilkan pratinjau kartu biasa. Buka kartu usulan yang masih menunggu untuk mengubah drafnya; `PATCH /api/v1/study/library/push-requests/:id` hanya tersedia bagi administrator. Menyimpan draf tidak mengubah kartu yang sudah diterbitkan. Persetujuan menerapkan draf dan memberikan kepemilikan kepada pengirim serta administrator yang mengubahnya; penyimpanan tanpa perubahan tidak menambah pemilik. Pratinjau profil pengirim dan pemberi persetujuan memiliki label yang jelas. Persetujuan, penolakan, dan penarikan masing-masing memerlukan konfirmasi. Administrator aktif menerima notifikasi Study untuk permintaan masuk dan keputusan pengguna lain. Tautan navigasi Permintaan tetap statis.

Kontrol penelusuran menyediakan filter teks langsung untuk kartu yang sudah dimuat pada halaman, digabungkan dengan filter dan favorit yang dipilih.

### Spesifikasi Teknis

| Halaman / bagian                               | Panduan              | Akses          |
| ---------------------------------------------- | -------------------- | -------------- |
| `^/study/explore(?:/\|$)`                      | Jelajahi Pustaka     | Pengguna masuk |
| `^/study/library/search(?:/\|$)`               | Pencarian Kamus      | Pengguna masuk |
| `^/study/(?:library/)?requests(?:/\|$)`        | Permintaan Pustaka   | Pengguna masuk |
| `^/study/library(?:/\|$)` · `.library-browser` | Administrasi Pustaka | Administrator  |

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/adapters/social/messages/technical).

`scope` membatasi target dan penemuan. `visibleWhen` opsional memerlukan satu elemen terlihat tanpa membatasi target ke turunannya; target tetap berada dalam akar komponen. Administrasi Pustaka memakainya untuk visibilitas browser sambil menyoroti pencarian di bilah samping. Selektor tidak valid menggagalkan registrasi dan membersihkan pemilik.

Explore dimulai dari menu lapisan, filter, dan contoh favorit yang stabil. Klik kartu pilihan membuka cabang detail bersyarat; Berikutnya melewatinya. Detail serta kontrol menulis opsional disorot terpisah dalam dialog milik fitur yang ditutup saat cabang berakhir.

Explore hanya menawarkan pembuatan kartu jika tombol tambah dapat digunakan di lapisan saat ini. Pada lapisan hanya baca seperti Alfabet, langkah terakhir menampilkan Selesai dan panduan tetap di lapisan tersebut.

Langkah favorit dan detail memakai satu wadah kartu yang stabil, termasuk di halaman Alfabet dan setelah pengurutan berubah.
