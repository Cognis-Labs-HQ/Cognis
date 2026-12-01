# Pemeriksaan log galat yang ditulis langsung

**Cabang Fitur:** fix-diagnostic-event-review

## Periksa log galat baru di pull request

Pemeriksaan otomatis menandai pesan log galat dan fatal baru yang memuat teks yang ditulis langsung. Gunakan ID peristiwa yang stabil dan metadata terstruktur untuk diagnosis.

## Tangani cakupan leksikal dan riwayat Git yang tidak tersedia

Pemeriksaan mencari pesan dan alias pencatat log dalam cakupan penggunaannya. Jika Git atau riwayat checkout tidak tersedia, CI melaporkan bahwa perbandingan dilewati dan melanjutkan build.

## Periksa pesan bersyarat yang disimpan dalam konstanta

Pemeriksaan diagnostik memeriksa kedua cabang pesan galat bersyarat yang dirujuk melalui konstanta.

## Periksa lebih banyak bentuk pesan galat

Pemeriksaan mencakup nilai cadangan logis, asersi TypeScript, dan teks tambahan yang dikeluarkan gateway pencatatan log peramban.

## Kenali pencarian pencatat log dari host

Pemeriksaan mengikuti pencarian kapabilitas log milik host dan menerima pesan runtime yang hanya menambahkan tanda baca atau spasi.

## Periksa pesan bertingkat dan entri log peramban

Pemeriksaan mengikuti cabang pesan di dalam templat dan penggabungan teks serta memeriksa teks yang ditulis langsung dalam entri diagnostik terstruktur dari peramban.

## Komit

- [4727a7f](https://github.com/Cognis-Labs-HQ/Cognis/commit/4727a7fdb8d91ef82c1985f3d35efa4ecd698d00)
- [bf02cf4](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf02cf49f252219217ca4d6cba101ea3cf898e18)
- [d003cd5](https://github.com/Cognis-Labs-HQ/Cognis/commit/d003cd5b17425b39c2317fb5839010bd8f035cb8)
- [b0e4dd0](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0e4dd01ef104f5f3e8193000e31c4d6d73d3fa2)
- [c95fd74](https://github.com/Cognis-Labs-HQ/Cognis/commit/c95fd74545e11494edd322b0c01bd0a6e3ec0281)
- [34758fd](https://github.com/Cognis-Labs-HQ/Cognis/commit/34758fd22934c42c810e765a8669cfcc7a798892)
- [ec34b3f](https://github.com/Cognis-Labs-HQ/Cognis/commit/ec34b3f0e86a5d0017aef193c44411442f8d9e1b)
