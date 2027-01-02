# Referensi Teknis

Kapabilitas frasa sandi sinkron memilih kata independen dengan keacakan kriptografis serta memvalidasi jumlah kata dan format.

## Antarmuka

reuse:generatePassphrase adalah kapabilitas ctx sinkron yang memberi string. Jumlah atau panjang invalid memicu RangeError; tipe atau kapitalisasi invalid memicu TypeError.

### Sumber dan contoh integrasi

Integrator memperoleh generator melalui registri kapabilitas terbatas. Penyimpanan dan otorisasi merupakan tanggung jawab konsumen, bukan generator.

```js
const generatePassphrase = ctx.capabilities.require("reuse:generatePassphrase");
const passphrase = generatePassphrase({
    words: 6,
    separator: "-",
    capitalization: "titlecase",
});
```

## Konfigurasi

words harus bilangan bulat aman 1 sampai 128. separator baku berupa tanda hubung, maksimum enam belas karakter. capitalization menerima lowercase, uppercase, atau titlecase.

## Perilaku

### Utilitas Frasa Sandi

Runtime API menyediakan `reuse:generatePassphrase` melalui `ctx` agar modul seperti Jitsi Meet dapat menghasilkan rahasia yang mudah dibaca tanpa mengimpor internal API.

## Keamanan

Setiap kata dipilih dengan Node crypto.randomInt. Pembuatan tidak menyimpan atau mengotorisasi rahasia; pemanggil melindunginya dan tidak mencatat hasil.

## Referensi

- [src/api/reuse/passphrase.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/passphrase.ts)
