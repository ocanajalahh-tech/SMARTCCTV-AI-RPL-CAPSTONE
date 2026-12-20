Capstone Project 2026 – Universitas Trisakti

SMARTCCTV AI adalah sistem pemantauan keselamatan maritim berbasis web yang mengintegrasikan CCTV, deteksi APD, deteksi kapal, pengolahan Daily Check Up (DCU), dan pemantauan cuaca.

Repository ini berisi lampiran source code proyek Capstone SMARTCCTV AI untuk keperluan akademik.


1. Fitur Sistem

- Login: autentikasi dan pengaturan akses pengguna.
- Live View: pemantauan CCTV secara langsung.
- Deteksi APD: identifikasi penggunaan helm dan wearpack menggunakan YOLO.
- Deteksi Kapal: identifikasi kapal pada area pemantauan menggunakan YOLO.
- DCU: ekstraksi dan verifikasi data pemeriksaan kesehatan harian menggunakan OCR.
- Monitoring Cuaca: penyajian informasi cuaca untuk mendukung pemantauan maritim.
- Laporan: peninjauan hasil deteksi APD, kapal, dan data DCU.


2. Cara Kerja Sistem

1. Pengguna masuk melalui halaman login.
2. Pengguna mengakses dashboard dan memilih fitur pemantauan.
3. CCTV menampilkan kondisi area pemantauan secara langsung.
4. Modul kecerdasan buatan memproses gambar untuk mendeteksi APD dan kapal.
5. Modul OCR membantu membaca formulir DCU dan menyajikan hasil ekstraksi untuk diverifikasi.
6. Pengguna meninjau laporan dan informasi cuaca melalui website.


3. Teknologi yang Digunakan

- Frontend: HTML, CSS, dan JavaScript.
- Backend: Python dan Django.
- Deteksi objek: YOLO (Ultralytics) dan OpenCV.
- Pengolahan dokumen: PaddleOCR.
- Database: SQLite.
- Version control: Git dan GitHub.


4. Struktur Folder

```text
SMARTCCTV_AI_CAPSTONE/
├── frontend/           Tampilan website
├── backend/            API dan logika sistem
├── sistem-cerdas/
│   ├── apd/            Deteksi APD
│   ├── kapal/          Deteksi kapal
│   └── dcu/            OCR dan pengolahan DCU
├── database/           Skema database DCU
├── testing/            Kode pengujian DCU
├── tools/              Utilitas pendukung
├── .gitignore
├── MANIFEST.json
└── README.md
```


5. Panduan Membuka Source Code

Langkah 1 — Unduh repository

- Buka repository SMARTCCTV AI di GitHub.
- Klik Code, kemudian pilih Download ZIP.
- Ekstrak file ZIP ke komputer.

Langkah 2 — Buka proyek

- Buka Visual Studio Code.
- Pilih File → Open Folder.
- Pilih folder SMARTCCTV_AI_CAPSTONE.

Langkah 3 — Pelajari frontend

- Buka folder [frontend](frontend/).
- Buka index.html untuk mempelajari struktur halaman.
- Buka folder assets untuk mempelajari JavaScript dan CSS.
- Buka folder auth untuk mempelajari antarmuka autentikasi.

Langkah 4 — Pelajari backend

- Buka folder [backend](backend/).
- Buka folder core untuk melihat API, model data, dan logika sistem.
- Buka requirements.txt untuk melihat dependensi Python.

Langkah 5 — Pelajari modul kecerdasan buatan

- Buka folder [sistem-cerdas/apd](sistem-cerdas/apd/) untuk mempelajari deteksi APD.
- Buka folder [sistem-cerdas/kapal](sistem-cerdas/kapal/) untuk mempelajari deteksi kapal.
- Buka folder [sistem-cerdas/dcu](sistem-cerdas/dcu/) untuk mempelajari OCR dan pengolahan DCU.

Langkah 6 — Pelajari database dan pengujian

- Buka folder [database](database/) untuk melihat skema penyimpanan DCU.
- Buka folder [testing](testing/) untuk melihat kode pengujian DCU.


6. Keterangan Penggunaan

Repository ini ditujukan untuk dokumentasi dan peninjauan source code Capstone, bukan sebagai paket instalasi mandiri.

Untuk menjalankan sistem secara utuh, diperlukan konfigurasi backend dan server, dependensi, sumber CCTV, database pengujian, bobot model AI, serta aset pendukung OCR. Sebagian pengujian juga memerlukan file pendukung tambahan.

Kode dalam repository merupakan arsip akademik; kesesuaiannya dengan seluruh kode aktif di server belum diverifikasi. Hasil pengujian penerimaan pengguna (UAT) dapat dirujuk pada laporan Capstone.

Gunakan repository private dan data dummy untuk demonstrasi. Dataset, database operasional, dan kredensial tidak disertakan sebagai bagian dari paket. Tetap lakukan peninjauan kode sebelum membagikan repository.


SMARTCCTV AI — Capstone Project Universitas Trisakti
