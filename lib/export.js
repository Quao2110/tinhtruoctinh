'use strict';
// Chuyển phản hồi thành bảng phẳng (mỗi câu hỏi một cột) để xuất CSV / Excel, dùng được cho SPSS.
const ExcelJS = require('exceljs');
const S = require('../shared/survey-config');
const { derived } = require('./survey');

const F = S.fields;
const label = (key, v) => {
  if (v === undefined || v === null) return '';
  const o = F[key].options.find((x) => String(x.v) === String(v));
  return o ? o.l : String(v);
};
const STATUS = { completed: 'Completed', invalid: 'Invalid', in_progress: 'Incomplete' };
const EXPOSURE = { yes: 'Aware', no: 'Not aware', unsure: 'Unsure/Not remember' };

// Giờ Việt Nam (UTC+7), định dạng YYYY-MM-DD HH:mm:ss
function vnTime(iso) {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
}
const blank = (v) => (v === undefined || v === null ? '' : v);

/** Danh sách cột: [tên cột, mô tả, hàm lấy giá trị] */
function columns() {
  const cols = [
    ['Response_ID', 'Mã phản hồi duy nhất', (r) => r.id],
    ['Response_Status', 'Completed = hợp lệ & hoàn thành; Invalid = không đạt sàng lọc; Incomplete = chưa hoàn thành', (r) => STATUS[r.status] || r.status],
    ['Is_Valid', '1 = đạt sàng lọc, 0 = không đạt, trống = chưa sàng lọc', (r) => (r.eligible === null || r.eligible === undefined ? '' : r.eligible)],
    ['Started_At', 'Thời điểm bắt đầu (giờ Việt Nam)', (r) => vnTime(r.started_at)],
    ['Completed_At', 'Thời điểm hoàn thành (giờ Việt Nam)', (r) => vnTime(r.completed_at)],
    ['Duration_Seconds', 'Thời gian làm khảo sát (giây)', (r) => (r.completed_at ? Math.round((new Date(r.completed_at) - new Date(r.started_at)) / 1000) : '')],
    ['Last_Step', 'Màn hình cuối cùng người tham gia dừng lại', (r) => r.last_step || ''],
    ['Age_Group', F.age.label, (r) => label('age', r.answers.age)],
    ['Location_Eligible', F.location.label, (r) => label('location', r.answers.location)],
    ['BNPL_Experience', F.bnpl.label, (r) => label('bnpl', r.answers.bnpl)],
    ['Campaign_Unaided_Recall', 'Câu 1. ' + F.q1.label, (r) => r.answers.q1 || ''],
    ['Campaign_Awareness', 'Câu 2. ' + F.q2.label, (r) => label('q2', r.answers.q2)],
    ['Exposure_Group', 'Nhóm tiếp cận chiến dịch', (r) => EXPOSURE[r.answers.q2] || ''],
    ['Campaign_Channels', 'Câu 3. ' + F.q3.label + ' (nhiều lựa chọn, phân tách bằng ;)', (r) => (r.answers.q3 || []).map((v) => label('q3', v)).join('; ')]
  ];
  S.CHANNELS.forEach((o) => cols.push([`Campaign_Channels_${o.key}`, `Câu 3 - ${o.l} (1 = có chọn, 0 = không)`, (r) => (r.answers.q2 === 'yes' && r.answers.q3 ? (r.answers.q3.includes(o.v) ? 1 : 0) : '')]));
  cols.push(['First_Exposure_Channel', 'Câu 4. ' + F.q4.label, (r) => label('q4', r.answers.q4)]);
  cols.push(['Campaign_Content', 'Câu 5. ' + F.q5.label + ' (nhiều lựa chọn, phân tách bằng ;)', (r) => (r.answers.q5 || []).map((v) => label('q5', v)).join('; ')]);
  S.CONTENT.forEach((o) => cols.push([`Campaign_Content_${o.key}`, `Câu 5 - ${o.l} (1 = có chọn, 0 = không)`, (r) => (r.answers.q2 === 'yes' && r.answers.q5 ? (r.answers.q5.includes(o.v) ? 1 : 0) : '')]));
  cols.push(['Most_Remembered_Content', 'Câu 6. ' + F.q6.label, (r) => label('q6', r.answers.q6)]);
  cols.push(['Campaign_Liking', 'Câu 7. Mức độ yêu thích (1 = Hoàn toàn không yêu thích ... 5 = Rất yêu thích)', (r) => blank(r.answers.q7)]);
  S.EVAL_ITEMS.forEach((it, i) => cols.push([`Campaign_Evaluation_${i + 1}`, `Câu 8.${i + 1} ${it} (1-7)`, (r) => blank(r.answers.q8 && r.answers.q8[i + 1])]));
  cols.push(['Campaign_Evaluation_Mean', 'Trung bình Câu 8.1-8.6', (r) => blank(r.d.eval_mean)]);
  cols.push(['Campaign_Highlight', 'Câu 9. ' + F.q9.label, (r) => r.answers.q9 || '']);
  cols.push(['Tagline_Recall', 'Câu 10. ' + F.q10.label, (r) => r.answers.q10 || '']);
  cols.push(['Message_Recognition', 'Câu 11. ' + F.q11.label, (r) => label('q11', r.answers.q11)]);
  cols.push(['Message_Understanding', 'Câu 12. Phương án chọn (A/B/C/D)', (r) => r.answers.q12 || '']);
  cols.push(['Message_Understanding_Correct', 'Câu 12. 1 = chọn đúng thông điệp (B), 0 = khác', (r) => blank(r.d.understanding_correct)]);
  cols.push(['Message_Relevance', 'Câu 13. Mức độ ý nghĩa (1 = Hoàn toàn không có ý nghĩa ... 5 = Rất có ý nghĩa)', (r) => blank(r.answers.q13)]);
  S.ROUNDS.forEach((rd) => {
    cols.push([`${rd.exportName}_Choice`, `Round ${rd.num} - ${rd.code}: phương án chọn (A/B/C)`, (r) => r.answers[rd.key] || '']);
    cols.push([`${rd.exportName}_Score`, `Round ${rd.num} - ${rd.code}: 1 = phương án cân nhắc (${rd.best}), 0 = khác`, (r) => blank(r.d[rd.key + '_score'])]);
  });
  cols.push(['Decision_Check_Score', 'Tổng điểm Decision Check (0-4)', (r) => blank(r.d.dc_score)]);
  S.INT_ITEMS.forEach((it) => cols.push([it.code, `${it.l} (1-7)`, (r) => blank(r.answers[it.key])]));
  cols.push(['INT_Score', 'Trung bình INT1-INT3', (r) => blank(r.d.int_score)]);
  cols.push(['Positive_Intention', `1 = INT_Score >= ${S.POSITIVE_INTENTION_MIN}, 0 = thấp hơn`, (r) => (r.d.int_score === null ? '' : (r.d.int_score >= S.POSITIVE_INTENTION_MIN ? 1 : 0))]);
  cols.push(['Campaign_Feedback', F.feedback.label, (r) => r.answers.feedback || '']);
  return cols;
}

function toTable(responses) {
  const cols = columns();
  const rows = responses.map((r) => {
    const rr = { ...r, d: derived(r.answers) };
    return cols.map((c) => c[2](rr));
  });
  return { header: cols.map((c) => c[0]), descriptions: cols.map((c) => c[1]), rows };
}

function csvCell(v) {
  const s = String(v === null || v === undefined ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCSV(responses) {
  const t = toTable(responses);
  const lines = [t.header, ...t.rows].map((row) => row.map(csvCell).join(','));
  return '﻿' + lines.join('\r\n'); // BOM để Excel đọc đúng tiếng Việt
}

async function toXLSX(responses) {
  const t = toTable(responses);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Tinh Truoc Khi Ting';
  wb.created = new Date();
  const ws = wb.addWorksheet('Responses', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  ws.addRow(t.header);
  t.rows.forEach((row) => ws.addRow(row.map((v) => (v === '' ? null : v))));
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c, i) => { c.width = Math.min(Math.max(t.header[i].length + 2, 12), 40); });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: t.header.length } };

  const cb = wb.addWorksheet('Codebook');
  cb.addRow(['Column', 'Description']);
  cb.getRow(1).font = { bold: true };
  t.header.forEach((h, i) => cb.addRow([h, t.descriptions[i]]));
  cb.getColumn(1).width = 34;
  cb.getColumn(2).width = 110;
  return wb.xlsx.writeBuffer();
}

module.exports = { toCSV, toXLSX, toTable, vnTime };
