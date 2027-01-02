# Lebar Kisi Composer yang Stabil

**Feature Branch:** maintenance-685-grid-width

## Ukuran ruang kerja berbingkai

Shell mengukur viewport tata letak saat pemasangan dan perubahan ukuran. Kunci gulir popup sementara tidak mengubah lebar desain. Ruang kerja berbingkai tingkat teratas mempertahankan lebar relatif terhadap viewport ketika margin luar yang ada dapat menampung bilah gulir dokumen klasik. Pada lebar sempit, ruang kerja selebar kontainer menyerap kehilangan lebar dokumen aktual melalui padding horizontal yang ada, dibatasi oleh nol dan inset area aman. Lebar kontainer yang tersedia tetap membatasinya. Shell tertanam mempertahankan rasio lebar lokal; dokumen menggunakan bilah gulir otomatis tanpa ruang cadangan. Profil kisi utama dan bersarang yang tersimpan serta lebar kartu tetap stabil ketika hanya luapan dokumen berubah. Perubahan ukuran viewport atau kontainer bersarang yang nyata dapat memilih profil tersimpan lain.

## Komit

- [44b59e7](https://github.com/Cognis-Labs-HQ/Cognis/commit/44b59e7b7a275b15cc07f5f6f8ac801caaccf477)
- [d7e8c59](https://github.com/Cognis-Labs-HQ/Cognis/commit/d7e8c594628d25bf0993b3248d600a2d9ed375b2)
- [e09a106](https://github.com/Cognis-Labs-HQ/Cognis/commit/e09a106d0fdbfed2892bcc299d7a1511c6564042)
- [98b843a](https://github.com/Cognis-Labs-HQ/Cognis/commit/98b843a0a95bef50b6240262690d78cc6b160889)
