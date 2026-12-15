/**
 * Buku Tamu Dies Maulidiyah - Google Apps Script web app.
 *
 * CARA PASANG DI SPREADSHEET BARU
 * 1. Buat Google Spreadsheet baru dan rename tab pertama menjadi "BukuTamu".
 * 2. Dari spreadsheet itu buka Extensions > Apps Script, lalu ganti isi Code.gs ini.
 *    Header A:J dibuat otomatis pada RSVP pertama.
 * 3. Jalankan setupBukuTamu() sekali untuk merapikan sheet dan memberi izin.
 * 4. Deploy > New deployment > Web app.
 *    Execute as: Me. Who has access: Anyone.
 * 5. Salin URL /exec ke const GOOGLE_SHEETS_WEB_APP_URL di index.html.
 * 6. Frontend mengirim POST no-cors lalu memverifikasi hasil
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
    ensureSheetFormatting(sheet);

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

function setupBukuTamu() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error(`Tab "${SHEET_NAME}" tidak ditemukan.`);
  const schemaError = ensureSchema(sheet);
  if (schemaError) throw new Error(schemaError);
  formatBukuTamuSheet(sheet);
  PropertiesService.getScriptProperties().setProperty(`sheet-format-v1-${sheet.getSheetId()}`, 'done');
}

function ensureSheetFormatting(sheet) {
  const key = `sheet-format-v1-${sheet.getSheetId()}`;
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty(key) === 'done') return;
  formatBukuTamuSheet(sheet);
  properties.setProperty(key, 'done');
}

function formatBukuTamuSheet(sheet) {
  sheet.getParent().setSpreadsheetTimeZone('Asia/Jakarta');
  const header = sheet.getRange(1, 1, 1, HEADERS.length);
  header
    .setBackground('#17153A')
    .setFontColor('#F6F5FF')
    .setFontFamily('Arial')
    .setFontSize(10)
    .setFontWeight('bold')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 42);
  sheet.setTabColor('#5B3FD9');
  sheet.setZoom(90);

  const widths = [165, 165, 220, 250, 245, 150, 210, 270, 220, 260];
  widths.forEach((width, index) => sheet.setColumnWidth(index + 1, width));

  const bodyRows = Math.max(sheet.getMaxRows() - 1, 1);
  const body = sheet.getRange(2, 1, bodyRows, HEADERS.length);
  body.setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  sheet.getRange(2, 1, bodyRows, 1).setNumberFormat('dd mmm yyyy, hh:mm');
  sheet.getRange(2, 2, bodyRows, 1).setNumberFormat('@');
  sheet.getRange(2, 6, bodyRows, 1).setNumberFormat('@');
  sheet.getRange(2, 10, bodyRows, 1).setNumberFormat('@');
  [4, 5, 7, 8, 9].forEach(column => sheet.getRange(2, column, bodyRows, 1).setWrap(true));

  if (sheet.getBandings().length === 0) {
    const banding = sheet.getRange(1, 1, sheet.getMaxRows(), HEADERS.length)
      .applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY);
    banding
      .setHeaderRowColor('#17153A')
      .setFirstRowColor('#FFFFFF')
      .setSecondRowColor('#F4F2FA');
  }
  if (!sheet.getFilter()) {
    sheet.getRange(1, 1, sheet.getMaxRows(), HEADERS.length).createFilter();
  }
  if (sheet.getConditionalFormatRules().length === 0) {
    const statusRange = sheet.getRange(2, 7, bodyRows, 1);
    const rules = [
      ['=$G2="Hadir di Lokasi"', '#E9F3EF', '#245746'],
      ['=$G2="Hadir (Perwakilan / Delegasi)"', '#EEF0FB', '#353D76'],
      ['=$G2="Berhalangan Hadir (Kirim Doa)"', '#F3EEF8', '#57416C'],
    ].map(([formula, background, foreground]) =>
      SpreadsheetApp.newConditionalFormatRule()
        .whenFormulaSatisfied(formula)
        .setBackground(background)
        .setFontColor(foreground)
        .setRanges([statusRange])
        .build()
    );
    sheet.setConditionalFormatRules(rules);
  }
  sheet.getRange(1, 10).setNote('Kolom sistem untuk konfirmasi RSVP. Jangan bagikan token requestId.');
  sheet.hideColumns(10);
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
