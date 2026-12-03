'use strict';
// Chuyển phản hồi thành bảng phẳng (mỗi Response ID một dòng, mỗi câu hỏi / chỉ số một cột).
// Trình duyệt dùng bảng này để tạo file CSV / Excel. Câu bị bỏ qua theo logic phân nhánh để trống (NULL).
const S = require('../public/shared/survey-config');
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
const flag = (b) => (b === null || b === undefined ? '' : b ? 1 : 0);
const optText = (key) => F[key].options.map((o) => `${o.v} = ${o.l}`).join(' | ');

/** Danh sách cột: [tên cột, mô tả, hàm lấy giá trị] */
function columns() {
  const A = (r) => r.answers;
  const aware = (r) => A(r).q2 === 'yes';
  const cols = [
    // ---- General ----
    ['Response_ID', 'Mã phản hồi duy nhất', (r) => r.id],
    ['Response_Status', 'Completed = hợp lệ & hoàn thành; Invalid = không đạt sàng lọc; Incomplete = chưa hoàn thành', (r) => STATUS[r.status] || r.status],
    ['Started_At', 'Thời điểm bắt đầu (giờ Việt Nam)', (r) => vnTime(r.started_at)],
    ['Completed_At', 'Thời điểm hoàn thành (giờ Việt Nam)', (r) => vnTime(r.completed_at)],
    ['Duration_Seconds', 'Thời gian làm khảo sát (giây)', (r) => (r.completed_at && r.status === 'completed' ? Math.round((new Date(r.completed_at) - new Date(r.started_at)) / 1000) : '')],
    ['Traffic_Source', 'Nguồn truy cập (utm_source / src trên đường link, hoặc tên miền trang giới thiệu; direct = truy cập trực tiếp)', (r) => r.source || ''],
    ['Last_Step', 'Màn hình cuối cùng người tham gia dừng lại', (r) => r.last_step || ''],
    // ---- Screening ----
    ['S1_Age_Group', 'S1. ' + F.age.label, (r) => label('age', A(r).age)],
    ['S2_Location_HCMC', 'S2. ' + F.location.label, (r) => label('location', A(r).location)],
    ['S3_BNPL_Experience', 'S3. ' + F.bnpl.label, (r) => label('bnpl', A(r).bnpl)],
    ['Is_Valid', '1 = đạt cả 3 tiêu chí sàng lọc, 0 = không đạt, trống = chưa sàng lọc', (r) => blank(r.eligible)],
    // ---- Campaign Evaluation ----
    ['Q1_Unaided_Recall_Text', 'Câu 1. ' + F.q1.label, (r) => A(r).q1 || ''],
    ['Q1_Unaided_Awareness', 'Câu 1 có nhắc đến chiến dịch (so khớp từ khóa): 1 = có, 0 = không', (r) => blank(r.d.unaided_awareness)],
    ['Q2_Aided_Awareness', 'Câu 2. ' + F.q2.label, (r) => label('q2', A(r).q2)],
    ['Exposure_Group', 'Nhóm tiếp cận chiến dịch', (r) => EXPOSURE[A(r).q2] || ''],
    ['Q3_Channels', 'Câu 3. ' + F.q3.label + ' (nhiều lựa chọn, phân tách bằng ;)', (r) => (A(r).q3 || []).map((v) => label('q3', v)).join('; ')]
  ];
  S.CHANNELS.forEach((o) => cols.push([`Q3_Channel_${o.key}`, `Câu 3 - ${o.l} (1 = có chọn, 0 = không)`, (r) => (aware(r) && A(r).q3 ? (A(r).q3.includes(o.v) ? 1 : 0) : '')]));
  cols.push(['Q4_First_Touchpoint', 'Câu 4. ' + F.q4.label, (r) => label('q4', A(r).q4)]);
  cols.push(['Q5_Content', 'Câu 5. ' + F.q5.label + ' (nhiều lựa chọn, phân tách bằng ;)', (r) => (A(r).q5 || []).map((v) => label('q5', v)).join('; ')]);
  S.CONTENT.forEach((o) => cols.push([`Q5_Content_${o.key}`, `Câu 5 - ${o.l} (1 = có chọn, 0 = không)`, (r) => (aware(r) && A(r).q5 ? (A(r).q5.includes(o.v) ? 1 : 0) : '')]));
  cols.push(['Q6_Most_Memorable', 'Câu 6. ' + F.q6.label, (r) => label('q6', A(r).q6)]);
  cols.push(['Q7_Campaign_Liking', 'Câu 7. Mức độ yêu thích (1 = Hoàn toàn không yêu thích ... 5 = Rất yêu thích)', (r) => blank(A(r).q7)]);
  S.EVAL_ITEMS.forEach((it, i) => cols.push([`CE${i + 1}`, `Câu 8.${i + 1} ${it} (1-7)`, (r) => blank(A(r).q8 && A(r).q8[i + 1])]));
  cols.push(['CE_Mean', 'Trung bình CE1-CE6', (r) => blank(r.d.eval_mean)]);
  cols.push(['Q9_Highlight', 'Câu 9. ' + F.q9.label, (r) => A(r).q9 || '']);
  cols.push(['Q10_Message_Recall_Text', 'Câu 10. ' + F.q10.label, (r) => A(r).q10 || '']);
  cols.push(['Q10_Message_Recall', 'Câu 10 nhắc lại được thông điệp (có cả "tính" và "ting"): 1 = có, 0 = không', (r) => blank(r.d.message_recall)]);
  cols.push(['Q11_Message_Recognition', 'Câu 11. ' + F.q11.label, (r) => label('q11', A(r).q11)]);
  cols.push(['Q12_Message_Understanding', 'Câu 12. Phương án chọn: ' + optText('q12'), (r) => A(r).q12 || '']);
  cols.push(['Q12_Correct', `Câu 12. 1 = chọn đúng thông điệp (${F.q12.best}), 0 = khác`, (r) => blank(r.d.understanding_correct)]);
  cols.push(['Q13_Message_Relevance', 'Câu 13. Mức độ ý nghĩa (1 = Hoàn toàn không có ý nghĩa ... 5 = Rất có ý nghĩa)', (r) => blank(A(r).q13)]);

  // ---- Decision Check / Calculation Check ----
  S.ROUNDS.forEach((rd) => {
    rd.questions.forEach((key) => {
      const f = F[key];
      const code = key.toUpperCase();
      if (f.type === 'single') {
        cols.push([`${code}_Choice`, `Round ${rd.num} - ${code}. ${f.label} | Mã phương án gốc: ${optText(key)}`, (r) => A(r)[key] || '']);
        if (f.score) cols.push([`${code}_Score`, `${code}: 1 = chọn ${f.best}, 0 = khác${f.score === 'decision' ? ` (yếu tố ${rd.factorName})` : ' (Calculation Check)'}`, (r) => blank(r.d[key + '_score'])]);
      } else if (f.type === 'text') {
        cols.push([`${code}_Reason`, `Final Round - ${code}. ${f.label}`, (r) => A(r)[key] || '']);
      } else if (f.type === 'multi') {
        cols.push([`${code}_Factors`, `Final Round - ${code}. ${f.label} (phân tách bằng ;)`, (r) => (A(r)[key] || []).map((v) => label(key, v)).join('; ')]);
        f.options.forEach((o) => cols.push([`${code}_${o.key}`, `${code} - ${o.l} (1 = có chọn, 0 = không; điểm Integrated = ${o.pts})`, (r) => (A(r)[key] ? (A(r)[key].includes(o.v) ? 1 : 0) : '')]));
        cols.push([`${code}_Count`, `${code}: số phương án đã chọn (1-4)`, (r) => blank(r.d.dc5c_count)]);
      }
    });
  });
  cols.push(['Decision_Score', 'Decision Score = DC1 + DC2 + DC3 + DC4 (0-4)', (r) => blank(r.d.decision_score)]);
  cols.push(['Full_4_Factor', '1 = đạt 4/4 yếu tố, 0 = chưa đạt', (r) => (r.d.decision_score === null ? '' : r.d.decision_score === 4 ? 1 : 0)]);
  cols.push(['Calculation_Score', 'Calculation Score = DC2B + DC3B + DC4B (0-3)', (r) => blank(r.d.calculation_score)]);
  cols.push(['Integrated_Score', 'Integrated Score = tổng điểm các phương án chọn ở DC5C (0-4)', (r) => blank(r.d.integrated_score)]);

  // ---- Intention Check ----
  S.INT_ITEMS.forEach((it) => cols.push([it.code, `${it.l} (1-7)`, (r) => blank(A(r)[it.key])]));
  cols.push(['INT_Mean', 'INT_Mean = (INT1 + INT2 + INT3) / 3', (r) => blank(r.d.int_mean)]);
  cols.push(['Positive_Intention', `1 = INT_Mean >= ${S.POSITIVE_INTENTION_MIN}, 0 = thấp hơn`, (r) => (r.d.int_mean === null ? '' : (r.d.int_mean >= S.POSITIVE_INTENTION_MIN ? 1 : 0))]);
  cols.push(['Strong_Intention', `1 = INT_Mean >= ${S.STRONG_INTENTION_MIN}, 0 = thấp hơn`, (r) => (r.d.int_mean === null ? '' : (r.d.int_mean >= S.STRONG_INTENTION_MIN ? 1 : 0))]);

  // ---- Completion ----
  cols.push(['Rounds_Completed', 'Số Round Decision Check đã hoàn thành (0-5)', (r) => (r.eligible === 1 ? r.d.rounds_completed : '')]);
  cols.push(['Screening_Completed', '1 = đã trả lời đủ sàng lọc', (r) => (r.eligible === null || r.eligible === undefined ? 0 : 1)]);
  cols.push(['Campaign_Completed', '1 = hoàn thành phần Campaign Evaluation (người chưa tiếp cận: chỉ cần Câu 1-2)', (r) => (r.eligible === 1 ? flag(r.d.campaign_done) : '')]);
  cols.push(['Decision_Check_Completed', '1 = hoàn thành cả 5 Round', (r) => (r.eligible === 1 ? flag(r.d.decision_done) : '')]);
  cols.push(['Intention_Check_Completed', '1 = trả lời đủ INT1-INT3', (r) => (r.eligible === 1 ? flag(r.d.intention_done) : '')]);
  cols.push(['Survey_Completed', '1 = hoàn thành toàn bộ khảo sát', (r) => (r.status === 'completed' ? 1 : 0)]);

  // ---- Website Feedback ----
  cols.push(['WF1_Satisfaction', 'WF1. ' + F.wf1.label + ' (1 = Rất không hài lòng ... 5 = Rất hài lòng)', (r) => blank(A(r).wf1)]);
  cols.push(['WF2_Suggestion', 'WF2. ' + F.wf2.label, (r) => A(r).wf2 || '']);
  return cols;
}

function toTable(responses) {
  const cols = columns();
  const rows = responses.map((r) => {
    const rr = { ...r, d: derived(r.answers, r.rounds_done) };
    return cols.map((c) => c[2](rr));
  });
  return { header: cols.map((c) => c[0]), descriptions: cols.map((c) => c[1]), rows };
}

module.exports = { toTable, vnTime };
