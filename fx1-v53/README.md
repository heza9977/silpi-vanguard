# SILPI FX1 V5.3 — eksperimen simulator

Semua perubahan ada di cabang `fx1/v53-simulator`. Controller utama di akar repositori tetap menjadi pembanding. Tidak ada publikasi ke Battle.Training, Vercel, atau pertandingan berperingkat melalui alur eksperimen ini.

## Cara membaca hasil

- `candidate.js` adalah satu kandidat utuh yang dibekukan sebelum uji. Konfigurasi dipilih dari keluarga peta yang terlihat di awal permainan. Tidak ada pemilihan kandidat berdasarkan hasil per pertandingan.
- Perubahan pada `candidate.js` di cabang ini memicu `fx1-independent.yml`. Kedua program diuji pada peta yang sama dengan 32 seed masing-masing untuk Nature, City, Bridge, dua posisi awal, dan empat lawan bawaan SDK S3. Total 768 pertandingan per program. Seri dihitung sebagai gagal menang.
- Target minimum 730 kemenangan dari 768 pertandingan. Persentase keseluruhan dan tiap medan dilaporkan terpisah. Angka 95% pada keseluruhan sampel tidak menjamin 95% di tiap medan, apalagi di liga atau melawan Top 5.
- `validate.py` memeriksa kelengkapan jadwal dan verifikasi replay. Kandidat dan pembanding harus menggunakan kumpulan peta dengan hash sama. Skrip menghentikan uji yang mengalami kesalahan atau penggantian susunan pemain otomatis. Job yang berwarna hijau berarti pemeriksaan teknis selesai. Baca `AUDIT` dan hasil `compare` untuk status target.
- SDK diunduh dari alamat resmi dan kedua berkas diperiksa dengan SHA-256. Satu-satunya perubahan pada CLI adalah posisi awal urutan seed. Setiap nomor run baru memakai rentang berbeda. Pengulangan run yang sama tidak menghasilkan sampel independen.
- Log dan sumber yang diuji tersedia dalam artefak validasi selama 30 hari. Bandingkan dengan V6 pada commit yang sama sebelum menilai kelayakan. Perlu persetujuan terpisah sebelum perubahan produksi.

## Riwayat eksperimen

Setiap baris mengacu pada peta pengembangan, sehingga angka dari baris berbeda tidak dapat dibandingkan langsung. `fx1-screen.yml` dipakai ulang dan versi lengkap tiap uji tersimpan pada commit terkait. Nama controller selain `candidate.js` di folder ini merupakan templat eksperimen.

| Uji | Pertandingan per kandidat | Fokus |
| --- | ---: | --- |
| [wave1](https://github.com/heza9977/silpi-vanguard/actions/runs/49941557646) | 240 | Pembagian tujuan dan waktu mulai |
| [wave2](https://github.com/heza9977/silpi-vanguard/actions/runs/49942121854) | 240 | Prioritas poin dan biaya perjalanan |
| [wave3](https://github.com/heza9977/silpi-vanguard/actions/runs/49942343134) | 288 | Pembagian peran |
| [wave4](https://github.com/heza9977/silpi-vanguard/actions/runs/49942652675) | 240 | Perubahan tujuan saat tertinggal |
| [screen](https://github.com/heza9977/silpi-vanguard/actions/runs/49942879574) | 240 | Rute diagonal dan pemeriksaan belokan |
| [zone](https://github.com/heza9977/silpi-vanguard/actions/runs/49943115309) | 128 | Peta Bridge dan jarak tempuh |
| [panel](https://github.com/heza9977/silpi-vanguard/actions/runs/49943285647) | 384 | Pemilihan parameter menurut peta dan pembanding V6 |
| [polish](https://github.com/heza9977/silpi-vanguard/actions/runs/49943570045) | 224 | Radius dan waktu tiba pada City serta Bridge |
| [trial](https://github.com/heza9977/silpi-vanguard/actions/runs/49943899519) | 288 | Rute ke area poin terdekat |
| [circuit](https://github.com/heza9977/silpi-vanguard/actions/runs/49944277087) | 240 | Pergerakan di dalam lingkaran poin |

## Validasi independen pertama

[Run 49943779480](https://github.com/heza9977/silpi-vanguard/actions/runs/49943779480) memakai [commit ddfb5e53](https://github.com/heza9977/silpi-vanguard/commit/ddfb5e536c24278f0bbdfb2bc6acc05b80fe884d). Kedua program melewati pemeriksaan replay. FX1 V5.3A belum lulus ambang 730.

| Program | Nature | City | Bridge | Total |
| --- | ---: | ---: | ---: | ---: |
| FX1 V5.3A | 242/256 | 226/256 | 211/256 | 679/768 |
| V6 | 212/256 | 184/256 | 183/256 | 579/768 |

Dari 89 pertandingan tanpa kemenangan, 45 terjadi di Bridge. Di peta tersebut 22 kekalahan melawan Hunter berakhir dengan kode `eliminated` dan 12 kekalahan melawan Holder berkode `hill_locked`. Kode akhir belum menjelaskan penyebabnya. Periksa durasi kemacetan dan perubahan skor saat menentukan rute selanjutnya.

Selisih antara hasil pengembangan dan validasi mengingatkan bahwa perubahan yang terlihat bagus pada peta terbatas bisa gagal saat diuji pada peta lain. Jangan memakai ulang seed validasi untuk memilih konfigurasi. Simpan controller beserta riwayat hasil gagal. Setiap iterasi baru harus mencerminkan hipotesis yang bisa diuji.
