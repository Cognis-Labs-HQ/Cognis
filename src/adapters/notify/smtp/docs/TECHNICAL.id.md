# Referensi Teknis

Antarmuka publik dan aturan operasional Pengiriman Email.

## Antarmuka

Penambahan alamat email, pengiriman ulang kode verifikasi dan pengujian adaptor mendukung `Prefer: respond-async`. Jika pengiriman melebihi sepuluh detik, HTTP 202 mengembalikan `data.operationId`. Kirim hanya `operationId` melalui POST ke titik akhir yang sama dengan akun semula. Respons akhir memuat hasil awal, token pemantauan jika tersedia dan header waktu tunggu. Operasi kedaluwarsa setelah 60 detik tanpa pemeriksaan. Entri yang selesai melepaskan isi pesan, lampiran dan konfigurasi.

### Kepemilikan Kontrak SMTP

SMTP mendeklarasikan kontrak tujuan surel, pengiriman, kebijakan, dan pabrik templat selama bootstrap miliknya sendiri. Definisi runtime berada di `contracts/declarations.ts`; tipe aksi publik opsional berada di `contracts/action-delivery.ts`. Gateway notifikasi tidak mendeklarasikan API penyedia tersebut dan hanya menyimpan tipe pengirim serta bukti pengiriman umum. Adapter lain menggunakan mekanisme registrasi host yang sama tanpa menambah berkas Core.

## Konfigurasi

Konfigurasikan `COGNIS_SMTP_HOST`, `COGNIS_SMTP_PORT` (587), `COGNIS_SMTP_FROM`, `COGNIS_SMTP_USER`/`COGNIS_SMTP_PASS` opsional serta `COGNIS_SMTP_SECURE` (`none`, `starttls` atau `tls`). Nama pengirim, host EHLO, kebijakan sertifikat/autentikasi dan panjang kode menggunakan pengaturan adapter yang ada. Pesan uji dapat membawa penggantian konfigurasi dalam antrean.

**Panjang Kode** menentukan jumlah digit untuk verifikasi email, penyiapan TFA Kode Email, dan login. SMTP menyimpan bilangan bulat dari 4 hingga 10 (bawaan 6) dan membatasi nilai di luar rentang ke batas terdekat.

## Perilaku

Adapter notifikasi SMTP mengirim aksi email terdaftar dan mengelola kebijakan panjang kode bersama untuk verifikasi email dan TFA Kode Email.

Pengaturan dan Pengguna menghentikan pemeriksaan verifikasi saat tampilan ditutup atau penyedia email dinonaktifkan. Menutup editor adaptor atau meninggalkan Administrasi menghentikan pemeriksaan pengiriman uji. Respons yang terlambat tidak memicu notifikasi. Email yang sudah diterima server tetap diproses.

### Pendaftaran tujuan email

SMTP memiliki registrasi aksi, penyusunan pesan, dan antrean. Daftarkan `notify:registerEmailPurpose` dengan pengenal lokal dan fungsi aksi yang membangun pesan dari variabel. Gateway, adapter, dan modul eksternal hanya mendaftar dalam lingkup bootstrap masing-masing; pengenal menyertakan pemilik. Auth, Registration, TFA, dan Share memiliki isi pesannya sendiri. SMTP tidak memiliki daftar tujuan khusus aplikasi.

```js
const registerPurpose = ctx.getCapability("notify:registerEmailPurpose");
const purpose = await registerPurpose("digest", (variables) => ({
    subject: variables.subject,
    body: variables.body,
}));
const sendEmail = ctx.getCapability("notify:sendEmail");
await sendEmail({ purpose, recipientEmail, variables });
```

### Bootstrap dan Kanal

Setiap panggilan `notify:sendEmail` menyertakan tujuan yang sudah terdaftar dan variabel. `templateId` tidak digunakan lagi. Tujuan yang hilang atau tidak dikenal ditolak; aksi asinkron diperiksa kembali sebelum masuk antrean. Registrasi ditutup saat bootstrap selesai, gagal, atau melewati batas waktu. Hook penyelesaian gateway berjalan dengan pemilik yang sama setelah penyedia selesai melakukan bootstrap.

Kategori notifikasi memakai kemampuan `notify:registerCategory` yang sudah ada. SMTP membuat antrean saat registrasi dan mengembalikan fungsi pengiriman terikat kepada gateway. Gateway tetap netral terhadap pengirim. Pengiriman tidak membuat atau menebak tujuan; pengiriman SMTP langsung memerlukan tujuan terdaftar yang dinyatakan secara eksplisit.

Penonaktifan gateway dan pelepasan modul menghapus aksi miliknya serta membatalkan pengiriman tertunda. Aktivasi ulang memulihkan antrean baru tanpa mengirim ulang email yang dibatalkan. Kategori bersama tetap aktif selama pemilik terdaftar lainnya masih aktif. Penonaktifan pengirim SMTP juga menutup sesi dan membatalkan pengiriman tertunda; aktivasi ulang hanya memulihkan registrasi yang masih ada.

Setiap antrean menyimpan bukti pengiriman yang selesai di memori selama antrean aktif. Hasil `notify:sendEmail` membedakan pesan dalam antrean dari pesan terkirim. Antrean independen berjalan paralel. Jeda berlaku per alamat penerima yang dinormalisasi dalam setiap antrean.

Setiap tujuan pengiriman dapat memproses hingga empat pesan sekaligus. Urutan pesan biasa dipertahankan untuk tiap penerima. Dengan `interactive: true`, `notify:sendEmail` menunggu pengiriman SMTP dan menolak permintaan duplikat sebelum masuk antrean. Nilai `cooldownScope` yang stabil memisahkan sumber daya seperti tautan berbagi yang berbeda. Jeda 15 detik dimulai setelah pengiriman berhasil. Kegagalan langsung membebaskan slot. Antarmuka membaca waktu dalam detik dari `RateLimit-Reset` saat berhasil dan `Retry-After` untuk HTTP 429. Jika pengiriman masih berlangsung, pengguna dapat mencoba lagi setelah satu detik.

Gateway memanggil metode pengirim `test(recipient, config)` melalui `testSender(senderId, recipient, config)`. Hook bootstrap, kanal, dan siklus hidup bersifat opsional.

### Kebijakan kode verifikasi

SMTP menyediakan nilai terkini beserta `minimumIntervalMs` melalui kontrak publik `notify:emailDeliveryPolicy` versi 1. Konsumen membaca kebijakan tersebut setiap kali menerbitkan kode baru. Perubahan yang disimpan berlaku untuk kode berikutnya, termasuk kode pengganti saat pengiriman ulang. Kode yang sudah diterbitkan mempertahankan panjang aslinya sampai digunakan, diganti, atau kedaluwarsa; perubahan pengaturan tidak menafsirkan ulang kode tersebut.

Ekstensi memperoleh panjang dari `notify:emailDeliveryPolicy().codeLength`. Terapkan gateway Notifikasi bersama adapter SMTP dan TFA Kode Email agar konsumen dan pemilik kebijakan memakai kontrak yang sama.

Jika pemilik kebijakan SMTP tidak tersedia, dinonaktifkan, atau belum dikonfigurasi, permintaan kode baru untuk verifikasi email dan TFA Kode Email gagal secara eksplisit. Konsumen tidak menggunakan nilai bawaan panjang kode sendiri.

### Pabrik dan Tema Penerima

`notify:emailTemplates` menyediakan `blocks`, `compose`, `registerFactory`, `bindFactory`, `listFactories`, dan `render`. Pabrik bawaan adalah `standard`, `code`, `action`, dan `digest`. Selama bootstrap, modul dapat mendaftarkan pabrik sendiri dengan `id`, `labelKey`, `stringsBaseUrl`, `options` bertipe, serta fungsi `render(message, { theme, variables, options })`. ID hasil menyertakan pemilik. Registrasi tujuan menerima `{ factory, options }` sebagai argumen ketiga. Skema opsi mendukung nilai wajib, nilai bawaan, dan pilihan; nilai tidak dikenal atau tidak valid ditolak sebelum antrean dibuat. Blok mencakup paragraf, judul, kode, daftar, tabel, pemisah, dan tautan aksi HTTP(S). Teks di-escape dan interpolasi templat dilakukan sekali. Versi HTML dan teks biasa memakai isi sama. Merek, logo, pratinjau, dan footer dapat dikonfigurasi. Tema memakai `ui-preferences.mode` akun penerima; penerima tidak dikenal atau preferensi kosong menggunakan mode terang. Metadata tema pemanggil tidak dapat menimpanya. Penonaktifan atau bootstrap gagal menghapus pabrik dan menolak hasil berjalan dari pemilik yang dicabut.

```js
export async function registerReport(ctx, heading) {
    const templates = ctx
        .getCapability("system:contracts")
        .resolve("notify:emailTemplates", 1);
    const factory = await templates.registerFactory({
        id: "report",
        labelKey: "module.example.report",
        stringsBaseUrl: "/static/modules/example/languages",
        options: {
            heading: {
                type: "string",
                labelKey: "module.example.heading",
                required: true,
            },
        },
        render(message, { options }) {
            return templates.compose(message, {
                blocks: [
                    templates.blocks.heading(options.heading),
                    templates.blocks.paragraph(message.body),
                ],
            });
        },
    });
    const purpose = await ctx.getCapability("notify:registerEmailPurpose")(
        "report",
        (variables) => ({ subject: variables.subject, body: variables.body }),
        { factory, options: { heading } },
    );
    return purpose;
}
```

#### Teks Surel yang Terbaca

Isi surel memakai wadah blok, bukan paragraf yang membungkus blok hasil render. Paragraf, kode, item daftar, dan sel tabel menetapkan warna tema secara eksplisit. Teks footer mode gelap dan tautan mode terang memiliki kontras yang terbaca.

#### Berbagi dan Pengujian Andal

Pengujian konfigurasi SMTP dapat berjalan ketika pengirim dinonaktifkan tanpa mengaktifkan pengiriman biasa. Pengujian memakai antrean diagnostik khusus milik bootstrap dan alur bertahap; penonaktifan gateway membatalkan antrean tersebut. Penggantian kata sandi kosong mempertahankan kata sandi tersimpan yang disembunyikan. Log diagnostik memuat kode kesalahan transportasi dan respons protokol yang aman tanpa kredensial atau teks respons server.

#### Peninjauan dan Siklus Hidup

Pembentukan koneksi SMTP dan negosiasi TLS masing-masing memiliki batas tiga puluh detik. Koneksi yang macet dihancurkan agar permintaan diagnostik tidak terus tertunda. TLS langsung dan STARTTLS memakai nama host yang dikonfigurasi untuk identitas TLS dan SNI nama DNS; alamat IP tidak dikirim sebagai nama SNI.

#### Kontrak Pengiriman Bertipe

Entri antrean SMTP mempertahankan subjek wajibnya selama pengiriman dan percobaan ulang. Opsi koneksi TLS membawa sinyal pembatalan untuk TLS langsung dan STARTTLS; kebijakan sertifikat, batas waktu, dan pembersihan koneksi tidak berubah.

### Pengiriman tantangan berbatas waktu

`notify:deliverEmail` versi 1 menerima tujuan terdaftar, penerima, variabel, serta `signal: AbortSignal` dan waktu absolut milidetik `expiresAt` yang wajib. Alur validate/render/enqueue dan antrean tujuan yang sudah ada digunakan kembali. Penerimaan mengembalikan `{ receipt, completion }`; `completion` menghasilkan tanda terima akhir `sent` atau `failed`. Status antrean, pembatasan laju, atau proses pengiriman bukan bukti terkirim. Pembatalan, kedaluwarsa, atau pelepasan tujuan menghentikan antrean dan transport; hasil terlambat tidak dapat menimpa kegagalan. Perilaku tertunda `notify:sendEmail` tetap sama. Dua jeda greylist bawaan masing-masing lima menit tetap dibatasi tenggat pemilik. Pesan yang sudah diterima server SMTP tujuan tidak dapat ditarik kembali. Antrean memeriksa tenggat absolut tepat sebelum mengirim dan sekali lagi sebelum mencatat keberhasilan. Hasil yang terlambat berstatus gagal dan tidak memulai masa tunggu meskipun pewaktu kedaluwarsa belum berjalan.

### Alamat Email dan Verifikasi

SMTP memiliki skema `user_emails` dan kueri alamat. Saat bootstrap, adapter mendaftarkan `notify:getPrimaryEmail`, `notify:getAccountIdByEmail`, `notify:isEmailRegistered`, `notify:hasVerifiedEmail`, `notify:upsertVerifiedPrimaryEmail`, dan `notify:provisionUserEmails` melalui ctx. Pengirim SMTP mencari alamat akun saat mengirim notifikasi. Alamat lama tetap ada di tabel asal.

SMTP menyediakan pengelolaan dan verifikasi alamat di `/api/v1/notify`, halaman publik `/verify-email`, serta penyedia browser `notify:emailClient`. Respons status yang memerlukan autentikasi hanya mengungkapkan ketersediaan pengiriman. Jika SMTP belum dikonfigurasi, alamat yang tersimpan tetap dapat dibaca dan pengiriman tidak tersedia.

Auth menerima mode validasi `email` dan operasi onboarding terbatas `notify:smtp:email:add` serta `notify:smtp:email:verify`. Adapter menambahkan integrasi ke `constructRegistrationUi`. Kode dan tautan terkait dengan akun dan alamat, dengan masa berlaku terpisah. Jika SMTP tidak ada, verifikasi wajib tetap diblokir, kontrol email opsional disembunyikan, dan pengiriman non-email serta undangan manual tetap berfungsi.

Tanda terima gagal dapat memuat `transportFailure: true` hanya jika operasi pengiriman aktif gagal sebelum tenggat. Pembatalan, kedaluwarsa, dan pelepasan antrean tidak menandai kegagalan transport. Konsumen membedakan kegagalan tersebut dari operasi antre atau belum terkonfirmasi.

## Keamanan

Rahasia SMTP dikelola administrator. Mode TLS dan validasi sertifikat menentukan perlindungan; email verifikasi memakai tujuan terdaftar dan alamat penerima tervalidasi.

## Referensi

- [src/adapters/notify/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/manifest.json)
- [src/adapters/notify/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/package.json)
- [src/adapters/notify/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/index.ts)
- [src/adapters/notify/smtp/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/bootstrap.ts)
