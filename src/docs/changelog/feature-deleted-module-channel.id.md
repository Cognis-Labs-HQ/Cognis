# Pemulihan Kanal Modul

**Cabang Fitur:** feature-deleted-module-channel

## Menjaga Konsistensi Katalog

Penyegaran katalog mengikat manifes dan aset ke satu commit agar penghapusan cabang setelah penggabungan tidak memisahkan modul dari terjemahannya. Daftar kanal harus menyediakan ID commit heksadesimal lengkap sepanjang 40 atau 64 karakter; ID singkat ditolak sebelum konten katalog dibaca.

## Memulihkan Pilihan Terhapus

Kanal yang dihapus beralih ke cabang bawaan saat ini. Pilihan yang masih tersedia dan asal versi terpasang tetap dipertahankan. Pengambilan yang tidak lengkap atau tidak valid mempertahankan katalog lengkap sebelumnya untuk dicoba lagi. Kegagalan akses repositori privat tetap terlihat ketika pembacaan cabang, rilis, atau manifes ditolak; konten tersimpan dan kanal yang dipilih tetap dipertahankan.

## Pertahankan pembaruan yang tersedia

Penyegaran katalog mengikuti halaman GitHub dan menggunakan kembali versi yang sudah diverifikasi untuk commit yang sama. Jika penyegaran gagal, pembaruan terakhir yang tersimpan tetap terlihat.

## Pertahankan tampilan dialog

Dialog dapat memakai CSS baru meskipun peramban tidak dapat menyimpannya. Respons yang tidak lengkap tidak mengganti gaya sebelumnya.

## Commit

- [1218f77](https://github.com/Cognis-Labs-HQ/Cognis/commit/1218f77880f555ba45174a29d375c3bee5825622)
- [d43df50](https://github.com/Cognis-Labs-HQ/Cognis/commit/d43df50371d28231e72fcdfa41ba26b6c4b3fedf)
- [a9b746c](https://github.com/Cognis-Labs-HQ/Cognis/commit/a9b746c2ce4a6d0d28ab9ce6a603d333d8d7a528)
- [83719cd](https://github.com/Cognis-Labs-HQ/Cognis/commit/83719cdff9d3e598d4a7f2069140ac43e71b4429)
- [b8c721a](https://github.com/Cognis-Labs-HQ/Cognis/commit/b8c721a134f27bd53fa43cd45cf375fba5b9c59e)
