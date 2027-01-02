# Referensi Teknis

Pesan mendefinisikan percakapan pribadi langsung, grup, dan kelas, kunci per ruang, pengiriman, serta rekonsiliasi riwayat.

## Antarmuka

### API HTTP

Jalur berikut relatif terhadap `/api/v1/social/messages`. Respons JSON memakai `{ data: ... }`, kecuali konfirmasi penyerahan kunci (`204`, tanpa isi). Operasi ruang memerlukan keanggotaan atau otorisasi eksternal terbatas yang ditentukan dalam Keamanan.

| Metode     | Jalur                                      | Masukan dan hasil                                                                                                                                       |
| ---------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET        | `/ping`                                    | Pemeriksaan ketersediaan tanpa autentikasi; `200 { data: { ready: true } }`.                                                                            |
| GET        | `/users/lookup?q=…&limit=…`                | Profil penerima yang memenuhi syarat dengan `canDirectMessage` dan `requiresApproval`.                                                                  |
| GET        | `/rooms`                                   | Ruang akun, anggota, pesan terakhir, jumlah belum dibaca, dan status akses.                                                                             |
| POST       | `/rooms`                                   | `{ handles, title?, kind? }`; `201` untuk ruang baru, `200` untuk penggunaan ulang, atau `202 { data: { requiresApproval: true, requestId, status } }`. |
| GET        | `/requests`                                | Permintaan pesan masuk dengan profil pemohon.                                                                                                           |
| POST       | `/requests/:id/approve`                    | `200` dengan ruang langsung; hanya penerima.                                                                                                            |
| POST       | `/requests/:id/reject`                     | `200` dengan `{ status: "rejected" }`; hanya penerima.                                                                                                  |
| GET        | `/rooms/:id`                               | Ruang, anggota dengan profil, `isArchived`, `canSend`, `pendingRequest`.                                                                                |
| PATCH      | `/rooms/:id`                               | `{ avatarKey }` untuk ruang kelas; memerlukan keanggotaan dan peran guru atau admin.                                                                    |
| GET        | `/rooms/:id/messages?before=…&limit=…`     | Pesan dengan metadata pengirim, pengiriman, baca, dan reaksi; `pendingRequest` di samping `data`.                                                       |
| POST       | `/rooms/:id/messages`                      | `{ ciphertext, iv, authTag?, contentType?, operationId? }`; `201` dengan pesan tersimpan.                                                               |
| POST       | `/rooms/:id/messages/:messageId/reactions` | `{ emoji, active? }`; menetapkan status boolean eksplisit atau membaliknya bila tidak diberikan; menghasilkan `{ active }`.                             |
| POST       | `/rooms/:id/read`                          | `{ readAt? }`; memajukan waktu baca secara monoton.                                                                                                     |
| GET / POST | `/rooms/:id/typing`                        | Pengguna lain yang aktif mengetik; pembaruan dengan `{ typing, ttlSeconds? }` (bawaan 8, rentang 1–30 detik).                                           |
| POST       | `/rooms/:id/members`                       | `{ handle }`; pemilik/admin ruang.                                                                                                                      |
| DELETE     | `/rooms/:id/members/:handle`               | Keluar sendiri atau dikeluarkan pemilik.                                                                                                                |
| POST       | `/rooms/:id/key-contribution`              | `{ keyContribution: { id, value, metadata } }` untuk penyerahan ke keyring.                                                                             |
| POST       | `/rooms/:id/key-contribution/acknowledge`  | Mengonfirmasi penyerahan kunci secara persisten.                                                                                                        |
| GET / POST | `/emoji-usage`                             | Emoji yang sering digunakan akun (`limit`); menambah hitungan dengan `{ emoji }`.                                                                       |

Permintaan memakai sesi pengguna terautentikasi kecuali `/ping` dan izin eksternal eksplisit. Galat umum: `400 bad_request`, `403 forbidden` atau `not_member`, `404 not_found`, `409 invalid_state`, `chat_archived`, `delivery_conflict`, `room_key_already_delivered`, dan `503 flow_unavailable`. ID operasi atau waktu baca tidak valid menghasilkan `400`.

### Kontrak kapabilitas

| Kapabilitas / alur                                                | Kontrak                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `social:messagesUiClient`                                         | Browser: `listRoomMessages(roomId, options)` (50 rekaman server terbaru), `openPrivateRoom(payload, options)`, `sendRoomMessage(roomId, input)`. Menghasilkan `Response` asli, mengodekan ID ruang, mengirim JSON untuk penulisan, dan meneruskan opsi akses. |
| `social:messages:resolveGroupChatUrl`                             | `{ usernames, title?, createdByAccountId?, allowSingleMember?, reuseExisting?, roomId?, source? }` → `{ roomId, url, reused }`.                                                                                                                               |
| `social:messages:sourceBinding`                                   | `bind(input)` / `release(input)`; `input = { roomId, actorAccountId, sourceType, sourceId }`.                                                                                                                                                                 |
| `social:messages:resolveRoomMembership`                           | `{ roomId, requesterAccountId }` → `{ authorized, memberAccountIds }`. Hanya anggota yang tidak diarsipkan menerima ID akun aktif.                                                                                                                            |
| `social:messages:deleteChatroom`                                  | `{ roomId, actorAccountId }` → selesai; menghapus ruang dan rekaman terkait secara permanen jika diizinkan.                                                                                                                                                   |
| `social:messages:appendRoomEvent`                                 | `{ roomId, actorId, eventType, subjectAccountId, subjectHandle?, subjectDisplayName?, details? }` → peristiwa ruang tersimpan.                                                                                                                                |
| `social:messages:authorizeExternalRoom`                           | Tahap `authorize` menerima `{ request, roomId, source, operation }`; tepat satu izin yang cocok memberikan akses.                                                                                                                                             |
| `social:messages:resolveExternalAuthors`                          | Tahap `resolve` menerima `{ roomId, source, subjects }`; menghasilkan penulis yang cocok dengan `subject`, `displayName`, opsional `avatarKey`.                                                                                                               |
| `messages:formatRoomEvent`                                        | Alur browser; penyedia `format` memberikan `data.text` terlokalisasi untuk jenis peristiwa yang dimilikinya.                                                                                                                                                  |
| `messages:compose-room-actions` / `messages:activate-room-action` | Alur ekstensi browser untuk kontrol ruang dan aktivasinya; `placement: "after-header"` menempatkan spanduk di bawah kepala percakapan.                                                                                                                        |

Browser memperoleh kapabilitas melalui `uiCtx`. Integrasi server menggunakan kapabilitas konteks dan alur yang dipublikasikan, bukan internal adaptor atau akses basis data langsung. Penyedia browser mendaftarkan tindakan miliknya melalui `ui:scopedActions`; fungsi terikat berlaku selama siklus hidup penyedia aktif.

## Konfigurasi

- `DATA_ENCRYPTION_KEY` adalah rahasia server persisten untuk membungkus kunci ruang. Tanpa rahasia terkonfigurasi, pengganti lokal proses tidak dapat dipulihkan setelah mulai ulang.
- Social Gateway, adaptor Pesan, dan dependensi yang dideklarasikan harus aktif. Kapabilitas tidak tersedia saat pemiliknya dinonaktifkan.
- Tampilan dan templat pesan memakai preferensi akun; gaya bawaan, balon percakapan, dan IRC. Cakupan keyring adalah Social Messages.
- Navigasi luring memerlukan akun/sesi terverifikasi, aset antarmuka siap, dan daftar ruang tersimpan. Riwayat memerlukan cache terenkripsi dan kunci tersedia.

## Perilaku

### Siklus hidup ruang

Pesan langsung memerlukan profil terlihat, tidak saling memblokir, serta saling mengikuti atau permintaan pasangan yang disetujui (admin dapat melewati pemeriksaan sesuai izin). Permintaan saja tidak membuat ruang. Persetujuan membuat atau menemukan ruang langsung, kunci, dan anggota; penolakan menutup permintaan. Pengiriman ke ruang langsung yang diarsipkan dilarang. Anggota tersisa menyimpan riwayat ketika anggota lain keluar; membuka percakapan berikutnya dapat membuat ruang langsung baru. Social Gateway memublikasikan penanda hubungan di `GET /api/v1/social/users/:handle/relationship`.

Resolusi grup menormalisasi dan menghapus nama pengguna ganda serta memerlukan dua akun yang ditemukan secara bawaan (satu dengan `allowSingleMember`). `roomId` yang diberikan dan masih ada diutamakan dari penggunaan ulang berdasarkan anggota persis; jika ruang tersebut hilang atau `reuseExisting: false`, grup dibuat. Judul dan keanggotaan ruang yang ada tidak diganti. Grup baru menyiapkan kunci dan anggota sebelum pengikatan sumber; kegagalan menghapus ruang parsial, dan kegagalan pembersihan diteruskan.

Identitas sumber eksklusif adalah `{ sourceType, sourceId }`. Pembuat atau anggota dapat mengikat ruang yang belum terikat; pengikatan berulang dengan pasangan sama bersifat idempoten. Pembaruan bersyarat menentukan pemenang pengikatan bersamaan. Sumber lain menerima `source_conflict`; pelepasan hanya berlaku pada pasangan yang cocok. Admin aktif dapat melepaskan ikatan. Penghapusan memerlukan pembuat, satu-satunya anggota tersisa, atau admin aktif.

Perubahan anggota dipersistenkan bersama peristiwa pasif `member_joined` dan `member_left` dengan tipe `application/vnd.cognis.room-event+json`. Penyedia memberikan metadata netral dan memiliki tampilan terlokalisasi. Pemilih pengguna membatasi pencarian bersama ke `category: "user"`, `typeFilter: "user"`. Notify mengirimkan kategori `messages` kepada anggota lain, dengan `actionUrl: /messages/<room-id>`; pembisuan ruang dan preferensi notifikasi menekan pengiriman. Pemutaran ulang pesan tidak mengulang notifikasi.

### Pengiriman dan status luring

Alur `send-message` menyimpan teks sandi, IV, tag opsional, dan tipe konten. `operationId` adalah UUID stabil opsional sebagai ID pesan; pengulangan identik menghasilkan hasil tersimpan, sedangkan ruang, pengirim, atau isi berbeda menimbulkan konflik. Riwayat diurutkan menurut waktu pembuatan menurun; kursor `before` eksklusif dan batas berlaku pada rekaman persisten. Riwayat permintaan masuk yang tertunda kosong.

Buffer luring terikat akun mendukung pesan terenkripsi pada ruang yang ada, status reaksi eksplisit, dan tanda terima baca; indikator mengetik, pembuatan ruang, pengelolaan anggota/kunci, dan panggilan memerlukan koneksi. Isi pesan dienkripsi sebelum masuk buffer; teks biasa, kunci, dan kredensial tidak disimpan di buffer. Pesan antre mempertahankan ID operasi stabil dan waktu baca monoton. Batas buffer bersama berlaku lintas komponen; otorisasi dan persetujuan diperiksa saat pemutaran ulang (lihat [Auth](/docs/gateways/auth/technical)). Perubahan akun/sesi membatalkan operasi yang sedang disiapkan; perubahan daring pemilik sama menunggu antrean.

Draf terikat ruang dan masa hidup halaman. Hanya revisi yang dikirim dihapus setelah konfirmasi atau antrean persisten; suntingan selama pengiriman dipertahankan dan pengiriman ganda diblokir. Kegagalan memuat ulang setelah perubahan berhasil tidak menjadikannya gagal. Mutasi yang gagal tidak diulang otomatis; kegagalan terkini dan konfirmasi baca yang gagal memberikan umpan balik terlokalisasi, sedangkan kegagalan usang diabaikan.

### Riwayat dan perenderan

Klien terlingkup menandai pembacaan dengan `x-cognis-read-source`:

| Nilai    | Wewenang rekonsiliasi                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `live`   | Respons transport baru; dapat memperbarui metadata dan membuktikan penghapusan dalam rentang terverifikasi.                                                 |
| `shared` | Pemakai transport yang telah dimulai; dapat mengisi riwayat lama yang belum dimuat tetapi tidak menghapus rekaman atau menimpa metadata yang dipertahankan. |
| `cached` | Respons tersimpan atau dipulihkan; batas sama dengan `shared`. Cache kosong bukan bukti riwayat server habis.                                               |

Pembacaan terbaru diurutkan menurut identitas publikasi/permintaan; hasil terbaru yang lebih lama tidak mengganti status yang lebih baru. Halaman riwayat eksplisit digabungkan menurut ID pesan. Hanya rekaman server yang menentukan kepenuhan halaman dan kursor; halaman penuh tidak membuktikan ketidakhadiran rekaman pada waktu tertua yang sama. Celah langsung diisi sebelum publikasi. Reaksi terkonfirmasi dan pembacaan server berbagi urutan per tampilan; metadata baru bertahan pada pembacaan lama. Proyeksi antrean memiliki urutan sendiri; respons usang tidak dapat menghidupkan ulang antrean atau menimpa rekaman terkonfirmasi. Tanda tangan sumber memungkinkan respons baru merekonsiliasi metadata meskipun muatan identik. Pembacaan tanpa perubahan memajukan urutan; rentang cakupan dikelompokkan terhadap pembacaan aktif dan dihapus saat tidak diperlukan.

Tampilan percakapan terikat ruang, akun, kunci, gaya, dan kontainer. Perenderan yang tidak cocok menghasilkan `{ obsolete: true }`; pemanggil pembukaan ruang, tindakan, dan pemuatan ulang berhenti sebelum pembacaan lanjutan, tanda terima baca, indikator mengetik, atau umpan balik galat. Rekonsiliasi DOM mempertahankan simpul teks yang tidak berubah, arah/offset pilihan, dan pemilihan lintas pesan saat pesan baru, reaksi, atau metadata pembaca masuk. Teks berubah mengikuti perilaku pemilihan asli. Halaman lama tetap dimuat; saat menggulir, posisi baris pertama yang terlihat dipertahankan, atau tampilan mengikuti pesan baru dekat bagian bawah. Reaksi terkonfirmasi atau antre tetap terlihat walaupun pemuatan ulang halaman gagal.

Rekonsiliasi DOM berbasis kunci membuang saudara usang sebelum memindahkan baris yang dipertahankan. Patch terarah membatalkan snapshot markup induk; perubahan kunci avatar pengirim membatalkan slot avatarnya saja. Identitas avatar tanda terima baca mencakup akun pembaca, nama pengguna, nama tampilan, dan kunci avatar. Kunci pembaca yang berubah atau dihapus memicu hidrasi ulang avatar terkait melalui perender Profil; avatar pembaca yang tidak berubah dan isi pesan terpilih tetap utuh. Di luar penambahan riwayat ke bagian awal dan mode mengikuti bagian bawah, kompensasi gulir mengukur offset baris terhadap viewport setelah patch DOM dan menyesuaikan selisihnya saja, termasuk penjangkaran browser. Perender percakapan penuh dan pemilih reaksi berbagi agregasi reaksi dan markup hover; kunci emoji ternormalisasi menggabungkan jumlah dan identitas pemberi reaksi tanpa mengubah rekaman reaksi masukan.

Perender memperlakukan masukan mirip HTML sebagai teks, mempertahankan Markdown yang didukung dan jeda baris, membungkus untai panjang, serta mempertahankan judul lengkap yang dapat diakses. Composer mengelola bilah samping ringkas dan gulir. Sinyal router membatasi Composer, pembaruan tampilan, dan registrasi tutorial.

## Keamanan

Isi pesan menggunakan kunci ruang 32 byte buatan server dan AES-GCM sisi klien (IV 12 byte; teks sandi heksadesimal mencakup tag autentikasi kecuali disimpan terpisah). Basis data menyimpan teks sandi dan IV langsung; kunci ruang, bukan isi pesan, dibungkus dengan kunci cakupan turunan `DATA_ENCRYPTION_KEY` menggunakan `social:messages:room:<id>`. Peristiwa netral berisi metadata JSON, bukan pesan pengguna terenkripsi.

Ini bukan enkripsi ujung ke ujung atau kerahasiaan ke depan: server dengan rahasia pembungkus dan basis data dapat mendekripsi isi. Keanggotaan, pengirim, waktu, dan panjang teks sandi terlihat oleh server. HTTPS melindungi transport; rahasia persisten diperlukan agar dapat dipulihkan setelah mulai ulang.

Kunci ruang biasa diserahkan melalui `chatroom:<roomId>:key`. Klaim diizinkan sampai anggota mengonfirmasi penyerahan; klaim berikutnya menghasilkan `409 room_key_already_delivered`. Pembukaan/validasi keyring mengatur dekripsi; pembatalan tidak memicu permintaan penyimpanan kedua. Pembukaan berhasil memperbarui pratinjau ruang dan percakapan.

Akses eksternal memerlukan header otorisasi, sumber terikat persis, dan tepat satu izin cocok dengan `subject` tidak kosong, `sourceType` serta `sourceId` cocok; `displayName` opsional. `operation` adalah `read` untuk riwayat dan kunci sementara serta `write` untuk pengiriman. Penyerahan kunci eksternal memakai `no-store` dan hanya memori; pengelolaan ruang, keanggotaan serta reaksi/indikator mengetik tetap memerlukan akun. Pesan eksternal baru menyimpan nama dari izin; penulis lama diperoleh melalui alur penulis. Izin hilang atau ambigu menolak akses. Penonaktifan Pesan menghapus permukaan otorisasi.

## Referensi

- [Rute HTTP](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/index.ts), [rute ruang](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/room/index.ts), [rute permintaan](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/requests/index.ts).
- [Tipe rekaman](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/types.ts) dan [skema](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/schema.ts).
- [Klien browser](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/client.js), [klien luring](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/offline-client.js), [penggabungan riwayat](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread/data.js), [rekonsiliasi DOM](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread/dom.js).
- Panduan `messages` cocok dengan `/messages` dan subjalur ruang untuk pengguna yang masuk. Langkah pemilih ringkas dan pengelolaan ruang memerlukan sasaran terlihat; lihat [definisi panduan](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/guides.js) dan [kontrak tutorial](/docs/tutorials).
