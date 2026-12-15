# Buku Tamu & RSVP Dies Maulidiyah

Halaman statis untuk buku tamu dan RSVP Dies Maulidiyah Racana Al-Faraby 04091, UNIDA Gontor, Ponorogo.

Isinya: informasi acara, hitung mundur, kategori tamu, susunan acara, form RSVP dengan E-Pass digital, galeri, dan kontak Liaison Officer.

## Pratinjau lokal

```bash
python3 -m http.server 8161
```

Lalu buka `http://localhost:8161/`.

## Struktur

```text
index.html            halaman utama (markup, CSS kecil, dan JavaScript form)
assets/tailwind.css   CSS hasil build, dikomit supaya GitHub Pages tidak perlu build
assets/*.jpg|webp     foto acara dan varian responsif
tailwind.config.js    tema dan daftar file yang dipindai Tailwind
package.json          perintah build CSS
apps-script/Code.gs    server buku tamu untuk Google Apps Script (opsional, lihat di bawah)
```

## Mengedit konten

Semua teks, jadwal, kategori, dan foto ada di `index.html`. Cari section yang relevan (`#kategori`, `#rundown`, `#buku-tamu`, `#galeri`) lalu edit langsung.

Foto baru: taruh di `assets/` dan ganti `src` gambar. Untuk hasil terbaik, sediakan varian WebP 480w dan 960w agar `srcset` tetap bekerja.

## Build CSS

Setelah menambah atau mengubah class Tailwind:

```bash
npm ci
npm run css
```

Workflow `Check compiled CSS` di GitHub Actions akan gagal kalau `assets/tailwind.css` tidak sinkron dengan `index.html`.

## Form, E-Pass, dan penyimpanan data

Data tetap disimpan di spreadsheet/tab `BukuTamu` yang dipakai endpoint Apps Script saat ini. Frontend mengirim RSVP, lalu meminta status baris berdasarkan `requestId`. **E-Pass baru ditampilkan setelah baris yang tersimpan berhasil dibaca kembali.** Kode E-Pass dan area duduk ditentukan server; kode kartu harus sama dengan kolom `passCode`.

Apps Script versi yang cocok ada di `apps-script/Code.gs`. Setelah mengganti script, deploy sebagai **versi baru** pada Web App yang terhubung ke spreadsheet yang sama; pastikan URL `/exec` di `index.html` tetap endpoint yang sama. Untuk sheet lama, pertahankan data A–I dan tambahkan `requestId` sebagai header kolom J. Jangan hapus atau mengurutkan kolom A–I.

Frontend memakai POST `no-cors` karena Apps Script tidak memberi kontrol header CORS yang dibutuhkan fetch biasa. Untuk memastikan simpanan, frontend membaca hasil lewat JSONP `doGet` menggunakan UUID acak sebagai token sementara. Respons hanya bisa dicari dengan token tersebut; jangan membagikan token atau URL readback.

Nomor WhatsApp jadi kunci deduplikasi: pengiriman ulang dengan nomor sama memakai pass lama dan mengembalikan data lama, bukan membuat RSVP baru. Jadi model saat ini **satu RSVP per nomor WhatsApp**, bukan satu nomor untuk satu rombongan. Periksa izin akses spreadsheet dan pantau spam karena endpoint Web App tetap publik.

## Deploy

Situs ini statis dan disajikan dari root repo oleh GitHub Pages. Push ke branch yang dipakai Pages, tidak perlu langkah build di server.

## Kredit

Layout diadaptasi dari [pfolio](https://github.com/codewithsadee/pfolio) oleh codewithsadee (MIT). Tidak ada kode atau aset pfolio yang disalin; hanya arah visual (tema gelap, tipografi Syne, kartu putih, bentuk foto).

Foto acara milik Racana Al-Faraby 04091. Logo dan foto tamu tidak untuk dipakai ulang tanpa izin.
