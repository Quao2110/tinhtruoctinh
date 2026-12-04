/**
 * TÍNH TRƯỚC KHI TING → Google Sheets (Apps Script)
 * Dán toàn bộ file này vào Extensions → Apps Script của Google Sheet nhận dữ liệu.
 * Cách cài đặt: xem scripts/google-sheets/HUONG-DAN.md
 *
 * Website gửi (POST, JSON): { token, header: [...], rows: [[...], ...], descriptions?: [...] }
 *  - Mỗi Response_ID (cột đầu tiên) là MỘT dòng: đã có thì cập nhật, chưa có thì thêm mới.
 *  - Cột cuối "Updated_At" dùng để bỏ qua dữ liệu cũ đến sau dữ liệu mới.
 *  - Có "descriptions" thì ghi lại sheet Codebook (mô tả cột).
 */
var SHEET_NAME = 'Responses';
var CODEBOOK_NAME = 'Codebook';

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return reply({ ok: false, error: 'bad json' }); }

  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || body.token !== token) return reply({ ok: false, error: 'unauthorized' });
  if (!body.header || !body.header.length || !body.rows) return reply({ ok: false, error: 'bad payload' });

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var res = upsert(body.header, body.rows);
    if (body.descriptions) writeCodebook(body.header, body.descriptions);
    return reply({ ok: true, added: res.added, updated: res.updated, skipped: res.skipped });
  } finally {
    lock.releaseLock();
  }
}

// Mở link web app trên trình duyệt để kiểm tra script đã chạy
function doGet() {
  return reply({ ok: true, service: 'tinh-truoc-khi-ting-sheets' });
}

function sheet(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function upsert(header, rows) {
  var sh = sheet(SHEET_NAME);
  var width = header.length;
  var upd = width - 1; // cột Updated_At (cột cuối)
  var lastRow = sh.getLastRow();
  var data = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, Math.max(width, sh.getLastColumn())).getValues() : [];

  // Bảng chưa có tiêu đề hoặc tiêu đề đã đổi (thêm/bớt cột) → ghi lại tiêu đề, sắp lại dữ liệu cũ theo tên cột
  var current = lastRow >= 1 ? sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0] : [];
  var reshaped = current.slice(0, width).join('\u0001') !== header.join('\u0001') || sh.getLastColumn() > width;
  if (reshaped) {
    var pos = {};
    current.forEach(function (h, i) { if (h !== '') pos[h] = i; });
    data = data.map(function (r) { return header.map(function (h) { return pos[h] === undefined ? '' : r[pos[h]]; }); });
    // xoá các cột thừa bên phải (cột cũ không còn dùng)
    if (sh.getLastColumn() > width) sh.getRange(1, width + 1, sh.getMaxRows(), sh.getLastColumn() - width).clearContent();
    sh.getRange(1, 1, 1, width).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    data = data.map(function (r) { return r.slice(0, width); });
  }

  // Cột Updated_At giữ dạng chữ (không để Google Sheets tự đổi thành ngày) để so sánh mới/cũ chính xác
  sh.getRange(1, width, sh.getMaxRows(), 1).setNumberFormat('@');

  var index = {};
  data.forEach(function (r, i) { index[String(r[0])] = i; });

  var added = 0, updated = 0, skipped = 0, changed = {};
  rows.forEach(function (row) {
    row = row.slice(0, width);
    while (row.length < width) row.push('');
    var id = String(row[0]);
    var i = index[id];
    if (i === undefined) {
      index[id] = data.length;
      changed[data.length] = true;
      data.push(row);
      added++;
    } else if (String(row[upd]) >= String(data[i][upd])) {
      data[i] = row;
      changed[i] = true;
      updated++;
    } else {
      skipped++; // dữ liệu đến muộn nhưng cũ hơn dữ liệu đang có
    }
  });

  // tiêu đề vừa đổi → ghi lại toàn bộ dữ liệu theo vị trí cột mới
  if (reshaped) data.forEach(function (r, i) { changed[i] = true; });
  var keys = Object.keys(changed);
  if (!keys.length) return { added: added, updated: updated, skipped: skipped };
  if (keys.length <= 5 && !reshaped) {
    keys.forEach(function (k) { sh.getRange(Number(k) + 2, 1, 1, width).setValues([data[k].map(safe)]); });
  } else {
    sh.getRange(2, 1, data.length, width).setValues(data.map(function (r) { return r.map(safe); }));
  }
  return { added: added, updated: updated, skipped: skipped };
}

// Chữ người dùng tự gõ bắt đầu bằng = + - @ sẽ bị Sheets hiểu là công thức → thêm dấu ' để giữ nguyên là chữ
function safe(v) {
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function writeCodebook(header, descriptions) {
  var sh = sheet(CODEBOOK_NAME);
  sh.clearContents();
  var rows = [['Column', 'Description']].concat(header.map(function (h, i) { return [h, descriptions[i] || '']; }));
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold');
  sh.setFrozenRows(1);
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
