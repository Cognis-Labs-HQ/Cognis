# Akses Papan Ketik Dialog

**Cabang Fitur:** feature-popup-keyboard

## Navigasi Papan Ketik Dialog

Setiap dialog memiliki judul aksesibel tersendiri, termasuk konfirmasi perubahan yang belum disimpan dan dialog beberapa halaman. Tab dan Shift+Tab tetap berada di dalam dialog aktif. Mempertahankan draf mengembalikan fokus ke editor; menutup dialog terakhir mengembalikan fokus ke kontrol pembukanya yang masih tersedia, atau ke halaman jika kontrol tersebut sudah hilang. Dialog kosong mempertahankan fokus hingga kontrol tersedia. Pembatalan saat navigasi melepaskan fokus dialog tanpa mengembalikannya ke halaman lama. Animasi penutupan tidak mempertahankan kendali papan ketik. Kontrol bersama ini juga berlaku untuk dialog yang dibuka dari tutorial terpandu.

Pencarian global menerima fokus papan ketik saat dibuka dengan Ctrl+F atau Cmd+F di atas dialog. Escape menutup pencarian dan mengembalikan fokus ke kontrol sebelumnya.

## Fokus Tutorial Terbatas

Kapabilitas tambahan `ui:popupFocus` mengoordinasikan pemilik dialog melalui `register(overlay, handlers)`, `delegate(overlay, { signal, surfaces, contains, focus, onRevoke })`, dan `restore(overlay, preferred)`. Registrasi dilakukan oleh perender dialog. Tutorial hanya mendelegasikan dialog aktif yang diterima secara eksplisit oleh langkah saat ini. Delegasi menyediakan target dan kontrol yang diizinkan, permukaan yang masih terhubung pada dokumen yang sama, serta fungsi fokus. Sinyal pembatalan wajib, penghapusan permukaan, atau penutupan dialog mencabut delegasi. Dialog yang lebih baru tetap memiliki fokus eksklusif, termasuk sebelum animasi pembukaan. Menutup atau mengulang tutorial memulihkan kendali papan ketik biasa tanpa membuka kembali halaman yang telah ditutup. Opsi `openPopup` tidak berubah.

Fungsi `onRevoke` yang wajib menghapus penangan kejadian delegasi secara sinkron sebelum fokus dikembalikan. Dialog yang ditentukan oleh langkah tutorial menerima fokus saat dibuka. Jika tindakan terpandu menutup dialog, tutorial berlanjut ke langkah berikutnya kecuali langkah saat ini dibatalkan.

Fungsi delegasi bersifat sinkron, dan `contains` harus mengembalikan nilai boolean. Galat, nilai predikat yang tidak valid, hasil asinkron, atau upaya fokus rekursif mencabut delegasi, mencatat metadata diagnostik yang aman, dan memulihkan penanganan fokus biasa. Kegagalan fungsi maupun pencatatan tidak boleh menghambat penutupan dialog atau membiarkan hasilnya tertunda.

## Komit

- [4fff1ed](https://github.com/Cognis-Labs-HQ/Cognis/commit/4fff1ed5620f6cd3ca53799bbd0115032a1901b0)
- [be84854](https://github.com/Cognis-Labs-HQ/Cognis/commit/be848544b9653d6f7ccf80cee57a2b151a5eb1ed)
- [6af1b17](https://github.com/Cognis-Labs-HQ/Cognis/commit/6af1b1794f5a2bd89468926ade8a8926252d01c6)
- [56a7662](https://github.com/Cognis-Labs-HQ/Cognis/commit/56a766206422bc064fa1a186b051c8888ae3b357)
