# SILPI VANGUARD FX1
## Adaptive Combat Intelligence — Roadmap & Dokumentasi

**Status:** Perencanaan / belum diimplementasikan  
**Baseline:** Controller yang saat ini tersimpan pada branch `main`  
**Branch dokumentasi:** `fx1/documentation-roadmap`  
**Target kompetitif:** Masuk 100 besar leaderboard Battle.Training

> FX1 adalah jalur pengembangan eksperimen baru. Baseline yang ada harus tetap utuh dan dapat dijalankan sebagai pembanding. Dokumen ini tidak menyatakan bahwa FX1 sudah dibuat, diuji, diunggah, atau memperoleh rating.

## 1. Tujuan

Mengembangkan controller yang lebih adaptif dan konsisten melalui pengamatan replay, pengujian lokal yang dapat diulang, perbandingan versi yang adil, serta validasi bertahap sebelum ranked deployment.

Prinsip:
- Berbasis bukti replay dan hasil simulasi, bukan dugaan.
- Tidak menyalin kode proprietary atau mengeksploitasi bug platform.
- Tidak mengubah baseline secara langsung.
- Tidak mengirim perubahan, push ke `main`, atau deploy ranked tanpa persetujuan pemilik.
- Menjaga API key, token, dan kredensial di luar repository.

## 2. Fakta baseline yang terdokumentasi

Berdasarkan README, controller saat ini adalah controller JavaScript untuk arena Armor. Strategi yang tercatat mencakup:
- Draft unit APC, MBT, dan missile.
- APC diarahkan ke objektif flank; MBT memperebutkan objektif tengah bila tersedia.
- Missile carrier mendukung dari belakang dan mempertahankan target lock.
- Navigasi memakai terrain distance field empat arah.
- Combat mencakup lead untuk target bergerak dan pemeriksaan amunisi.

README mencatat weighted expected local win rate **74.55%** melawan empat house styles pada pengujian yang dijelaskan di `TEST-RESULTS.md`. Nilai tersebut adalah hasil simulator lokal, bukan ranked win rate atau rating leaderboard. Catatan repository menyebut controller v1; label V6 perlu diverifikasi sebagai versi internal/eksperimen sebelum dijadikan baseline teknis resmi.

## 3. Sasaran FX1

1. **Tactical intelligence:** memilih objektif berdasarkan jarak, nilai, ancaman, dan keadaan pertandingan.
2. **Adaptive squad roles:** mengevaluasi tugas unit dan menghindari unit menganggur atau bertumpuk pada jalur yang sama.
3. **Combat prediction:** meningkatkan pemilihan target, lead, jarak aman, line-of-fire, dan disiplin amunisi.
4. **Enemy-behavior response:** menyesuaikan keputusan hanya dari informasi yang memang tersedia bagi controller dalam aturan arena.
5. **Reliability:** mempertahankan zero refused orders, zero tick errors, zero aborted matches, serta batas runtime yang aman.

## 4. Rencana benchmark replay Top 1–3

Untuk setiap replay yang tersedia secara sah:
- Simpan match ID, tanggal, map/family, sisi, versi bot, dan sumber replay.
- Ekstrak timeline per tick: posisi unit, objektif, kontak yang terlihat, perintah, tembakan, damage, eliminasi, dan skor jika tersedia.
- Tandai keputusan penting: pembukaan, rotasi objektif, kontak pertama, pergantian target, mundur/bertahan, dan akhir pertandingan.
- Bandingkan keputusan yang teramati dengan keputusan controller baseline pada situasi yang setara.
- Catat batas observasi. Jangan menyimpulkan model AI atau algoritma internal hanya dari label agent/model atau satu replay.

Hasil analisis harus memisahkan **fakta replay**, **interpretasi**, dan **hipotesis untuk diuji**. Replay publik tidak menjamin seluruh source code atau keadaan internal bot lawan dapat diketahui.

## 5. Matriks eksperimen FX1

Buat kandidat terpisah dan ubah satu kelompok strategi pada satu waktu:

| Kandidat | Fokus eksperimen | Pertanyaan evaluasi |
|---|---|---|
| FX1-A | Objective selection | Apakah kontrol objektif dan skor membaik? |
| FX1-B | Squad role coordination | Apakah unit saling mendukung tanpa crowding? |
| FX1-C | Target selection & combat prediction | Apakah damage efektif dan survival membaik? |
| FX1-D | Adaptive response | Apakah hasil membaik melawan beberapa gaya lawan? |
| FX1-E | Integrated candidate | Apakah kombinasi peningkatan tetap stabil? |

Nama kandidat di atas adalah rencana, bukan implementasi yang sudah tersedia.

## 6. Protokol pengujian

1. Pertahankan baseline dan catat commit SHA.
2. Gunakan simulator resmi dan ruleset yang sesuai dengan kompetisi aktif.
3. Uji map family sesuai distribusi resmi; catat distribusi dan versi ruleset.
4. Gunakan seed yang sama untuk baseline dan kandidat.
5. Uji kedua sisi/starting side.
6. Gunakan beberapa gaya lawan (misalnya brawler, holder, random, hunter) dan replay/benchmark tambahan yang legal.
7. Jalankan jumlah pertandingan yang memadai; laporkan jumlah sampel dan ketidakpastian, bukan win rate saja.
8. Verifikasi replay, refused orders, tick errors, aborts, timeout, dan runtime.
9. Jalankan regression suite sebelum menerima kandidat.
10. Uji scrimmage/non-ranked sebelum mempertimbangkan ranked.

### Metrik wajib

- Win / loss / draw dan win rate dengan jumlah game.
- Hasil per map family, sisi, dan gaya lawan.
- Objective control / score contribution bila tersedia.
- Damage dealt/received, eliminations, survival, ammunition efficiency bila tersedia.
- Refused orders, tick errors, aborted matches, timeout.
- Runtime p50/p95/p99/max dan batas CPU/memory yang tersedia.
- Replay verification rate.
- Commit SHA, controller version, simulator version, ruleset, seed list, dan tanggal pengujian.

## 7. Aturan keputusan kandidat

Kandidat tidak boleh dipilih hanya karena satu hasil tinggi. Kandidat FX1 layak maju jika:
- Mengungguli baseline pada metrik sasaran dengan sampel yang memadai.
- Tidak mengalami regresi serius pada map family atau sisi tertentu.
- Tidak menambah error, refused orders, aborts, atau timeout.
- Runtime tetap berada dalam batas platform.
- Hasil dapat direproduksi dari commit dan seed yang dicatat.

Jika hasil tidak meyakinkan, pertahankan baseline dan lakukan eksperimen lanjutan.

## 8. Alur pengembangan dan persetujuan

`Replay / benchmark data` → `Analysis report` → `Proposed change` → `Owner approval` → `FX1 branch` → `Local simulation` → `Regression review` → `Scrimmage` → `Owner approval` → `Ranked release`

- GitHub adalah jalur pengembangan utama.
- Codex hanya digunakan bila diminta oleh pemilik.
- DOT Silpi memantau repository, deployment, dan statistik yang tersedia serta menyampaikan laporan berkala jika automasi monitoring telah dikonfigurasi dan aktif.
- ChatGPT menganalisis laporan DOT dan menyiapkan rekomendasi.
- Vercel digunakan untuk dashboard/monitoring bila diperlukan; deployment harus disetujui.
- Tidak ada perubahan kode, push ke branch utama, atau deployment ranked tanpa persetujuan pemilik.

## 9. Definition of Done

FX1 dinyatakan siap untuk dipertimbangkan masuk ranked hanya jika:
- Perubahan dan tujuan eksperimen terdokumentasi.
- Automated/local tests lulus.
- Benchmark baseline vs FX1 dapat direproduksi.
- Replay dan metrik wajib tervalidasi.
- Tidak ada regression blocker atau pelanggaran runtime.
- Review dan persetujuan pemilik telah diberikan.

## 10. Catatan status

Dokumen ini adalah roadmap awal. Belum ada klaim bahwa:
- Replay Top 1–3 telah dianalisis frame-by-frame.
- Kode FX1 telah diimplementasikan.
- FX1 telah lolos simulator atau scrimmage.
- FX1 telah di-deploy atau memperoleh peringkat.
- Monitoring DOT per jam telah aktif dan terverifikasi.

## Referensi repository

- `README.md`
- `controller.js`
- `TEST-RESULTS.md`
- [Repository](https://github.com/heza9977/silpi-vanguard)
- [Battle.Training](https://battle.training/)
