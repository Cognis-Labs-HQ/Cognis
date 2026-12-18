# Referensi Teknis

Antarmuka publik dan aturan operasional Verifikasi Email.

## Antarmuka

TFA Kode Email mendaftarkan tujuan terpisah untuk penyiapan dan login melalui `notify:registerEmailPurpose`. Adaptor membaca pengaturan pengiriman melalui `notify:emailDeliveryPolicy` dan mengirim kode melalui `notify:sendEmail`.

## Konfigurasi

- Pengirim SMTP gateway Notifikasi harus dikonfigurasi dan diaktifkan.
- Pemilik SMTP harus menyediakan `notify:emailDeliveryPolicy` versi 1, ketersediaan email, dan pengiriman melalui ctx. Tantangan baru gagal secara eksplisit jika pemilik tidak tersedia, dinonaktifkan, atau belum dikonfigurasi.
- Akun pengguna harus memiliki alamat email utama yang sudah diverifikasi.

[Adaptor notifikasi SMTP](/docs/adapters/notify/smtp/technical) menyimpan **Panjang Kode** (4–10 digit, bawaan 6). TFA Kode Email membaca nilai ini melalui ctx.

## Perilaku

Kode pengganti berlaku setelah berhasil dikirim. Jika pengiriman gagal atau ditolak, kode sebelumnya tetap berlaku hingga kedaluwarsa.

Panjang kode dan jeda pengiriman berasal dari `notify:emailDeliveryPolicy` terkini saat kode diterbitkan. Fungsi verifikasi bersama menghasilkan digit acak kriptografis. Perubahan panjang yang disimpan berlaku untuk tantangan berikutnya, termasuk kode pengganti saat pengiriman ulang. Kode penyiapan dan login yang sudah diterbitkan mempertahankan panjang aslinya sampai digunakan, diganti, atau kedaluwarsa; perubahan pengaturan tidak menafsirkan ulang kode tersebut. Metadata panjang masukan menjelaskan tantangan yang diterbitkan, bukan nilai kebijakan yang berubah setelahnya.

Kode tantangan disimpan dalam memori proses. Memulai ulang aplikasi atau menonaktifkan metode membatalkan kode penyiapan dan login yang masih menunggu. Deployment dengan beberapa instans harus mengarahkan permintaan ke instans yang sama selama masa berlaku tantangan.

### Registrasi dan Siklus Hidup

Adapter mendaftarkan aksi pesan kodenya saat bootstrap melalui `notify:registerEmailPurpose` dan mengirim melalui `notify:sendEmail`. Adapter memiliki registrasi, isi pesan, dan status tantangan; gateway TFA menyediakan hook siklus hidup adapter yang netral. Penonaktifan gateway membatalkan antrean SMTP dan tantangan tertundanya. Aktivasi ulang membuat registrasi baru tanpa memulihkan tantangan lama. Tampilan login dan sumber bahasa dimiliki metode ini.

## Keamanan

Tantangan memerlukan email utama terverifikasi dan pengiriman tersedia. Kode hanya ada dalam proses dan batal saat restart; jangan masukkan kode atau rahasia ke antrean luring.

## Referensi

- [src/adapters/tfa/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/manifest.json)
- [src/adapters/tfa/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/package.json)
- [src/adapters/tfa/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/index.ts)
