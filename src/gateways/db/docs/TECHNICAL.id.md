# Referensi Teknis

Antarmuka publik dan aturan operasional Basis Data.

## Antarmuka

### Antarmuka DatabaseGateway

```ts
export interface DatabaseGateway {
    query<Row = Record<string, unknown>>(
        statement: string,
        params?: unknown[],
    ): Promise<QueryResult<Row>>;
    execute(
        statement: string,
        params?: unknown[],
    ): Promise<{ affectedRows: number }>;
    transaction<T>(callback: (db: DatabaseGateway) => Promise<T>): Promise<T>;
}
```

## Konfigurasi

| Variabel       | Default      | Keterangan                                                   |
| -------------- | ------------ | ------------------------------------------------------------ |
| `DB_TYPE`      | `postgresql` | Backend database: `postgresql` atau `mariadb`                |
| `DATABASE_URL` | —            | String koneksi; diperlukan untuk `postgresql` atau `mariadb` |

## Perilaku

### Gateway Database

Snapshot imbalan mempertahankan pemeriksaan revisi peserta dan memakai fragmen utama beserta engagement_participant_parts. Commit memeriksa serta menaikkan revisi dan mengganti semua fragmen dalam satu transaksi. Pembacaan menggabungkan data utama dan fragmen berurutan dalam satu pernyataan agar revisi dan muatan tidak berasal dari commit berbeda. Setiap fragmen paling besar 60.000 byte UTF-8. Kegagalan membatalkan revisi dan byte; penulis yang berbenturan menerima engagement_state_conflict. Pengujian menegakkan batas teks fisik, bukan menerima string tanpa batas.

### Ikhtisar

Gateway Database adalah satu-satunya titik akses untuk semua operasi database di Cognis. Gateway ini menyediakan antarmuka executor yang seragam yang menyembunyikan perbedaan antara PostgreSQL dan MariaDB. Gateway membaca `DB_TYPE` dari environment, membuat executor yang sesuai, menginisialisasi skema, dan berkontribusi executor dan helper dialek ke capability store.

### Tanggung Jawab

- Membaca `DB_TYPE` dan membuat instance `DatabaseExecutor` yang benar saat bootstrap.
- Menginisialisasi skema database dengan menjalankan skrip SQL dari direktori `sql/` adapter aktif.
- Berkontribusi `db:executor`, `db:type`, dan `db:dialect` ke capability store.
- Mengisi tabel `modules` dengan rekaman modul `cognis-core`.

### DatabaseDialectHelper

`DatabaseDialectHelper` yang dikontribusikan sebagai `db:dialect` menyediakan dua metode:

```ts
export interface DatabaseDialectHelper {
    upsert(
        table: string,
        keyCol: string,
        keyVal: unknown,
        extraData: Record<string, unknown>,
    ): Promise<void>;
    insertIgnore(table: string, data: Record<string, unknown>): Promise<void>;
}
```

| Path                           | Tujuan                                         |
| ------------------------------ | ---------------------------------------------- |
| `src/gateways/db/gateway.ts`   | Antarmuka `DatabaseGateway`                    |
| `src/gateways/db/executor.ts`  | `createDatabaseExecutor`                       |
| `src/gateways/db/init.ts`      | `initializeDatabaseSchema`                     |
| `src/gateways/db/bootstrap.ts` | Titik masuk bootstrap; `DatabaseDialectHelper` |

### Administrasi

Administrasi hanya menandai adapter yang dipilih oleh `DB_TYPE` sebagai aktif. Setiap adapter database dikunci karena statusnya dikelola oleh profil driver Docker Compose yang dipilih, bukan melalui tombol di aplikasi. Judul gateway database menampilkan kepemilikan ini melalui tooltip informasi.

### Imbalan Latihan Tersimpan

Gateway basis data menyediakan `engagement:store` untuk bukti imbalan peserta, penukaran booster, dan pembatalan. Perintah terstruktur memeriksa revisi secara atomik agar proses bersamaan tidak menimpa imbalan proses lain secara diam-diam. Mesin inti menerima penyimpanan ini melalui ctx tanpa mengimpor implementasi basis data.

Penghapusan akun menghapus snapshot peserta dan semua potongan lanjutan dalam satu transaksi. Kegagalan membatalkan seluruh penghapusan; baris peserta lain tidak berubah.

Inisialisasi skema membuat tabel yang dideklarasikan serta menambahkan kolom dan indeks yang belum ada. Kunci utama atau unik yang sudah ada tidak diganti. Kontrak penyimpanan terstruktur tidak menyediakan kolom teks besar: TEXT MariaDB dibatasi 65.535 byte, dan kunci gabungan multibita tunduk pada batas ukuran kunci InnoDB. Ukuran data dan perubahan skema Study harus diperiksa terhadap batas penyedia tersebut.

Registrasi kontrak adapter mengikuti [kontrak bootstrap gateway bersama](/docs/gateways).

### Batas eksekutor

Aplikasi menggunakan perintah terstruktur melalui `db:executor`. Eksekusi SQL mentah tetap berada dalam gateway basis data dan adaptornya. Transaksi mentah mempertahankan kemampuan ini untuk operasi skema; inisialisasi skema hanya memerlukan eksekusi mentah. Kolom opsional `renamedFrom` menyatakan kolom sumber yang sudah ada agar datanya tetap terpelihara.

## Keamanan

Executor adalah infrastruktur, bukan batas otorisasi pengguna. Pelaku harus diotorisasi sebelum perintah terstruktur; kredensial dan cadangan dikelola penerapan.

## Referensi

- [src/gateways/db/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/manifest.json)
- [src/gateways/db/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/bootstrap.ts)
- [src/gateways/db/gateway.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/gateway.ts)
