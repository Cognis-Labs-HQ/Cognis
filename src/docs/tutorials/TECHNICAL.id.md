# Referensi Teknis

Host tutorial menemukan panduan terikat halaman, meresolusikan target milik penyedia, dan menyimpan penyelesaian untuk akun terautentikasi.

## Antarmuka

Komponen memperoleh `ui:tutorials` melalui ctx peramban. Host memasang lewat installTutorials; tindakan memakai alur `ui:tutorial:*`. Page Composer menyumbang panduan halaman tanpa impor internal.

### Registrasi penyedia

Versi 1 memerlukan cakupan pemilik dan sinyal siklus hidup. Pemilik menyediakan katalog terjemahan, mendaftarkan sasaran semantik dan panduan, lalu melepaskan registrasi saat dihentikan. Registrasi menyelesaikan terjemahan sebelum panduan dipublikasikan.

```ts
export async function mountProvider(ctx) {
    const tutorials = ctx.capabilities.get("ui:tutorials");
    if (tutorials?.version !== 1)
        throw new Error("tutorial_contract_unavailable");
    const owner = tutorials.owner("module.example", {
        signal: ctx.signal,
        stringsBaseUrls: ["/static/modules/example/languages"],
    });
    try {
        const target = await owner.target("primary", {
            root: () => document.querySelector(".example-panel"),
            resolve: () =>
                document.querySelector(".example-panel [data-example-primary]"),
        });
        const play = await owner.register({
            version: 1,
            page: "/example",
            id: "introduction",
            titleKey: "module.example.tutorial.title",
            steps: [
                {
                    id: "primary",
                    highlightNext: false,
                    target: target.id,
                    titleKey: "module.example.tutorial.primary.title",
                    bodyKey: "module.example.tutorial.primary.body",
                    effects: { callout: true, arrow: true, spotlight: true },
                    interaction: "target",
                    advance: { event: "click" },
                },
            ],
        });
        ctx.capabilities.contribute("example:tutorial", play);
        return owner.dispose;
    } catch (error) {
        owner.dispose();
        throw error;
    }
}
```

## Konfigurasi

Panduan mendeklarasikan ID pemilik/panduan/langkah stabil, terjemahan, halaman, target, dan highlightNext. Cabang opsional memakai targetAvailable serta sinyal pembukaan; panduan bahasa perlu pendaftaran.

## Perilaku

Popover yang terbuka menghentikan pemotongan oleh elemen induk di luarnya. Batas area pandang dan area gulir di dalam popover tetap berlaku.

Penemuan halaman menunggu status akun dan melewati panduan selesai. Pemutaran ulang tidak menghapus penyelesaian. Kembali dan Mulai Ulang mempertahankan contoh; pembatalan dan unmount membersihkan target. Penyelesaian diakui setelah tersimpan.

Tindakan pembukaan mengikat cabang panduan sebelum pemicu dan mempertahankan masa hidupnya selama persiapan asinkron. Pembatalan sebelum pembukaan pertama mencegah inisialisasi khusus. Pembatalan cabang meminta penutupan terlindungi; jika editor dipertahankan, perubahan halaman berikutnya tetap memanggil `onOpen`. Pengakhiran masa hidup pemilik halaman atau akun berbeda dan menutup popup miliknya. Konfirmasi bertingkat mempertahankan identitasnya sendiri; pencocokan editor pengaturan administrasi memakai identitas gateway dan adapter yang diterbitkan wrapper. Pembukaan yang selesai melepaskan listener pembatalan; pelepasan lama tidak dapat membatalkan pembukaan yang lebih baru. `targetScope` adalah selektor CSS milik halaman dan tidak dapat digabungkan dengan `portal`; langkah terkait mempertahankan contoh terpilih hingga pemutaran ulang. Klik yang mencegah tindakan bawaan hanya melanjutkan panduan bila diterima secara eksplisit oleh `advance.accept`.

## Keamanan

Visibilitas dan kondisi mengikuti peran serta akses. Kegagalan membaca penyelesaian adalah galat, bukan izin memutar otomatis; kemajuan disimpan per akun terautentikasi.

## Referensi

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
