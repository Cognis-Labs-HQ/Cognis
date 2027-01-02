# Lebar Kisi Composer yang Stabil

**Feature Branch:** maintenance-685-grid-width

## Ukuran ruang kerja berbingkai

Ruang kerja berbingkai tingkat teratas mempertahankan lebar relatif terhadap viewport ketika margin luar yang ada dapat menampung bilah gulir dokumen klasik. Pada lebar sempit, ruang kerja selebar kontainer menyerap kehilangan lebar dokumen aktual melalui padding horizontal yang ada, dibatasi oleh nol dan inset area aman. Lebar kontainer yang tersedia tetap membatasinya. Shell tertanam mempertahankan rasio lebar lokal; dokumen menggunakan bilah gulir otomatis tanpa ruang cadangan. Profil kisi utama dan bersarang yang tersimpan serta lebar kartu tetap stabil ketika hanya luapan dokumen berubah. Perubahan ukuran viewport atau kontainer bersarang yang nyata dapat memilih profil tersimpan lain.
