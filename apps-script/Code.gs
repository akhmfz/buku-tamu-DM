/**
 * Buku Tamu Dies Maulidiyah - Google Apps Script web app.
 *
 * CARA PASANG
 * 1. Buka spreadsheet buku tamu > Extensions > Apps Script.
 * 2. Ganti isi Code.gs dengan file ini, lalu buat tab bernama "BukuTamu".
 * 3. Baris pertama tab tersebut harus berisi header:
 *    timestamp | passCode | nama | asal | kategori | whatsapp | status | areaDuduk | sumber | requestId
 *    Untuk sheet lama, tambahkan kolom J bernama requestId; data lama jangan dihapus.
 * 4. Deploy > New deployment > Web app.
 *    Execute as: Me. Who has access: Anyone.
 * 5. Salin URL /exec ke const GOOGLE_SHEETS_WEB_APP_URL di index.html.
 * 6. Deploy versi baru. Frontend mengirim POST no-cors lalu memverifikasi hasil
 *    lewat JSONP doGet menggunakan requestId sebelum menampilkan E-Pass.
 *
 * CATATAN
 * - doPost tidak mengandalkan respons lintas-origin; doGet menyediakan JSONP readback.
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
  'requestId',
];

const CATEGORIES = [
  'Purna Racana / Alumni',
  'Delegasi Racana & Kwartir (Putra)',
  'Pimpinan UNIDA & Pembina',
  'Delegasi Racana & Kwartir (Putri)',
];

const STATUSES = [
  'Hadir di Lokasi',
  'Hadir (Perwakilan / Delegasi)',
  'Berhalangan Hadir (Kirim Doa)',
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

function doGet(event) {
  const params = event && event.parameter ? event.parameter : {};
  if (params.callback && params.requestId) {
    const callback = String(params.callback);
    const requestId = String(params.requestId);
    if (!/^__rsvp_[A-Za-z0-9_]+$/.test(callback) || !/^[a-f0-9-]{36}$/i.test(requestId)) {
      return respond({ ok: false, error: 'Callback tidak valid.' });
    }

    const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
    if (!sheet) return respondJsonp(callback, { ok: false, error: 'Sheet tidak ditemukan.' });

    const row = findByRequestId(sheet, requestId);
    const result = row ? registrationFromRow(row) : { ok: false, pending: true };
    return respondJsonp(callback, result);
  }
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
    const schemaError = ensureSchema(sheet);
    if (schemaError) return respond({ ok: false, error: schemaError });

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
    if (!CATEGORIES.includes(data.kategori) || !STATUSES.includes(data.status)) {
      return respond({ ok: false, error: 'Kategori atau status kehadiran tidak valid.' });
    }
    if (typeof data.requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.requestId)) {
      return respond({ ok: false, error: 'ID permintaan tidak valid.' });
    }

    const whatsapp = normalizeWhatsapp(data.whatsapp);
    if (!/^62\d{9,14}$/.test(whatsapp)) {
      return respond({ ok: false, error: 'Nomor WhatsApp tidak valid.' });
    }

    const existing = findByWhatsapp(sheet, whatsapp);
    if (existing) {
      sheet.getRange(existing.rowNumber, HEADERS.indexOf('requestId') + 1).setValue(data.requestId);
      return respond({ ok: true, duplicate: true, passCode: existing.values[HEADERS.indexOf('passCode')] });
    }

    const isAbsent = data.status === 'Berhalangan Hadir (Kirim Doa)';
    const passCode = isAbsent ? '-' : generatePassCode(sheet);
    const areaByCategory = {
      'Purna Racana / Alumni': 'Area VVIP · Baris Depan',
      'Pimpinan UNIDA & Pembina': 'Area VVIP · Baris Depan',
      'Delegasi Racana & Kwartir (Putra)': 'Area Sahabat · Serambi Utara Gedung',
      'Delegasi Racana & Kwartir (Putri)': 'Area Sahabat · Serambi Selatan Gedung',
    };
    const areaDuduk = isAbsent
      ? 'Tidak ada penempatan area duduk (berhalangan hadir)'
      : areaByCategory[data.kategori];

    sheet.getRange(2, 6, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    sheet.appendRow([
      new Date(),
      passCode,
      safeCell(data.nama),
      safeCell(data.asal),
      safeCell(data.kategori),
      whatsapp,
      safeCell(data.status),
      safeCell(areaDuduk),
      safeCell(data.sumber || 'Website Buku Tamu'),
      data.requestId,
    ]);

    return respond({ ok: true, duplicate: false, passCode });
  } catch (error) {
    console.error(error);
    return respond({ ok: false, error: 'Terjadi kesalahan di server.' });
  } finally {
    lock.releaseLock();
  }
}

function generatePassCode(sheet) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = PASS_PREFIX + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase();
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return code;
    const codes = sheet.getRange(2, HEADERS.indexOf('passCode') + 1, lastRow - 1, 1).getDisplayValues();
    if (!codes.some(row => row[0] === code)) return code;
  }
  throw new Error('Tidak berhasil membuat kode E-Pass unik.');
}

function ensureSchema(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    return null;
  }

  const oldHeaders = HEADERS.slice(0, 9);
  const actual = sheet.getRange(1, 1, 1, oldHeaders.length).getDisplayValues()[0];
  if (actual.some((header, index) => header !== oldHeaders[index])) {
    return 'Header sheet tidak sesuai. Jangan ubah/hapus data; samakan kolom A–I dengan README dan tambahkan requestId di kolom J.';
  }
  const requestHeader = sheet.getRange(1, 10).getDisplayValue();
  if (requestHeader && requestHeader !== 'requestId') {
    return 'Kolom J sudah dipakai. Tambahkan kolom baru bernama requestId di akhir sheet.';
  }
  if (!requestHeader) sheet.getRange(1, 10).setValue('requestId');
  return null;
}

function findByWhatsapp(sheet, whatsapp) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getDisplayValues();
  const waColumn = HEADERS.indexOf('whatsapp');

  for (let index = 0; index < values.length; index += 1) {
    if (normalizeWhatsapp(values[index][waColumn]) === whatsapp) {
      return { values: values[index], rowNumber: index + 2 };
    }
  }
  return null;
}

function findByRequestId(sheet, requestId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const requestColumn = HEADERS.indexOf('requestId') + 1;
  const found = sheet.getRange(2, requestColumn, lastRow - 1, 1)
    .createTextFinder(requestId)
    .matchEntireCell(true)
    .findNext();
  if (!found) return null;
  return {
    values: sheet.getRange(found.getRow(), 1, 1, HEADERS.length).getDisplayValues()[0],
    rowNumber: found.getRow(),
  };
}

function registrationFromRow(row) {
  const values = row.values;
  return {
    ok: true,
    pending: false,
    passCode: values[HEADERS.indexOf('passCode')],
    nama: values[HEADERS.indexOf('nama')],
    asal: values[HEADERS.indexOf('asal')],
    kategori: values[HEADERS.indexOf('kategori')],
    whatsapp: normalizeWhatsapp(values[HEADERS.indexOf('whatsapp')]),
    status: values[HEADERS.indexOf('status')],
    areaDuduk: values[HEADERS.indexOf('areaDuduk')],
  };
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

function respondJsonp(callback, payload) {
  return ContentService
    .createTextOutput(`${callback}(${JSON.stringify(payload)});`)
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}
