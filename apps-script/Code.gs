/**
 * Buku Tamu Dies Maulidiyah - Google Apps Script web app.
 *
 * CARA PASANG
 * 1. Buka spreadsheet buku tamu > Extensions > Apps Script.
 * 2. Ganti isi Code.gs dengan file ini, lalu buat tab bernama "BukuTamu".
 * 3. Baris pertama tab tersebut harus berisi header:
 *    timestamp | passCode | nama | asal | kategori | whatsapp | status | areaDuduk | sumber
 * 4. Deploy > New deployment > Web app.
 *    Execute as: Me. Who has access: Anyone.
 * 5. Salin URL /exec ke const GOOGLE_SHEETS_WEB_APP_URL di index.html.
 * 6. Setelah deploy, ubah pengiriman di index.html dari mode no-cors menjadi fetch
 *    biasa yang membaca JSON { ok, passCode, duplicate, error }.
 *
 * CATATAN
 * - Respons JSON dari ContentService biasanya bisa dibaca lintas origin saat web app
 *   di-deploy untuk "Anyone". Uji dulu di browser; kalau tetap diblokir CORS,
 *   gunakan proxy yang menambahkan header CORS.
 * - Kode E-Pass dibuat di server, jadi tidak bisa dipalsukan dari dev tools.
 * - Nomor WhatsApp dinormalisasi dan dideduplikasi di dalam LockService.
 * - Nilai yang diawali = + - @ diberi apostrof agar tidak dieksekusi sebagai formula.
 */

const SHEET_NAME = 'BukuTamu';

const HEADERS = [
  'timestamp',
  'passCode',
  'nama',
  'asal',
  'kategori',
  'whatsapp',
  'status',
  'areaDuduk',
  'sumber',
];

const LIMITS = {
  nama: 120,
  asal: 160,
  kategori: 80,
  status: 80,
  areaDuduk: 80,
  sumber: 60,
};

const PASS_PREFIX = 'ALF-2027-';

function doGet() {
  return respond({ ok: true, service: 'buku-tamu' });
}

function doPost(event) {
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(20000);
  } catch (error) {
    return respond({ ok: false, error: 'Server sedang sibuk. Coba lagi.' });
  }

  try {
    if (!event || !event.postData || !event.postData.contents) {
      return respond({ ok: false, error: 'Data kosong.' });
    }

    let data;
    try {
      data = JSON.parse(event.postData.contents);
    } catch (error) {
      return respond({ ok: false, error: 'Format data tidak valid.' });
    }

    const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
    if (!sheet) {
      return respond({ ok: false, error: `Sheet "${SHEET_NAME}" tidak ditemukan.` });
    }

    const problems = [];
    for (const key of Object.keys(LIMITS)) {
      const value = data[key];
      if (typeof value !== 'string' || !value.trim()) {
        problems.push(`${key} wajib diisi`);
      } else if (value.length > LIMITS[key]) {
        problems.push(`${key} terlalu panjang`);
      }
    }
    if (problems.length) {
      return respond({ ok: false, error: problems.join(', ') });
    }

    const whatsapp = normalizeWhatsapp(data.whatsapp);
    if (!/^62\d{9,14}$/.test(whatsapp)) {
      return respond({ ok: false, error: 'Nomor WhatsApp tidak valid.' });
    }

    const existing = findGuest(sheet, whatsapp);
    if (existing) {
      return respond({ ok: true, duplicate: true, passCode: existing });
    }

    const passCode = PASS_PREFIX + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();

    sheet.appendRow([
      new Date(),
      passCode,
      safeCell(data.nama),
      safeCell(data.asal),
      safeCell(data.kategori),
      whatsapp,
      safeCell(data.status),
      safeCell(data.areaDuduk),
      safeCell(data.sumber || 'Website Buku Tamu'),
    ]);

    return respond({ ok: true, duplicate: false, passCode });
  } catch (error) {
    console.error(error);
    return respond({ ok: false, error: 'Terjadi kesalahan di server.' });
  } finally {
    lock.releaseLock();
  }
}

function findGuest(sheet, whatsapp) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  const waColumn = HEADERS.indexOf('whatsapp');
  const codeColumn = HEADERS.indexOf('passCode');

  for (const row of values) {
    if (String(row[waColumn]) === whatsapp) return row[codeColumn];
  }
  return null;
}

function normalizeWhatsapp(value) {
  const digits = String(value).replace(/\D/g, '');
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

// Spreadsheet mengeksekusi teks yang diawali = + - @ sebagai formula.
function safeCell(value) {
  const text = String(value).trim();
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function respond(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
