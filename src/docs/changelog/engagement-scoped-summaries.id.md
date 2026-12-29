# Papan peringkat bersama dan hadiah modul

**Cabang Fitur:** engagement-scoped-summaries

## Pisahkan peringkat dan hadiah tiap penyedia

Modul eksternal memakai kapabilitas sesuai penyedia. Host menetapkan ID penyedia, memberi awalan pada ID bukti dan lencana, lalu mengembalikan bukti tersimpan lewat `engagement:recordActivity`. Modul membaca XP dan penghargaan aktifnya lewat `engagement:ledger.summary(participantId)`. Daftarkan definisi saat modul dimulai. Penghapusan modul melepaskan definisi tanpa menghapus penghargaan yang diraih.

`engagement:leaderboards` membuat layanan peringkat terpisah dengan sumber bukti, pemeriksaan akses, label dan penyimpanan. Study menyediakan aktivitas latihan dan izin kelas serta memulihkan data study_leaderboard_state termasuk arsip musim.

## Sematkan lencana dan verifikasi tamu

Prosedur praktis untuk Profil dan Kiriman. Pilih hingga tiga lencana yang sudah diperoleh di Edit Profil. Hanya orang yang dapat melihat profil lengkapmu yang dapat melihat pilihanmu.

Untuk sumber daya interaktif, panggil `share:liveGuest(request, target)` dengan resourceType, resourceId dan requiredCapability. Simpan subject dan matches di server. Periksa keanggotaan setiap kali ada tindakan lalu hapus pemeriksa saat peserta keluar. Pencabutan undangan menolak peserta baru dan peserta lama tetap memerlukan kredensial yang sah.

## Lindungi bukti papan peringkat saat bermain bersamaan

Pengiriman bersamaan tidak dapat menghitung bukti yang sama dua kali untuk definisi dan kriteria yang sama. Kegagalan menyimpan pembatalan mempertahankan peringkat terkonfirmasi hingga percobaan ulang berhasil.

## Pertahankan sesi langsung saat koneksi terputus singkat

Host dapat menangguhkan halaman langsung terdaftar tanpa membuang sesinya. Konten tersembunyi dan tidak dapat dioperasikan hingga pemulihan selesai; navigasi dan akses offline tetap sama.

## Terima peserta yang masuk tanpa mengubahnya menjadi tamu

Peserta yang masuk tetap menggunakan akunnya, termasuk melalui tautan langsung publik. Bagikan memeriksa izin masuk terikat akun yang berumur singkat; pengunjung anonim tetap memakai kredensial tamu terbatas.

## Hapus imbalan saat akun dihapus

Penghapusan akun yang dikonfirmasi menghapus catatan engagement milik host dan imbalan dalam memori. Akun pengganti tidak mewarisi XP, penghargaan, atau booster yang telah dihapus. Penghapusan menunggu penulisan aktif dan menghapus potongan snapshot secara atomik.

## Laporkan hasil pembaruan undangan yang sebenarnya

Rute pembaruan Bagikan membaca hasil penyimpanan kanonis meskipun hook validasi sumber daya opsional dijalankan terlebih dahulu tanpa hasil. Perubahan label, kedaluwarsa, dan izin yang berhasil mengembalikan token yang diperbarui, bukan kesalahan 404 yang keliru.

## Pertahankan kursi tamu yang sah setelah tautan kedaluwarsa

Perender langsung dapat mendeklarasikan `page.liveGuestAdmission: true` jika sumber daya mengelola otorisasi kursi selanjutnya melalui `share:liveGuest`. Peramban mengabaikan status tautan 401, 403, dan 404 serta pemberitahuan pencabutan tautan untuk tamu tersebut. Penutupan sesi 410 tetap berlaku. Sumber daya harus memverifikasi keanggotaan aktif dan kredensial terkini pada setiap tindakan serta menangani penutupan kursi; berbagi statis dan perender langsung lain mempertahankan pemantauan tautan biasa.

## Konten latihan terotorisasi

Penyedia bahasa server dapat memanggil `study:library:provider.readPracticeContent(actor, schemaId)` dengan ID akun dan peran terverifikasi. Hasil hanya berisi entri dari lokasi global, pribadi, dan kelas yang dapat dibaca untuk skema tersebut, termasuk definisi tersembunyi yang dirujuk, beserta bentuk kanonis yang dihasilkan menurut ID entri. Pustaka memeriksa ulang lokasi sebelum mengembalikan hasil, menolak pembacaan lama setelah dinonaktifkan dan diaktifkan kembali, dan tidak memberikan keanggotaan kelas. Jangan terbitkan entri pribadi dalam katalog global atau ruang bersama. Pembacaan berjalan melalui `study:library:practiceContent`.

Gunakan `resolvePracticeForms(schemaId, records)` dari penyedia yang sama untuk menyelesaikan bentuk kartu dasar bawaan dengan skema terdaftar tanpa membaca data akun. Paket permainan publik juga menggunakan jalur transformasi kanonis.

## Komit

- [a2462d5](https://github.com/Cognis-Labs-HQ/Cognis/commit/a2462d577f5f69abb882b8a91df541d30e67201a)
- [7a4ced5](https://github.com/Cognis-Labs-HQ/Cognis/commit/7a4ced5c800ca16c5ce8c33cfaa17d533a710b08)
- [bb00c46](https://github.com/Cognis-Labs-HQ/Cognis/commit/bb00c468737c86e0d9223f861d35b402329f93a8)
- [17db918](https://github.com/Cognis-Labs-HQ/Cognis/commit/17db91892c2ed5df8c68ecae5d097882f092988c)
- [1dd6a86](https://github.com/Cognis-Labs-HQ/Cognis/commit/1dd6a8676c0c1c9a7223d8670b64546972a28a9f)
- [8cd3790](https://github.com/Cognis-Labs-HQ/Cognis/commit/8cd37907e26f42ff8fa36ed893dfb80d641cff26)
- [320d99d](https://github.com/Cognis-Labs-HQ/Cognis/commit/320d99d1e176074c43e1246757abc3b4c75537ae)
- [253e031](https://github.com/Cognis-Labs-HQ/Cognis/commit/253e03183bd22576e243368da1b0cba5bed6681a)
