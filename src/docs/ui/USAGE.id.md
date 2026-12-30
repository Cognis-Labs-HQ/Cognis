# Penggunaan

Prosedur praktis untuk UI.

## Prasyarat

Masuk untuk menyimpan preferensi akun.

## Contoh

Ubah dan simpan preferensi, kunjungi halaman lain, lalu ubah ukuran dan buka bilah samping dengan chevron ganda.

### Penyuntingan preferensi lanjutan

Panel Lanjutan → Preferensi menampilkan dokumen preferensi antarmuka lengkap sebagai JSON setelah konfirmasi keamanan satu kali yang disimpan di profil pengguna pada server. Perubahan yang valid disimpan dan diterapkan melalui sistem preferensi biasa. Data pengakuan catatan rilis disimpan secara terpisah agar tidak memenuhi dokumen ini.

### Kontrol Administrasi

Di Administrasi → Komponen, label status, indikator kesehatan, dan sakelar daya menggunakan lebar sesuai isinya. Baris komponen yang sempit menempatkan nama di atas kontrol dan mempertahankan kontrol pembuka detail di sampingnya; kontrol dapat membungkus dalam lebar baris yang tersedia. Nama panjang, label status, dan detail versi tetap dapat dibaca.

### Menambahkan string baru

1. Tambahkan pasangan key/value ke setiap paket bahasa di `src/ui/languages/<locale>/strings.xml`, mulai dari `en`:

    ```xml
    <string name="ui.app.mypage.my_label">My label</string>
    ```

2. Gunakan key `ui.reuse.*` untuk label yang muncul di lebih dari satu halaman, dan `ui.app.<page>.*` untuk teks khusus halaman.

3. Ambil nilainya di JS dengan `i18n.translate()`:

    ```js
    const i18n = await createI18n();
    element.textContent = i18n.translate("ui.app.mypage.my_label");
    ```

4. Untuk template HTML statis, tambahkan atribut `data-i18n` dan panggil `applyStaticTranslations(i18n)` sekali setelah render:

    ```html
    <span data-i18n="ui.app.mypage.my_label"></span>
    ```

    ```js
    applyStaticTranslations(i18n, root);
    ```

    Gunakan `data-i18n-placeholder` untuk atribut `placeholder` dan `data-i18n-aria-label` untuk atribut `aria-label`.

## Hasil yang Diharapkan

Halaman bersama memakai preferensi dan menyesuaikan navigasi dengan lebar tersedia.

## Pemecahan Masalah

Pastikan penyimpanan diakui sebelum memuat ulang; font termuat dapat mengubah pembungkusan tanpa mengubah ukuran pilihan.
