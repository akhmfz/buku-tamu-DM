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

## Form dan penyimpanan data

Form mengirim data ke Google Apps Script, lalu script menulisnya ke Google Spreadsheet.

- Endpoint ada di `const GOOGLE_SHEETS_WEB_APP_URL` di `index.html`.
- Versi server yang aman (validasi, cek duplikat, escape formula) ada di `apps-script/Code.gs`, lengkap dengan petunjuk deploy di file itu.
- Keterbatasan sekarang: browser mengirim dengan `no-cors`, jadi halaman tidak bisa memastikan data benar-benar tersimpan. E-Pass tetap dibuat dan tamu diminta menyimpannya.
- Endpoint publik bisa disalahgunakan untuk spam. Batasi akses spreadsheet dan pantau baris masuk.

## Deploy

Situs ini statis dan disajikan dari root repo oleh GitHub Pages. Push ke branch yang dipakai Pages, tidak perlu langkah build di server.

## Kredit

Layout diadaptasi dari [pfolio](https://github.com/codewithsadee/pfolio) oleh codewithsadee (MIT). Tidak ada kode atau aset pfolio yang disalin; hanya arah visual (tema gelap, tipografi Syne, kartu putih, bentuk foto).

Foto acara milik Racana Al-Faraby 04091. Logo dan foto tamu tidak untuk dipakai ulang tanpa izin.
