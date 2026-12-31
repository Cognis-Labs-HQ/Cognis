# Referensi Teknis

Host tutorial menemukan panduan terikat halaman, meresolusikan target milik penyedia, dan menyimpan penyelesaian untuk akun terautentikasi.

## Antarmuka

Komponen memperoleh `ui:tutorials` melalui ctx peramban. Host memasang lewat installTutorials; tindakan memakai alur `ui:tutorial:*`. Page Composer menyumbang panduan halaman tanpa impor internal.

## Konfigurasi

Panduan mendeklarasikan ID pemilik/panduan/langkah stabil, terjemahan, halaman, target, dan highlightNext. Cabang opsional memakai targetAvailable serta sinyal pembukaan; panduan bahasa perlu pendaftaran.

## Perilaku

Popover yang terbuka menghentikan pemotongan oleh elemen induk di luarnya. Batas area pandang dan area gulir di dalam popover tetap berlaku.

Penemuan halaman menunggu status akun dan melewati panduan selesai. Pemutaran ulang tidak menghapus penyelesaian. Kembali dan Mulai Ulang mempertahankan contoh; pembatalan dan unmount membersihkan target. Penyelesaian diakui setelah tersimpan.

Langkah yang mendeklarasikan selektor `popup` mengizinkan dialog aktif yang cocok mempertahankan fokus selama target masih dimuat. Setelah target ditemukan, langkah mendelegasikan fokus di dalam dialog tersebut. Dialog yang tidak terkait membatalkan presentasi dan tidak mewarisi kepemilikan fokusnya.

## Keamanan

Visibilitas dan kondisi mengikuti peran serta akses. Kegagalan membaca penyelesaian adalah galat, bukan izin memutar otomatis; kemajuan disimpan per akun terautentikasi.

## Referensi

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
- [Interaksi papan ketik dialog modal W3C](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
