# Pemulihan login TFA

**Cabang Fitur:** feature-tfa-recovery

## Kode pemulihan dan administrator

Permintaan login menampilkan kode pemulihan yang belum dipakai dan Admin Code sekali pakai yang valid ketika TFA diperlukan. Adaptor opsional menerbitkan kode sekali pakai terkait instans akun selama 24 jam. Kegagalan transport faktor tunggal yang terkonfirmasi hanya boleh menyelesaikan login primer terikat jika tidak ada metode alternatif; verifikasi salah, pembatalan, pekerjaan usang dan kebijakan hilang tetap ditolak.

## Komit

- [cde5ac4](https://github.com/Cognis-Labs-HQ/Cognis/commit/cde5ac4c306db1e375401eb11a7b7e4723abb503)
- [71cc113](https://github.com/Cognis-Labs-HQ/Cognis/commit/71cc113d546d6dc45a00c0688b0213404e2109f7)
