# Referensi Teknis

Antarmuka publik dan aturan operasional Masuk.

## Antarmuka

Dengan `includeRegistered`, `auth:listRegistrationProviders` menyertakan modul SSO terdaftar untuk konfigurasi kebijakan. Pembuatan akun tetap memerlukan penyedia aktif.

Kueri CTX `auth:listAccessRoles` mengembalikan peran akun yang didukung. `auth:listRegistrationProviders` mencantumkan adaptor masuk aktif beserta ID, nama, dan klasifikasi SSO. Penyedia dari `auth:registerProvider` mengikuti siklus hidup adaptor.

### Arsitektur

Kelas utama adalah `CoreAuthGateway` di `src/gateways/auth/gateway.ts`. Kelas ini menyimpan peta adapter terdaftar, kumpulan ID adapter yang diaktifkan, dan referensi ke adapter lokal (yang disambungkan secara terpisah melalui `setLocalAdapter()`).

```ts
export class CoreAuthGateway {
  registerAdapter(adapter: AuthProviderAdapter, requires?: string[]): () => boolean;
  setLocalAdapter(adapter: AuthProviderAdapter & { ... }): void;
  async discoverAdapters(authAdaptersRoot: string): Promise<void>;
  async loadPersistedConfigs(): Promise<void>;
  async getEnabledAdapter(id: string): Promise<AuthProviderAdapter | null>;
  async getAdapter(): Promise<AuthProviderAdapter | null>;
  async authenticate(credentials: Record<string, unknown>, providerId?: string): Promise<AuthContext | null>;
  async createLocalAdmin(username: string, password: string): Promise<AuthContext>;
  async getLoginMethods(): Promise<AdapterInfo[]>;
}
```

`getEnabledAdapter(id)` mengembalikan adapter tertentu berdasarkan ID hanya jika saat ini diaktifkan. `getAdapter()` (tanpa argumen) mengembalikan adapter pertama yang diaktifkan. Keduanya mengembalikan `null` jika tidak ada adapter yang sesuai.

`registerAdapter()` mengembalikan fungsi pembersihan penyedia yang digunakan oleh disposer modul. Pemanggilannya menghapus tepat satu pendaftaran penyedia tersebut beserta status aktif dan metadata dependensinya. Jika penyedia lain telah menggantikan ID yang sama, pembersihan tidak menghapus penggantinya. Pembersihan ini diperlukan karena penonaktifan modul harus menghapus setiap kapabilitas yang disumbangkannya.

Bootstrap di `src/gateways/auth/bootstrap.ts` dan `src/gateways/auth/bootstrap/`:

1. Menginstansiasi `DatabaseLocalAccountStore` dari `src/adapters/auth/local/store.ts`.
2. Menginstansiasi `CoreAuthGateway` dengan DB executor dan tipe.
3. Memuat adapter lokal melalui `setLocalAdapter()`.
4. Memanggil `discoverAdapters(authAdaptersRoot)` untuk memuat semua adapter lainnya.
5. Memanggil `loadPersistedConfigs()` untuk memulihkan status aktif/nonaktif dari database.
6. Menjalankan hook capability/bootstrap dari `src/gateways/auth/bootstrap/`.
7. Mendaftarkan route dan capability.

Capability yang disediakan:

| Capability                       | Tipe                                           | Keterangan                                                                          |
| -------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| `auth:accountStore`              | `LocalAccountStore`                            | Store akun lokal yang digunakan oleh adapter lokal                                  |
| `auth:createLocalAdmin`          | `(username, password) => Promise<AuthContext>` | Membuat akun admin jika belum ada                                                   |
| `auth:getLoginMethods`           | `() => Promise<AdapterInfo[]>`                 | Mengembalikan metadata untuk semua penyedia yang diaktifkan                         |
| `auth:registerProvider`          | `async (provider, requires?) => dispose`       | Mendaftarkan penyedia autentikasi modul dan mengembalikan fungsi pembersihannya     |
| `auth:registerLoginButton`       | `(descriptor) => dispose`                      | Mendaftarkan tampilan tombol masuk bermerek dan mengembalikan fungsi pembersihannya |
| `auth:registerPageScriptOrigins` | `(ownerId, origins) => string[]`               | Mengganti origin skrip http(s) tepercaya untuk satu pemilik di header CSP halaman   |

Penyedia autentikasi harus menunggu `auth:registerProvider` sebelum memanggil `auth:registerLoginButton`. Registrasi memulihkan konfigurasi tersimpan dan status aktif adapter sebelum selesai, selaras dengan penyedia yang ditemukan dari sistem berkas seperti LDAP. Deskriptor mewajibkan `providerId` yang terdaftar, `label` lengkap yang telah dilokalkan, dan `iconUrl` dari asal yang sama. Nilai opsional `backgroundColor`, `borderColor`, dan `textColor` memakai warna heksadesimal enam digit. Halaman masuk selalu menampilkan ikon dan label lengkap pada ukuran layar ringkas maupun lebar. Penyedia harus memanggil fungsi pembersihan yang dikembalikan saat kontribusinya dinonaktifkan. Metode tanpa kredensial yang tidak bergaya dihilangkan, bukan ditampilkan sebagai tombol masuk generik.

Pengalihan OAuth yang menghadap browser dapat menggunakan `/sso/<routeNamespace>/<path>`. Cognis meneruskan callback berbasis kueri langsung ke penyedia dan menjembatani respons berbasis fragmen ke callback milik server yang sama tanpa membiarkan indikator pemuatan terus aktif. Kegagalan callback kembali ke Login dengan galat yang dilokalkan.

Penyedia dapat mendeklarasikan `routeNamespace` dan `registerRoutes(router)` pada adapternya. Router menerima jalur `GET` dan `POST` relatif terhadap `/api/v1/auth/<routeNamespace>` agar callback OAuth dapat berada di bawah gateway Autentikasi tanpa memberi modul kontributor akses langsung ke rute inti yang dilindungi. Namespace dibatasi pada segmen URL yang aman, namespace inti Autentikasi dicadangkan, rute duplikat ditolak, dan penghapusan penyedia menghapus semua rute kontribusinya.

Sesi penyedia eksternal melewati `gateAccountCreation` sebelum `ensureExternalAccount`. Adapter pendaftaran publik yang aktif mengizinkan pembuatan akun SSO secara terpisah dari kebijakan pendaftaran akun lokal publik. Jika tidak, Cognis menyimpan identitas terautentikasi yang belum dikenal di balik ID percobaan buram yang kedaluwarsa dan mengembalikan `account_creation_required` dengan `registrationUrl`. Penyedia mengalihkan pengguna ke URL itu. Adapter Token Pendaftaran menambahkan otorisasi pada kerangka pendaftaran standar dan melanjutkan identitas yang ditahan tanpa mengekspos status panggilan balik penyedia.

### Route API

| Metode | Path                                         | Keterangan                                      | Autentikasi      |
| ------ | -------------------------------------------- | ----------------------------------------------- | ---------------- |
| `GET`  | `/api/v1/auth/login-methods`                 | Daftar penyedia autentikasi yang diaktifkan     | Tidak diperlukan |
| `POST` | `/api/v1/auth/register`                      | Mendaftar akun lokal baru secara mandiri        | Tidak diperlukan |
| `POST` | `/api/v1/auth/login`                         | Autentikasi; mengembalikan token Bearer         | Tidak diperlukan |
| `POST` | `/api/v1/auth/sso/start`                     | Memulai pengalihan otorisasi penyedia eksternal | Tidak ada        |
| `POST` | `/api/v1/auth/verify`                        | Verifikasi kata sandi pengguna saat ini         | Pengguna         |
| `GET`  | `/api/v1/gateways/auth/adapters`             | Daftar semua adapter autentikasi terdaftar      | Admin            |
| `GET`  | `/api/v1/gateways/auth/adapters/:id/config`  | Mendapatkan skema konfigurasi untuk adapter     | Admin            |
| `PUT`  | `/api/v1/gateways/auth/adapters/:id/config`  | Memperbarui konfigurasi untuk adapter           | Admin            |
| `POST` | `/api/v1/gateways/auth/adapters/:id/test`    | Menguji konfigurasi adapter                     | Admin            |
| `POST` | `/api/v1/gateways/auth/adapters/:id/enable`  | Mengaktifkan adapter                            | Admin            |
| `POST` | `/api/v1/gateways/auth/adapters/:id/disable` | Menonaktifkan adapter                           | Admin            |

Kegagalan uji adapter dapat menyertakan objek `error.fieldErrors` yang memetakan sejumlah ID kolom konfigurasi ke pesan diagnosis yang aman.

Daftar adaptor dan kontrak konfigurasi menyertakan `stringsBaseUrl` ketika adaptor memiliki sumber daya Administrasi yang dilokalkan.

Kontrak versi 1 `auth:checkRegistrationUsername` memeriksa usulan nama pengguna lokal. Hasilnya berupa kode validasi atau ketersediaan, atau `null` jika nama tersedia.

## Konfigurasi

Skema penyedia mengatur koneksi eksternal. COGNIS_ACCESS_TOKEN_TTL_SECONDS mengatur masa token; validasi akun dan TFA tetap pilihan pemilik terdaftar.

## Perilaku

Klien admin `auth:adapterClient.isConfigured({ adapterId, signal })` melaporkan status konfigurasi yang divalidasi penyedia autentikasi.

### Ikhtisar

Gateway Autentikasi adalah titik masuk tunggal untuk semua operasi login dan identitas di Cognis. Gateway ini memisahkan platform dari penyedia autentikasi tertentu dengan menempatkan dirinya di antara route handler dan adapter autentikasi konkret. Mengganti penyedia autentikasi — dari kata sandi lokal ke LDAP atau SAML — hanya membutuhkan pengaktifan adapter baru melalui API admin; tidak ada route handler atau layanan inti yang perlu diubah.

Gateway menemukan adapter dengan memindai `src/adapters/auth/` saat bootstrap. Setiap direktori adapter harus mengekspor fungsi `createAdapter()`. Adapter lokal selalu dimuat pertama dan diperlakukan secara khusus karena mendukung perintah CLI `user:*` dan alur pembuatan akun admin awal. Semua adapter lainnya dimuat dari direktori mereka dan dapat diaktifkan atau dinonaktifkan saat runtime oleh admin tanpa me-restart server.

### Tanggung Jawab

- Menemukan dan mendaftarkan semua adapter autentikasi dari `src/adapters/auth/` saat bootstrap.
- Mengelola status aktif/nonaktif adapter yang dipersistensikan di `auth_adapter_configs`.
- Memverifikasi kredensial dengan mendelegasikan ke adapter yang diaktifkan untuk penyedia yang diminta.
- Menerbitkan token akses setelah autentikasi berhasil melalui `issueAccessToken`.
- Menyediakan kumpulan kapabilitas terdokumentasi: `auth:accountStore`, `auth:createLocalAdmin`, `auth:getLoginMethods`, `auth:registerProvider`, `auth:registerLoginButton`, `auth:registerPageScriptOrigins`, `auth:issueAccessToken`, `auth:getAuthClaims`, `auth:requireAuth`, `auth:requireRoleAccess`, `auth:revokeAccessTokensForSubject`, `auth:revokeSetupPendingAccessTokens`, dan `auth:routeContext`.
- Mendaftarkan semua route API autentikasi dan route admin adapter.

Tidak bertanggung jawab atas: menyimpan data profil pengguna (itu tugas gateway profil), manajemen sesi di luar penerbitan token, atau logika bisnis non-autentikasi.

### Siklus hidup penyedia runtime

Penyedia runtime harus memakai gateway Authentication sebagai otoritas konfigurasi dan status daya, sama seperti LDAP. Penyedia memberikan `id` yang stabil, `getConfigSchema()`, `configure(config)`, dan `isConfigured()`; Administration membaca dan menulis `/api/v1/gateways/auth/adapters/<id>/config` serta mengaktifkan atau menonaktifkan melalui `/enable` atau `/disable`. Modul tidak boleh menyimpan bendera aktivasi kedua atau menganggap aktivasi modul sama dengan aktivasi adapter.

Saat bootstrap, tunggu `auth:registerProvider(provider, requires)` sebelum mendaftarkan rute atau tampilan login. Promise selesai hanya setelah Cognis memulihkan konfigurasi tersimpan dan status aktif adapter. Daftarkan tombol bermerek setelah itu, simpan kedua fungsi pembersihan, lalu hapus tombol sebelum membatalkan pendaftaran penyedia saat teardown. Penyedia tanpa status aktif tersimpan mulai dalam keadaan nonaktif dan harus menyelesaikan penyiapan melalui alur konfigurasi adapter milik gateway.

### Bootstrap keyring peramban

Gateway Autentikasi memuat adapter keyring wajib sebelum mendaftarkan hook alur sesi peramban. Karena itu, setiap pemuatan halaman langsung dan penyegaran dapat memulihkan kunci sesi tab saat ini yang tidak dapat diekstrak secara otomatis. Jika pemulihan tidak tersedia, penyelesai konten terlindungi pertama membuka dialog buka kunci keyring kontekstual.

### Penerusan kegagalan berbagi

Hasil sesi peramban mempertahankan alasan kegagalan autentikasi alternatif yang netral agar halaman sumber daya publik dapat membedakan sumber daya yang hilang dari status tidak tersedia lainnya tanpa mengimpor internal Autentikasi.

Perubahan sumber autentikasi menjalankan alur `reconcile-auth-sources` setelah penyimpanan. Hook adaptor menggunakan tahap `reconcile-accounts` untuk mencabut sesi dan merekonsiliasi identitas milik sumber tanpa percabangan penyedia di route.

### Batas sesi peramban

Pembatalan konfirmasi kata sandi hanya berjalan untuk sesi akun penuh yang terautentikasi. Penyiapan halaman anonim dan tamu Share dapat mengunci atau mengganti status keyring tanpa mengirim permintaan khusus akun `DELETE /api/v1/auth/verify`.

Untuk akses halaman HTML, `getCookieSession` mengembalikan `sub`, `role`, `providerId`, dan `setupPending` dari kuki sesi yang valid. Fungsi mengembalikan `null` jika kuki tidak ada atau token gagal divalidasi. Identitas halaman tidak memuat `ttlSeconds`. Untuk menetapkan batas waktu sesi khusus, kirim bilangan bulat JSON `timeoutMinutes` ke `PUT /api/v1/auth/login-session-timeout`. Rentangnya mulai dari 1 hingga batas maksimum yang dikonfigurasi. Nilai maksimum 0 menonaktifkan batas waktu khusus.

Rute batas waktu menandai sesi masuk yang dicabut karena perubahan ini dengan `session_timeout_changed`. Pengalihan kuki dan pemeriksaan identitas sesi memakai alasan ini untuk menampilkan pesan kesalahan saat masuk. Durasi yang lebih panjang berlaku saat masuk berikutnya. Memuat ulang pengaturan mempertahankan durasi pribadi yang lebih pendek.

### Penyedia profil eksternal

Rekaman `AuthenticatedSession` untuk penyediaan akun mewajibkan bidang string `accountId` dan `provider`. Rekaman juga dapat memuat `externalUserId`, `email`, `emails`, `displayName`, `handle`, `username`, `accountNamespace`, `role`, dan `registrationToken`.

Modul SSO dapat mendaftarkan `auth:registerExternalProfileProvider` melalui CTX. Resolver menerima ID penyedia, ID akun Cognis, ID pengguna eksternal, dan sesi penyedia terautentikasi, lalu dapat mengembalikan handle yang dapat dicari, nama tampilan, bio, lokasi, situs web, serta data avatar dan banner. Cognis juga memakai `handle` atau `username` dari sesi penyedia sebagai handle profil awal bila tersedia, alih-alih menampilkan ID akun eksternal yang buram sebagai nama pengguna. Adapter Profil menyimpan data tersebut melalui kemampuan penyimpanan miliknya saat akun eksternal pertama kali dibuat. Nilai `profileVisibility` yang valid (`hidden`, `private`, `friends`, atau `community`) disimpan sebagai visibilitas profil baru.

### Sinkronisasi profil eksternal

Integrasi autentikasi eksternal dapat menyediakan kueri CTX `auth:syncExternalProfile`. Kueri menerima `{ providerId }` untuk akun yang terautentikasi, memperbarui profil milik penyedia melalui `auth:resolveExternalProfile`, lalu selesai hanya setelah Cognis menyimpan handle, kolom tampilan, data avatar, dan data banner melalui kapabilitas Profil dan Berkas. URL gambar penyedia hanya menjadi masukan integrasi; kueri harus mengembalikan data media agar antarmuka peramban selalu menampilkan berkas milik Cognis. Di peramban, integrasi memanggil `auth:registerExternalProfileSynchronizer` dengan ID penyedia dan fungsi sinkronisasinya. Registri milik Autentikasi hanya menampilkan tindakan untuk penyedia saat ini sehingga integrasi lain yang terpasang tidak dapat menangani atau menimpa profil akun yang salah.

### Identitas eksternal yang dihapus

Penghapusan akun yang diautentikasi secara eksternal menyimpan sidik jari satu arah dari identitas penyedianya sebelum data milik akun dihapus. Autentikasi penyedia yang berhasil kemudian menghapus catatan penghapusan tersebut secara transaksional saat membuat ulang akun, sesuai dengan perilaku autentikasi berbasis direktori. Autentikasi yang gagal tidak dapat menghapus catatan, dan sidik jari tidak diekspos kepada klien peramban.

### Nama akun berlingkup penyedia

Akun eksternal baru memakai ruang nama penyedia pada kunci akun lokal dan handle profil. Sesi penyedia untuk handle `firehawksystems` dengan `accountNamespace` bernilai `x` menjadi `x:firehawksystems`; akun lokal `firehawksystems` dan identitas seperti `line:firehawksystems` tetap terpisah. Pemetaan `(provider, external_user_id)` yang sudah ada tetap menjadi acuan pada proses masuk berikutnya meskipun handle penyedia berubah.

### Kebijakan media peramban

Halaman terautentikasi mengizinkan media dari rute dengan asal yang sama dan URL `blob:` yang dibuat peramban. Dengan demikian, klien UI tepercaya dapat memutar respons audio terautentikasi tanpa mengizinkan sumber media jarak jauh yang sewenang-wenang.

### Integrasi siklus hidup modul

`auth:registerKeyringDataOwner(ownerId, purge)` adalah kapabilitas server publik. ID pemilik duplikat ditolak dan disposer memeriksa identitas registrasinya. Modul memakai `module:<id>` dan memasang disposer dengan `ctx.registerDisposer`; purge menerima ID akun ternormalisasi. Bersihkan hanya keadaan yang bergantung pada keyring sambil mempertahankan identitas akun serta sumber daya bersama lainnya.

Versi 1 `auth:deprovisionOutcome` menyediakan `read(input, stageResults)` dan `deletedAccount(input, stageResults)` bagi modul server. Hook pembersihan meneruskan masukan dan hasil tahapan asli dari alur. Hook hanya menerima ID akun setelah Auth menyimpan penghapusan tersebut. Penolakan, tindakan lain, atau hasil dari komponen lain tidak mengizinkan pembersihan penghapusan.

### Penyiapan Sesi

Setiap sesi terautentikasi memeriksa `/api/v1/auth/setup-status`, termasuk sesi SSO yang dipulihkan. Auth memiliki `auth:getSetupIntegrations(accountId, role)` dan mengevaluasi mode validasi terdaftar. Penyedia menyediakan skrip asal sama yang mengekspor `enforceSetup({ accountId })`. Penyiapan wajib selesai sebelum navigasi atau penggunaan offline; penyedia tidak tersedia tidak membatalkan kebijakan. Pemulihan administrator pendiri tetap dikecualikan.

### Indikator Login

Permintaan kredensial, kode TFA, dan otorisasi SSO menampilkan roda pemuatan bersama dan menutupnya sebelum penyiapan interaktif. Pengiriman kredensial ganda diabaikan selama permintaan berlangsung. Pembersihan dan penyegaran cache luring publik berjalan di latar belakang setelah login. Waktu login terakhir tetap dicatat untuk SSO meskipun adapter autentikasi lokal dinonaktifkan.

### Login dan pengiriman tertunda

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/features/technical).

### Batas Sesi dan Komponen

Auth menyediakan `session:isOfflineValid` sebagai otoritas sinkron tanpa jaringan untuk akses luring terverifikasi. Pemeriksaan mencakup penyiapan yang selesai, akun dan token aktif, serta kedaluwarsa sesi. Pemilik antrean memakai kontrak ini alih-alih menafsirkan penyimpanan autentikasi sendiri. Penyiapan akun melewati sesi tamu alternatif; endpoint setup-status di server memakai kapabilitas klasifikasi Share sebelum meminta integrasi TFA atau email. Akun lokal dan SSO biasa tetap wajib menyelesaikan penyiapan.

Saat verifikasi identitas tidak tersedia selama permintaan, otorisasi luring menggunakan sesi yang sudah diverifikasi untuk akun dan token yang sama. Penolakan eksplisit (HTTP 401 atau 403) membatalkan sesi.

### Antrean Terikat Akun

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/ui/technical).

### Percobaan Pendaftaran SSO Terbatas

Identitas SSO yang memerlukan undangan ditahan sebelum akun, profil, atau surel dibuat. Percobaan yang dibatalkan atau kedaluwarsa tidak dapat dilanjutkan; pendaftaran dan autentikasi dua faktor kedaluwarsa tepat pada batas waktu. Adaptor pendaftaran publik yang aktif tetap mengizinkan pembuatan akun SSO secara terpisah dari pendaftaran akun lokal publik. Akun lama tidak dihapus berdasarkan penyedia atau usia.

### Mode Validasi Terdaftar

`auth:userValidationModes.register` menerima ID, label terjemahan, basis sumber opsional, bidang registrasi wajib, fungsi ketersediaan, fungsi validasi, dan integrasi penyiapan opsional. Registrasi hanya selama bootstrap dan mengikuti siklus hidup pemilik. Auth menjalankan fungsi terpilih melalui `auth:evaluateUserValidation` (`resolvePolicy`, `validateAccount`, `verifyResult`), tanpa percabangan berdasarkan ID metode. Kebijakan terkonfigurasi yang hilang atau tidak tersedia menolak akses. Pemulihan administrator pendiri tetap dikecualikan. Administration menampilkan metadata terdaftar; pilihan tersimpan yang tidak tersedia dipertahankan.

Registrasi kontrak adapter mengikuti [kontrak bootstrap gateway bersama](/docs/gateways).

### Pemuatan Font

Tautan footer autentikasi membentuk baris yang mudah diakses, dan label penyedia tetap terbaca pada layar sempit.

### Kepastian Sesi Akhir

Kapabilitas milik Auth versi 1 `auth:login` menjalankan `auth:prepareLogin` (`authenticate`, `assessSession`, `authorizeSession`), lalu memanggil `auth:completeSession`. Alur utama `login` mengembalikan data persiapan `authenticated`, bukan token biasa; metadata akun tetap disiapkan bila diperlukan. Login selesai harus memanggil kapabilitas, bukan alur mentah. Rute produksi dan pengujian alur terdaftar memakai batas ini; verifikasi serta penyiapan TFA memanggil kapabilitas akhir. Ekstensi utama selesai sebelum penilaian dan penyelesaian.

`auth:completeSession` adalah kapabilitas server tepercaya versi 1. Tahap baca-saja `auth:prepareSession` (`validateAccount`, `validateLifecycle`, `authorizeSession`) memeriksa akun dan Profil opsional. Kedua alur persiapan menghormati penolakan yang dikembalikan maupun disimpan dalam data serta galat sebelum aktivasi. Setelah semua ekstensi selesai, Auth mengaktifkan profil dan menerbitkan sesi secara berurutan per akun tanpa kait kebijakan sesudahnya. Kegagalan penyedia Profil menghasilkan `session_unavailable`; instalasi tanpa Profil tetap didukung. Pencatatan login mengikuti verifikasi. Kepastian berasal dari percobaan milik komponen dan verifikasi faktor, bukan tanda penyelesaian dalam permintaan. Pemeriksaan siklus hidup menolak pekerjaan usang. Kegagalan penyelesaian mencabut hanya token biasa milik operasi tersebut. Penyimpanan lintas komponen tidak transaksional: aktivasi dapat tetap berlaku jika penulisan akhir tersimpan lalu gagal atau langkah penyelesaian berikutnya gagal setelah semua pemeriksaan berhasil. Auth tidak membatalkan perubahan profil lain. Faktor tertunda, tidak valid, atau ditinggalkan tidak mengaktifkan profil maupun meninggalkan token biasa.

TFA menyediakan kapabilitas versi 1 `tfa:assessSession` beserta alur bertahapnya. Gateway TFA aktif yang diketahui tetapi tidak memiliki penilaian yang berfungsi akan menolak login dengan aman. TFA yang sengaja tidak dipasang atau dinonaktifkan administrator tetap opsional. Pendaftaran aktif yang tersimpan tetap diwajibkan saat penyedia bermasalah, sementara kode pemulihan tetap tersedia. Penonaktifan administrator yang tersimpan secara eksplisit membebaskan kewajiban penyedia tersebut. Kesalahan metadata penerbit opsional tidak menghapus penyedia yang valid.

Verifikasi faktor dan penyelesaian penyiapan sama-sama memakai penyelesaian sesi milik Auth. `auth:consumePendingLoginAttempt` menghabiskan percobaan terautentikasi utama yang belum kedaluwarsa secara atomik setelah faktor berhasil diverifikasi; penyelesaian bersamaan atau berulang tidak dapat memakainya lagi. Verifikasi penyiapan juga mencegah penyelesaian bersamaan untuk penyiapan yang sama. Kegagalan penyelesaian tidak mengembalikan token biasa atau cookie; login kembali setelah penyebabnya diperbaiki. Pembersihan pemilik menghapus alur penilaian dan penyelesaian serta percobaan login tertunda; pekerjaan lama yang masih berjalan ditolak dengan aman. Kontrol dan urutan tutorial login serta penyiapan tetap sama; sesi yang tidak tersedia menggunakan notifikasi kesalahan terjemahan.

### Siklus token terbatas

Format token tersimpan 2 mewajibkan kolom keamanan eksplisit dan menolak format yang tidak didukung serta rekaman cacat atau ambigu. Sesi yang ditolak harus masuk kembali; tidak ada konversi format otomatis. Kredensial normal, terbatas, dan dicabut yang valid mempertahankan kewenangannya setelah mulai ulang. Kegagalan penyimpanan token dilaporkan, bukan diakui sebagai penulisan yang berhasil.

Kapabilitas auth:revokeSetupPendingAccessTokens tidak menerima argumen dan mencabut semua sesi tertunda untuk setiap akun.

### Cakupan Kredensial

Operasi akun memerlukan sesi akun yang terverifikasi. Operasi sumber daya bersama memverifikasi kredensial tamu secara eksplisit dan memeriksa kembali izin berbagi saat ini sebelum menerapkan izin sumber daya. Nama akun tidak menentukan jenis kredensial. Akses yang dicabut atau kedaluwarsa ditolak.

### Penyelesaian Pendaftaran

Pendaftaran publik dan penukaran undangan mengembalikan kredensial onboarding selama 30 menit, bukan sesi masuk. Kredensial ini tidak mengizinkan API akun biasa, identitas peramban, pembaruan sesi, atau konfirmasi faktor. Pengguna tetap harus masuk melalui pemeriksaan akhir dan TFA yang berlaku.

Auth memiliki kontrak auth:onboarding versi 1. registerOperation({id, available?, execute}) mengambil cakupan bootstrap pemanggil saat pendaftaran; ID harus dimiliki penyedia tersebut. Pendaftaran ganda ditolak. Penghapusan, kegagalan bootstrap, dan pengaktifan ulang membatalkan pekerjaan yang masih berjalan. listOperations() mencantumkan ID terdaftar termasuk penangan yang sementara tidak tersedia; metadata ini bukan izin. issue(accountId) memeriksa keberadaan akun. Akun dengan validasi tertunda tidak harus sudah aktif.

Penyedia validasi dapat menetapkan `registrationCleanupDelayMs` untuk akun pendaftaran publik yang belum terverifikasi. Auth memeriksa ulang kebijakan sebelum setiap percobaan penghapusan dan mengulang kegagalan sementara, termasuk kegagalan menyimpan pencabutan. Pembersihan berhenti jika kebijakan berubah atau akun terverifikasi maupun sudah terhapus. Pendaftaran menemukan klien browser publik melalui `auth:registrationClient`.

POST /api/v1/auth/onboarding/operations menerima {operation, input}. Auth memeriksa tujuan, kedaluwarsa, akun, dan masa berlaku penyedia, lalu menjalankan `auth:dispatchOnboarding` melalui tahap `authorizeOperation` dan `executeOperation`. Penangan terdaftar berjalan pada tahap kedua. Izin eksekusi dan nilai kembalian disimpan dalam pemanggilan kapabilitas itu sendiri. Penangan menerima {accountId, assertCurrent} dan wajib menunggu assertCurrent tepat sebelum setiap efek setelah pekerjaan asinkron. Jangan memakai ID akun dari permintaan, hak pemilik biasa, atau identitas tamu. Penyedia memvalidasi masukannya sendiri. Kesalahan yang dikenal dapat melempar tepat {status, code}, dengan status 400, 409, 422, 429, atau 503 dan kode pendek berhuruf kecil serta garis bawah. Kesalahan tak terduga menghasilkan onboarding_operation_failed tanpa rincian internal.

POST /api/v1/auth/onboarding/complete mencabut kredensial saat selesai atau dibatalkan tanpa menukarnya dengan sesi. Login normal yang berhasil dan penghapusan akun belum terverifikasi mencabut kredensial onboarding akun tersebut saja. Permintaan terputus tetap dibatasi kedaluwarsa. Format penyimpanan 2 memvalidasi tujuan onboarding, peran pengguna, penyedia lokal, penyiapan tidak tertunda, dan batas 30 menit secara eksplisit.

Berkas token, basis data penyedia, dan pengiriman bukan satu transaksi. Efek yang telah selesai dapat tetap ada setelah pemeriksaan atau penulisan berikutnya gagal. Pembersihan saat halaman ditutup atau jaringan gagal hanya upaya terbaik, bukan jaminan pengiriman.

Pencabutan langsung berlaku dalam proses ini, tetapi penulisan berkas token yang gagal dapat meninggalkan otoritas lama di disk sampai percobaan ulang berhasil. Penyelesaian bersifat idempoten untuk kredensial onboarding tercabut yang masih disimpan dan mencoba ulang penulisannya. Pembacaan akun, ketersediaan penyedia asinkron, dan efek penyedia tidak atomik lintas penyimpanan. Penerbitan adalah antarmuka server tepercaya, bukan endpoint publik yang menerbitkan kredensial bagi ID akun dari permintaan.

### Kelanjutan Login Tertunda

Respons dengan `loginIntegrationId` dan `loginUrl: "/login"` menunjuk penyedia verifikasi untuk proses masuk yang belum selesai. Auth mengirim `loginUrl: "/login"` hanya ketika percobaan aktif terikat pada akun dan penyedia yang cocok. Integrasi SSO memerlukan penanda tersebut untuk melanjutkan ke `/login`. Auth menerbitkan sesi dan mengaktifkan kembali profil setelah faktor kedua terverifikasi.

| Endpoint                            | Kontrak                                                                                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/auth/login-attempt`    | Mengembalikan `200` dengan `{data: null}` atau data verifikasi yang memuat `loginIntegrationId`, `loginAttemptId`, deskriptor metode, dan `loginUrl`.                 |
| `DELETE /api/v1/auth/login-attempt` | Hanya menerima JSON `{loginAttemptId}`. Membatalkan percobaan yang cocok dengan cookie dan mengembalikan `204`. Badan permintaan yang tidak valid menghasilkan `400`. |

Kedua rute menetapkan `Cache-Control: no-store` dan menjalankan alur Auth `auth:loginContinuation` melalui tahap `validateRequest` dan `applyContinuation`. Percobaan tersimpan di memori server selama lima menit. Cookie `cognis_login_attempt` bersifat HttpOnly dan SameSite=Lax dengan cakupan `/api/v1/auth`. Auth menerapkan kebijakan atribut Secure. Pembacaan mempertahankan batas waktu dan status pengiriman. Penyedia verifikasi memperbarui data tampilan lewat `auth:updateLoginPresentation`. Pemuatan ulang memulihkan data verifikasi dan tenggat pengiriman ulang.

Batas login lima menit mengecualikan hingga sepuluh menit waktu tunggu pengiriman. TFA memanggil `auth:creditLoginDeliveryWait` versi 2 saat permintaan aktif dimulai dan mengakhiri waktu tunggu saat permintaan selesai. Auth memperhitungkan waktu tunggu sebelum memeriksa kedaluwarsa. Waktu yang tumpang tindih dihitung sekali. Percobaan yang kedaluwarsa atau sudah digunakan tetap tidak valid. Saat waktu tambahan diberikan, Auth hanya memperbarui kuki yang sesuai untuk sisa masa berlaku percobaan login.

Proses masuk yang tertunda menggantikan percobaan dalam cookie permintaan. Permintaan independen tanpa cookie tersebut membuat percobaan terpisah. Cookie yang disimpan browser menentukan percobaan yang dilanjutkan. GET dan DELETE tidak mengubah cookie. Kedaluwarsa, pemakaian atomik, pembatalan yang cocok, keluar, proses masuk yang berhasil dengan faktor utama saja, serta pembersihan Auth menonaktifkan percobaan terkait.

Halaman masuk yang aktif memiliki alur `auth:loginContinuation:resume` (`retrieve`, `apply`) dan `auth:loginContinuation:cancel` (`cancel`, `navigate`). Pemulihan kata sandi membatalkan pemrosesan verifikasi yang masih berlangsung. Pelepasan halaman atau kegagalan inisialisasi menghapus pendaftaran alur. Browser menggunakan ID percobaan di memori dan badan permintaan. Integrasi hanya dapat menelusuri akar formulir dan percobaan aktif. Bantuan masuk untuk tamu menyorot kontrol kredensial, pemulihan kata sandi, verifikasi, Coba lagi, dan Batal saat tersedia. Halaman masuk mencari ID integrasi melalui katalog antarmuka login yang dibangun lewat CTX, lalu memanggil `createLoginAssuranceClient` dari modul yang terdaftar. Integrasi menyediakan kontrol verifikasi dan mengirimkan nilainya. Jika percobaan verifikasi kedaluwarsa, Coba Lagi memulihkan kolom kredensial dan tombol single sign-on yang dikonfigurasi.

Auth menerbitkan `auth:updateLoginPresentation` saat inisialisasi, menariknya saat inisialisasi dibatalkan atau Auth dinonaktifkan, lalu menerbitkannya kembali saat Auth diaktifkan. Kembali ke halaman masuk biasa akan menghapus kolom verifikasi sebelumnya agar kredensial dapat dikirim.

Tautan yang dibuka langsung menggunakan hasil autentikasi halaman, sehingga persetujuan diperiksa sekali dan konten diteruskan ke halaman.

Halaman login dan klien integrasi TFA memakai masa aktif UI yang terhubung. Penggantian halaman, formulir, atau percobaan serta pembatalan yang berhasil langsung membersihkan klien sebelumnya. Pembatalan yang gagal atau masih berlangsung mempertahankan klien aktif. Auth meneruskan masa aktif klien sebagai `signal` ke pembuat klien TFA; hal ini tidak mengubah kedaluwarsa percobaan di server atau membatalkan kirim ulang yang sudah diminta.

### Pengiriman tantangan berbatas waktu

`auth:getPendingLoginLifetime` versi 1 hanya membaca `{ id, accountId, expiresAt, signal }` dari percobaan yang sudah melewati autentikasi utama. Operasi ini tidak membuat atau memperpanjang kewenangan. Auth membuat percobaan sebelum persiapan faktor otomatis tanpa menerbitkan sesi atau mengaktifkan profil. Tenggat lima menit yang tetap membatasi pengiriman. Konsumsi, pembatalan, kedaluwarsa, penggantian kelanjutan, logout, dan pembersihan pemilik membatalkan sumber daya tantangan. Kelanjutan berbasis cookie, perlindungan percobaan lama, dan melanjutkan tanpa pengiriman ulang tetap berlaku. Keberhasilan faktor membatalkan tantangan tanpa membatalkan komit sesi akhir yang terpisah. TFA menolak jika kontrak ini tidak tersedia.

### Label Formulir Kata Sandi

Keamanan memakai kunci XML bersama `ui.reuse.password_requirements` dan `ui.reuse.passwords_match`. Bagian Pengaturan terdaftar memuat katalog Auth dan host tanpa mewajibkan Registration aktif. Kebijakan kata sandi, validasi konfirmasi, dan pembatasan penyedia tetap sama. Terapkan Auth 2.2.13 bersama katalog UI host yang sesuai.

### Label Formulir Kata Sandi

Panduan Keamanan Akun menjelaskan cara membuka Ubah Kata Sandi jika didukung, memenuhi kebijakan yang ditampilkan, mengonfirmasi kata sandi baru yang sama, serta memilih Simpan atau Batal. Simpan yang berhasil mengeluarkan akun; Batal memungkinkan keputusan membuang perubahan. Dua target panduan dan identitas penyelesaian yang ada tetap sama.

### Identitas dan izin

Klaim Auth pelaku yang terverifikasi tetap menjadi acuan; kebijakan ini tidak memuat ulang atau meningkatkan perannya. Akun biasa hanya dapat bertindak pada dirinya sendiri jika layanan mandiri diizinkan. Administrator dapat mengelola akun pengguna, pengajar, dan moderator lain. Hanya pemilik yang dapat mengelola akun administrator atau pemilik lain. Pendiri dengan peran administrator atau pemilik tersimpan memiliki peran efektif pemilik; penanda pendiri saja tidak meningkatkan peran lain. Pengelolaan pengguna tetap menerapkan pembatasan pendiri, peran, dan penghapusan yang khusus untuk setiap tindakan.

ID target harus tidak kosong, tidak diubah, dan tidak berisi spasi, karakter kontrol, atau pemisah jalur. Permintaan lintas akun membaca `auth:accountStore.getInfo(accountId)` dan mengharuskan `accountId` yang cocok, peran yang dikenal, serta `isFounder` boolean. Akun yang tidak ada menghasilkan `404 not_found`; metadata tidak valid, kegagalan pembacaan, atau pemilik yang tidak tersedia menghasilkan `503 account_policy_unavailable`. Tidak ada peran pengganti atau otorisasi target yang disimpan dalam cache. Permintaan tidak valid menghasilkan `400 bad_request`; penolakan akses memakai `403 forbidden`, `protected_self_account`, atau `protected_admin_account`.

### Tahap dan masa berlaku

Auth mendaftarkan `auth:authorizeAccountTarget` dengan tahap `validateRequest`, `readAccount`, dan `authorizeTarget` dalam masa berlaku bootstrap-nya. Masukan pemanggil disalin dan dibekukan. Status operasi privat mengikat setiap tahap pada satu pemanggilan; eksekusi flow langsung, pemutaran ulang masukan yang ditangkap, dan perubahan data flow publik tidak dapat memberi kewenangan. Target lintas akun yang diizinkan dibaca kembali setelah tahap yang dapat diperluas, sehingga hook tertunda tidak mempertahankan peran lama yang lebih rendah atau target yang telah dihapus.

Penghapusan kontrak, kegagalan bootstrap, penonaktifan/pengaktifan ulang, atau penggantian penyimpanan akun membatalkan pekerjaan tertunda dan pemeriksaan masa berlaku yang telah diberikan. Konsumen juga memeriksa masa berlaku rute, pelaku terverifikasi saat ini, dan pendaftaran kontrak yang tepat sebelum efek lanjutan. Permintaan independen tidak berbagi promise metadata atau menyimpan keputusan dalam cache.

Ini adalah pemeriksaan otorisasi pada suatu waktu, bukan transaksi yang mencakup metadata akun dan penyimpanan komponen lain. Perubahan setelah pembacaan terakhir tidak dikunci; `isCurrent()` memeriksa masa berlaku, bukan membaca ulang peran akun. Pemanggil harus memakai keputusan segera, bukan menyimpannya untuk tindakan berikutnya.

### Persiapan pengelolaan dan efek deprovision

Users menyalin dan membekukan aktor terverifikasi sekali. Penolakan awal tetap dilakukan sebelum persiapan isi permintaan atau metadata, lalu kebijakan diperoleh kembali setelah penantian tersebut dan tepat sebelum mutasi pertama. Setelah perubahan peran yang diizinkan dimulai, pemeriksaan aktor/masa berlaku yang sama melindungi sinkronisasi profil; memeriksa ulang terhadap peran admin yang baru ditulis oleh operasi itu sendiri akan memutus promosi yang sah.

Input HTTP `deprovision-user` juga menyertakan `actor` beku dan fungsi murni `isAuthorizationCurrent()`. Auth menyimpannya secara privat pada `authorize-request`, memeriksa fungsi tersebut secara ketat, dan memperoleh kembali kebijakan target versi 1 pada `persist-state` setelah persiapan yang dapat diperluas. Guard yang disertakan tetapi kosong, tidak valid, melempar galat, atau tidak mengembalikan tepat `true` ditolak. Perubahan input atau hasil tahap berikutnya tidak dapat menghapus guard yang tersimpan. Penolakan kebijakan terminal mengembalikan `persisted: false`, `status`, dan `reason`; Users mengirim satu respons yang sesuai, bukan keberhasilan.

Produsen rekonsiliasi LDAP yang ada merupakan alur pemilik sistem tersendiri tanpa aktor/guard HTTP. Penghilangan ini bukan jalur cadangan untuk Users. Penghapusan dan penonaktifan dimulai dengan mutasi penyimpanan akun; pengarsipan dimulai dengan pencabutan sesi dalam `persist-state`. Pembersihan melaporkan jumlah pencabutan yang tersimpan tanpa mengulang efeknya. Setelah mutasi dimulai, pembersihan dependensi dapat selesai meskipun masa berlaku habis, sedangkan rute memeriksa kembali aktor/masa berlaku sebelum perubahan profil berikutnya. Ini bukan transaksi lintas penyimpanan: efek eksternal yang sudah dimulai tidak dapat dibatalkan atau dipulihkan oleh pemeriksaan ini, sehingga penyelesaian sebagian tetap mungkin. Deprovision terlindungi mengirim `allowFounder: false`; kebijakan terminal mengevaluasi tanda pendiri saat ini bersama peran target, mempertahankan larangan yang ada untuk setiap peran pendiri, termasuk operasi oleh pemilik. Hanya perubahan setelah pembacaan terakhir tersebut yang berada di luar batas waktu pemeriksaan ini.

### Hasil deprovision yang otoritatif

`auth:deprovisionOutcome` versi 1 adalah kontrak objek milik Auth dengan `read(input, stageResults)` dan `deletedAccount(input, stageResults)`. Metode memerlukan objek input asli yang sama dan identitas peta hasil pemanggilan yang sama dari runner alur nyata. Salinan, pasangan pemanggilan yang berbeda, dan operasi belum selesai tidak memiliki bukti hasil. Penggunaan ulang satu objek input memulai pemanggilan baru dan membatalkan bukti sebelumnya. Hasil dibekukan; status privat pemilik tetap otoritatif ketika hook berikutnya mengganti hasil tahap publik atau mengubah bidang input.

`read` mengembalikan hasil terminal pemilik `{ persisted: true, username, action, revokedTokenCount? }` atau `{ persisted: false, status, reason }`, atau `undefined` bila tidak tersedia. `deletedAccount` mengembalikan ID akun tersimpan hanya untuk penghapusan yang sudah dilakukan. Kedua metode memeriksa generasi Auth, deklarasi kontrak, dan identitas penyedia sendiri, termasuk referensi lama setelah nonaktif/aktif ulang atau penggantian. Bukti hasil tidak membaca ulang peran atau membatalkan efek yang sudah dimulai.

Users mengikat pembaca sebelum menjalankan alur, memvalidasi target/tindakan, dan hanya memakai bukti pemilik untuk respons serta efek profil berikutnya. Pembersihan instans akun Auth, Calendar, Keyring, Profile, Classes, Messages, dan Internal Notification memperoleh `deletedAccount` melalui `ctx`; nilai `persist-state` publik dan bidang input yang berubah tidak dapat mengizinkan penghapusan. Penyedia bukti yang hilang, tidak kompatibel, atau tidak valid ditolak. Terapkan Auth bersama konsumen terbaru; penyedia alternatif wajib menerapkan kontrak pemanggilan persis ini. Konsumen lama yang hanya membaca hasil publik tidak mendukung perlindungan ini. Urutan pembersihan dan batas penyelesaian sebagian untuk efek yang sudah dimulai tetap berlaku.

Batas companion yang diketahui: [Jitsi pada revisi 2dfe50b](https://github.com/Cognis-Labs-HQ/cognis-module-jitsi-meet/blob/HEAD/api/index.js#L380-L451) masih memakai bidang persistensi/input publik untuk pembersihan rapat dan sumber daya terkait. Revisi tersebut harus dipindahkan ke `auth:deprovisionOutcome` atau dinonaktifkan sebelum penerapan dianggap terlindungi; perubahan bawaan tidak mengamankan hook eksternal lama. Audit baca-saja API produksi/bootstrap tidak menemukan konsumen pembersihan yang cocok pada Whiteboard `ef9e9b4` atau Terms `330bf49`. Ini hasil audit sumber, bukan uji kompatibilitas yang dijalankan.

Auth memerlukan amplop alur yang tidak dapat diubah secara dangkal, diterapkan pada Core 0.6.6. Terapkan Core tersebut sebelum atau bersama Auth dan konsumen bukti hasil. Runtime memeriksa amplop yang benar-benar dibekukan, bukan label versi: runner lama yang belum dibekukan ditolak sebelum pembacaan metadata target atau efek deprovision, dan pendeteksiannya membatalkan keputusan serta bukti lama. Rentang maksimum dependensi teruji saja tidak menjamin minimum ini. Hanya referensi amplop yang tetap; isi input, data, dan hasil bersarang tetap dapat diubah, sehingga bukti hasil pemilik tetap diperlukan. Ekstensi tidak boleh mengganti referensi konteks tingkat teratas; gunakan bidang data yang dapat diubah untuk pekerjaan bersama.

### Integrasi

Terapkan Auth 2.2.12 bersama TFA 1.3.13 dan API 0.13.36. Implementasi Auth lama atau alternatif harus menyediakan kontrak versi yang dapat dijalankan sebelum pengelolaan lintas akun tersedia. Tidak ada jalur pengganti berupa pembacaan penyimpanan akun langsung atau pemeriksaan peran minimum pemanggil. Penyiapan TFA pribadi, detail metode, dan operasi login tertunda tidak memperoleh target lintas akun melalui parameter kueri.

## Keamanan

Autentikasi memvalidasi kredensial sebelum sesi dan TFA wajib. Otorisasi akun, peran, dan sumber daya tetap terpisah; penolakan keyring tidak mengubah identitas.

Akun SSO menggunakan ID acak yang tidak mengungkap identitas penyedia. ID penyedia disimpan terpisah dan hanya ditampilkan kepada administrator; nama pengguna publik tidak memuatnya. Auth mencadangkan nama sebelum perubahan profil atau email: nama duplikat dari penyedia yang sama ditolak, sedangkan penyedia berbeda mendapat akhiran acak pendek bila perlu. Daftar pengguna dan endpoint tindakan membedakan `username` publik dari `accountId` internal.

Pasang bersama penyedia Auth 2.2.12 bawaan atau alternatif yang menerapkan kontrak berversi ini; hasil alur publik yang dapat diubah bukan pengganti. Pembersihan menggunakan bukti penghapusan yang sudah tersimpan, bukan melakukan otorisasi ulang setelah penghapusan. Mutasi eksternal yang sudah dimulai dapat selesai sebagian sebelum kegagalan berikutnya; pembatalan lintas komponen tidak dijamin. Kontrol antarmuka dan tutorial biasa tidak berubah.

## Referensi

### Spesifikasi Teknis

| Halaman / bagian                           | Panduan       | Akses          |
| ------------------------------------------ | ------------- | -------------- |
| `/settings` · `#auth-security-reset-panel` | Keamanan Akun | Pengguna masuk |
| `/login` · `#login-continuation-help`      | Bantuan masuk | Semua pengguna |

Buka bantuan masuk dari sudut kanan atas panel masuk. Panduan mencakup pendaftaran dan masuk tunggal jika kontrolnya tersedia.

Composer halaman masuk dan panduannya mengikuti masa aktif rute. Saat pengguna meninggalkan halaman masuk, inisialisasi dibatalkan dan pendaftaran panduan yang aktif dilepas.

Perilaku ini dijelaskan dalam [kontrak bersama](/docs/adapters/social/messages/technical).
