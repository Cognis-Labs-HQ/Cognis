# Referensi Teknis

Antarmuka publik dan aturan operasional Pendaftaran.

## Antarmuka

Gateway menyediakan halaman administrasi pendaftaran. `GET /api/v1/registration/policy` menggabungkan label adaptor publik aktif dengan opsi SSO dari `auth:listRegistrationProviders`. Hanya pemilik yang dapat mengubah daftar `activeSsoProviders` yang awalnya kosong melalui PUT. `gateAccountCreation` memeriksa penyedia aktif untuk identitas baru dan tetap menerima undangan.

Formulir undangan menggunakan `Prefer: respond-async` untuk pengiriman email. Setelah HTTP 202, formulir mengirim `operationId` yang diterima melalui POST ke titik akhir yang sama. Hanya pengundang semula yang dapat mengambil hasilnya. Pemeriksaan status tidak menerbitkan token baru.

`POST /api/v1/registration/check`

Pendaftaran memeriksa nama pengguna sebelum membuka dialog persetujuan dan meminta pengguna memilih nama lain jika sudah dipakai. Gateway menjalankan alur `registration:checkAccount` sebelum pendaftaran dilanjutkan. Ekstensi dapat mengembalikan kode penolakan dari `authorizeRegistration` atau `validateUsername`. Penolakan berdasarkan kebijakan melewati pemeriksaan nama pengguna oleh Auth dan membiarkan undangan tetap belum digunakan. Alur pemeriksaan tersedia selama gateway Pendaftaran aktif.

`GET /api/v1/registration/state`

`GET /api/v1/registration/policy`

`PUT /api/v1/registration/policy`

`POST /api/v1/registration/invite`

`POST /api/v1/registration/redeem`

`GET /api/v1/registration/tokens`

`POST /api/v1/registration/tokens`

`POST /api/v1/registration/redeem` menerima `token`, `username`, `password`, serta `email` dan `displayName` yang opsional. Respons berhasil berisi `createdAccountId`, `inviterAccountId`, kredensial onboarding `verifyToken`, dan ID operasi Auth di `onboardingOperations`.

Pendaftaran publik memeriksa ketersediaan melalui `registration:public:isEnabled` dan membuat akun melalui `registration:public:register`. Eksekusi memeriksa keadaan gateway dan penyedia, lalu mengembalikan `gateway_disabled` atau `public_disabled` jika layanan terkait tidak tersedia.

Pendaftaran memperluas `gateAccountCreation` untuk otorisasi pembuatan akun dan `constructRegistrationUi` untuk menyusun formulir. Penyedia penyelesaian menyumbangkan deskriptor berisi `onboardingOperations` dan mengekspor `completeRegistration({ values, invite, signal, i18n, descriptor, executeOnboarding })`. `executeOnboarding(operation, input)` mengembalikan hasil operasi. Auth menyediakan klien browser melalui ctx. Penyedia dapat mengekspor `prepareRegistration({ values, invite, signal, i18n, descriptor })` untuk meminta keputusan sebelum akun dibuat. Nilai `false` membatalkan permintaan. Hanya penangan penyelesaian dari penyedia tersebut yang menerima hasilnya sebagai `prepared`.

## Konfigurasi

Kebijakan undangan dan penyedia aktif menentukan siapa yang boleh membuat akun serta undangan. Token dan keadaan pendaftaran disimpan melalui gerbang basis data.

## Perilaku

Penyedia undangan memvalidasi token, membuat akun, dan mencatat penukaran. Perintah CLI `invite:create`, `invite:list`, dan `invite:state` memanggil operasi HTTP gateway.

Panduan opsi undangan menjelaskan cara memperbaiki penerima. Kirim Email Undangan menggunakan kolom email wajib dengan umpan balik terjemahan dan mengembalikan fokus ke kolom yang perlu diperbaiki. Buat undangan dan Enter memakai validasi yang sama. Menutup dialog membuang alamat yang belum selesai; membuka kembali menampilkan kolom kosong. Token pendaftaran dan riwayat undangan tetap memiliki kontrol yang sama.

### Penyelesaian pendaftaran

Pendaftaran memvalidasi deskriptor dan penangan penyelesaian sebelum pembuatan akun. Deklarasi operasi disalin sebelum integrasi dimuat. Penangan wajib yang tidak tersedia atau ekspor penyelesaian tanpa deklarasi operasi memblokir pendaftaran. Integrasi opsional yang hanya menyediakan bidang dimuat secara independen. Jika Auth gagal menyusun konfigurasi, `GET /api/v1/auth/registration-config` mengembalikan HTTP 503 dengan `registration_configuration_unavailable`.

Halaman memproses satu pengiriman pada satu waktu dan menjalankan callback sesuai urutan penyusunan formulir. Nilai `false` membatalkan penyelesaian. Penyelesaian, pembatalan, atau meninggalkan halaman memicu pencabutan kredensial. Respons yang tiba setelah pengguna meninggalkan halaman dibersihkan tanpa menjalankan callback atau berpindah halaman. Jika akun telah dibuat tetapi kredensial gagal diterbitkan, respons kesalahan berisi `data.accountCreated: true`. Pembuatan akun dan penerbitan kredensial merupakan operasi terpisah.

### Label Formulir Kata Sandi

Registration 1.2.10 memakai kunci milik host `ui.reuse.password_requirements` dan `ui.reuse.passwords_match` bersama Keamanan. Terapkan katalog UI host yang sesuai dan perbarui integrasi yang memakai label ini ke kunci bersama. Nilai bahasa pilihan yang tidak tersedia memakai kunci XML bahasa Inggris yang sama; nilai Inggris yang hilang atau kosong menghasilkan kegagalan eksplisit. Halaman pendaftaran publik tetap berada di luar tutorial pengguna masuk; kontrol panduan undangan dan kebijakan tidak berubah.

### Validasi Email Undangan

Kirim Email Undangan mengumpulkan penerima melalui pembuat formulir bersama dan validitas email bawaan. Input kosong atau salah tetap berada dalam dialog, memperoleh toast terjemahan dan kesalahan yang dikaitkan dengan kolom, serta tidak dapat memanggil pembuatan undangan. Memperbaiki input menghapus kaitan kesalahannya. Spasi di awal dan akhir alamat yang valid dihapus sebelum permintaan klien yang ada; validasi server, domain yang diizinkan, respons undangan duplikat, dan otorisasi tetap menjadi penentu. Tindakan berulang berbagi satu percobaan yang sedang berjalan. Meninggalkan halaman menutup formulir email dan mencegah pemanggilan pembuatan, umpan balik, serta pembaruan riwayat yang terlambat; permintaan yang sudah dikirim tidak dibatalkan.

Teks validasi yang tidak tersedia dalam bahasa pilihan menggunakan nilai bahasa Inggris untuk kunci yang sama. Jika nilai itu juga tidak tersedia, halaman meneruskan kesalahan terjemahan yang eksplisit, bukan melaporkan kegagalan pengiriman undangan. Setiap pembukaan memiliki identitas formulir dan kolom yang unik agar label dan deskripsi kesalahan tetap terkait dengan formulir aktif saat dialog sebelumnya sedang ditutup.

## Keamanan

Keadaan memerlukan akun masuk. Administrasi kebijakan memerlukan akses administratif; penerbitan dan daftar undangan mengikuti kebijakan terkini. Identitas eksternal tertahan tetap dimiliki server.

Kredensial dari Auth hanya memberikan akses ke operasi onboarding yang dideklarasikan untuk akun yang dibuat. Operasi harus tercantum dalam deklarasi penyedia dan daftar Auth serta memiliki penangan server aktif yang terdaftar melalui `auth:onboarding`. Browser menyimpan kredensial di dalam alur pendaftaran. Penyedia persetujuan wajib meminta pilihan eksplisit dan memvalidasi versi dokumen. Login biasa menerapkan persyaratan TFA tersendiri.

## Referensi

### Spesifikasi Teknis

Tutorial Kebijakan Pendaftaran menampilkan tabel penyedia hanya bagi pemilik dengan setidaknya satu metode tersedia. Pemilik juga dapat meninjau izin undangan. Administrator lain mulai dari tautan Undang.

| Halaman / bagian                    | Panduan               | Akses          |
| ----------------------------------- | --------------------- | -------------- |
| `/invite`                           | Panduan Undangan      | Pengguna masuk |
| `/administration` · `#registration` | Kebijakan Pendaftaran | Administrator  |
