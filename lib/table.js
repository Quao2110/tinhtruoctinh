'use strict';
// Chuyển phản hồi thành bảng phẳng (mỗi Response ID một dòng, mỗi câu hỏi / chỉ số một cột).
// Trình duyệt dùng bảng này để tạo file CSV / Excel. Câu bị bỏ qua theo logic phân nhánh để trống (NULL).
const S = require('../public/shared/survey-config');
const { derived, validityOf } = require('./survey');

const F = S.fields;
const label = (key, v) => {
  if (v === undefined || v === null) return '';
  const o = F[key].options.find((x) => String(x.v) === String(v));
  return o ? o.l : String(v);
};

// Giờ Việt Nam (UTC+7), định dạng YYYY-MM-DD HH:mm:ss
function vnTime(iso) {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
}
const arr = (v) => (Array.isArray(v) ? v : []);
const blank = (v) => (v === undefined || v === null ? '' : v);
const flag = (b) => (b === null || b === undefined ? '' : b ? 1 : 0);
const optText = (key) => F[key].options.map((o) => `${o.v} = ${o.l}`).join(' | ');

// Cột 0/1 tách riêng từng phương án của câu nhiều lựa chọn: có trong file xuất để phân tích, không gửi lên Google Sheet
const ONEHOT = { onehot: true };

/** Danh sách cột: [tên cột, mô tả, hàm lấy giá trị, tuỳ chọn { onehot, sheet: hàm lấy giá trị riêng cho Google Sheet }] */
function columns() {
  const A = (r) => r.answers;
  const aware = (r) => A(r).q2 === 'yes';
  const valid = (r) => r.eligible === 1;
  const VALIDITY = Object.fromEntries(S.VALIDITY.map((v) => [v.v, v.l]));
  const secs = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000)) : '');
  const cols = [
    // ---- 5.1 General Information ----
    ['Response_ID', 'Mã phản hồi duy nhất', (r) => r.id],
    ['Survey_Version', 'Phiên bản bảng hỏi', (r) => r.survey_version || 'v1'],
    ['Consent', 'Xác nhận tham gia (đã nhập “' + S.texts.consentPhrase + '”)', (r) => (A(r).consent === true ? 'Đồng ý' : '')],
    ['Email', 'S1. ' + F.email.label, (r) => A(r).email || ''],
    ['S2_Age_Group', 'S2. ' + F.age.label, (r) => label('age', A(r).age)],
    ['S3_Location_HCMC', 'S3. ' + F.location.label, (r) => label('location', A(r).location)],
    ['S4_BNPL_Experience', 'S4. ' + F.bnpl.label, (r) => label('bnpl', A(r).bnpl)],
    ['Eligibility', '1 = đủ điều kiện (đạt cả 3 tiêu chí sàng lọc), 0 = không đủ, trống = chưa sàng lọc', (r) => blank(r.eligible)],
    ['Start_Time', 'Thời gian bắt đầu (giờ Việt Nam)', (r) => vnTime(r.started_at)],
    ['Last_Activity_Time', 'Thời gian tương tác gần nhất (giờ Việt Nam)', (r) => vnTime(r.updated_at)],
    ['Completion_Time', 'Thời gian hoàn thành (giờ Việt Nam)', (r) => (r.status === 'completed' ? vnTime(r.completed_at) : '')],
    ['Duration_Seconds', 'Tổng thời gian thực hiện (giây), chỉ tính phản hồi hoàn thành', (r) => (r.status === 'completed' ? secs(r.started_at, r.completed_at) : '')],
    ['Response_Status', 'In progress = đang thực hiện; Incomplete = chưa hoàn thành (không hoạt động quá ' + S.ACTIVE_MINUTES + ' phút); Completed = hoàn thành; Ineligible = không đủ điều kiện', (r) => statusOf(r)],
    ['Traffic_Source', 'Nguồn truy cập (utm_source / src trên đường link, hoặc tên miền trang giới thiệu; direct = truy cập trực tiếp)', (r) => r.source || ''],
    ['Data_Validity', 'Hợp lệ / Không hợp lệ / Cần kiểm tra / Dữ liệu thử nghiệm (Admin có thể đổi)', (r) => VALIDITY[validityOf(r)] || ''],
    ['Last_Step', 'Màn hình cuối cùng trước khi dừng', (r) => r.last_step || ''],
    // ---- 5.2 Campaign Communication Evaluation ----
    ['Q1_Unaided_Recall_Text', 'Câu 1. ' + F.q1.label, (r) => A(r).q1 || ''],
    ['Q1_Coded_Awareness', 'Câu 1 mã hóa thủ công: 1 = nhận biết đúng chiến dịch, 0 = không, trống = chưa mã hóa', (r) => blank(r.coding && r.coding.q1)],
    ['Q2_Aided_Awareness', 'Câu 2. ' + F.q2.label, (r) => label('q2', A(r).q2)],
    ['Q3_Channels', 'Câu 3. ' + F.q3.label + ' (nhiều lựa chọn, phân tách bằng ;)', (r) => arr(A(r).q3).map((v) => label('q3', v)).join('; ')]
  ];
  S.CHANNELS.forEach((o) => cols.push([`Q3_Channel_${o.key}`, `Câu 3 - ${o.l} (1 = có chọn, 0 = không)`, (r) => (aware(r) && Array.isArray(A(r).q3) ? (A(r).q3.includes(o.v) ? 1 : 0) : ''), ONEHOT]));
  cols.push(['Q4_First_Touchpoint', 'Câu 4. ' + F.q4.label, (r) => label('q4', A(r).q4)]);
  cols.push(['Q5_Exposure_Frequency', 'Câu 5. ' + F.q5.label, (r) => label('q5', A(r).q5)]);
  cols.push(['Q6_Content', 'Câu 6. ' + F.q6.label + ' (nhiều lựa chọn, phân tách bằng ;)', (r) => arr(A(r).q6).map((v) => label('q6', v)).join('; ')]);
  S.CONTENT.forEach((o) => cols.push([`Q6_Content_${o.key}`, `Câu 6 - ${o.l} (1 = có chọn, 0 = không)`, (r) => (aware(r) && Array.isArray(A(r).q6) ? (A(r).q6.includes(o.v) ? 1 : 0) : ''), ONEHOT]));
  cols.push(['Q7_Most_Memorable', 'Câu 7. ' + F.q7.label, (r) => label('q7', A(r).q7)]);
  cols.push(['Q8_Campaign_Liking', 'Câu 8. Mức độ yêu thích (1 = Hoàn toàn không yêu thích ... 5 = Rất yêu thích)', (r) => blank(A(r).q8)]);
  S.EVAL_ITEMS.forEach((it, i) => cols.push([`CE${i + 1}`, `Câu 9.${i + 1} ${it} (1-7)`, (r) => blank(A(r).q9 && typeof A(r).q9 === 'object' ? A(r).q9[i + 1] : '')]));
  cols.push(['Q10_Impression', 'Câu 10. ' + F.q10.label, (r) => A(r).q10 || '']);
  cols.push(['Q11_Tagline_Recall_Text', 'Câu 11. ' + F.q11.label, (r) => A(r).q11 || '']);
  cols.push(['Q11_Coded_Recall', 'Câu 11 mã hóa thủ công: 1 = ghi nhớ đúng tagline, 0 = không, trống = chưa mã hóa', (r) => blank(r.coding && r.coding.q11)]);
  cols.push(['Q12_Tagline_Recognition', 'Câu 12. ' + F.q12.label, (r) => label('q12', A(r).q12)]);
  cols.push(['Q13_Message_Understanding', 'Câu 13. Phương án chọn: ' + optText('q13'), (r) => A(r).q13 || '']);
  cols.push(['Q13_Correct', `Câu 13. 1 = chọn đúng thông điệp (${F.q13.best}), 0 = khác`, (r) => blank(r.d.understanding_correct)]);
  cols.push(['Q14_Message_Relevance', 'Câu 14. Mức độ ý nghĩa (1 = Hoàn toàn không có ý nghĩa ... 5 = Rất có ý nghĩa)', (r) => blank(A(r).q14)]);
  cols.push(['Q15_Improvement_Suggestion', 'Câu 15. ' + F.q15.label, (r) => A(r).q15 || '']);

  // ---- 5.3 Decision Check & Intention Check ----
  S.MAIN_ROUNDS.forEach((rd) => {
    const key = rd.questions[0];
    const code = key.toUpperCase();
    cols.push([`${code}_Answer`, `Round ${rd.num} - ${code}. ${F[key].label} | ${optText(key)}`, (r) => A(r)[key] || '']);
    cols.push([`${code}_Score`, `${code}: 1 = chọn ${F[key].best} (${rd.measure}), 0 = khác`, (r) => blank(r.d[key + '_score'])]);
  });
  cols.push(['Decision_Check_Score', 'Decision Check Score = DC1 + DC2 + DC3 + DC4 (0-4); trống nếu chưa hoàn thành DC1-DC4', (r) => blank(r.d.decision_score)]);
  cols.push(['DC5_1_Selected_Options', 'DC5.1. ' + F.dc51.label + ' (mã phương án, phân tách bằng ;)', (r) => arr(A(r).dc51).join('; '), { sheet: (r) => arr(A(r).dc51).map((v) => `${v}. ${label('dc51', v)}`).join('; ') }]);
  F.dc51.options.forEach((o) => cols.push([`DC5_1_${o.key}`, `DC5.1 - ${o.l} (1 = có chọn, 0 = không)${o.factor ? ' [yếu tố trọng tâm]' : o.unsure ? ' [không chắc chắn]' : ' [thông tin bổ trợ]'}`, (r) => (Array.isArray(A(r).dc51) ? (A(r).dc51.includes(o.v) ? 1 : 0) : ''), ONEHOT]));
  cols.push(['DC5_1_Factor_Count', 'Số yếu tố trọng tâm được chọn (F01, F03, F05, F07): 0-4', (r) => blank(r.d.factor_count)]);
  cols.push(['Full_4_Factor_Selection', '1 = chọn đủ F01, F03, F05, F07; 0 = thiếu ít nhất một; trống = chưa trả lời DC5.1', (r) => blank(r.d.full_selection)]);
  cols.push(['Select_All', '1 = chọn tất cả tám phương án thông tin (F01-F08); 0 = không; trống = chưa trả lời', (r) => blank(r.d.select_all)]);
  cols.push(['DC5_2_Purchase_Decision', 'DC5.2. ' + F.dc52.label + ' | ' + optText('dc52'), (r) => A(r).dc52 || '']);
  S.INT_ITEMS.forEach((it) => cols.push([it.code, `${it.l} (1-7)`, (r) => blank(A(r)[it.key])]));
  cols.push(['INT_Mean', 'INT_Mean = (INT1 + INT2 + INT3) / 3; trống nếu chưa đủ 3 biến', (r) => blank(r.d.int_mean)]);

  // ---- 5.4 Completion Tracking ----
  cols.push(['Decision_Check_Started', '1 = người đủ điều kiện đã bắt đầu Round 1', (r) => (valid(r) ? flag(r.d.dc_started) : '')]);
  cols.push(['Core_Rounds_Completed', '1 = hoàn thành DC1-DC4', (r) => (valid(r) ? flag(r.d.core_done) : '')]);
  cols.push(['Final_Round_Completed', '1 = hoàn thành DC5.1 và DC5.2', (r) => (valid(r) ? flag(r.d.final_done) : '')]);
  cols.push(['Full_Decision_Check_Completed', '1 = hoàn thành Round 1-4 và Final Round', (r) => (valid(r) ? flag(r.d.full_dc_done) : '')]);
  cols.push(['Intention_Completed', '1 = hoàn thành INT1-INT3', (r) => (valid(r) ? flag(r.d.intention_done) : '')]);
  cols.push(['Survey_Completed', '1 = hoàn thành tất cả câu hỏi bắt buộc theo phân nhánh', (r) => (r.status === 'completed' ? 1 : 0)]);

  // ---- 5.5 Website Performance & Feedback ----
  cols.push(['WF1_Satisfaction', 'WF1. ' + F.wf1.label + ' (1 = Rất không hài lòng ... 5 = Rất hài lòng)', (r) => blank(A(r).wf1)]);
  cols.push(['WF2_Suggestion', 'WF2. ' + F.wf2.label, (r) => A(r).wf2 || '']);
  S.ROUNDS.forEach((rd) => cols.push([`${rd.final ? 'Final_Round' : 'Round' + rd.num}_Duration_Seconds`, `Thời gian thực hiện ${rd.final ? 'Final Round' : 'Round ' + rd.num} (giây)`, (r) => blank(r.d.round_seconds[rd.key])]));
  cols.push(['Drop_off_Screen', 'Bước cuối cùng trước khi bỏ dở (chỉ với phản hồi chưa hoàn thành, không hoạt động quá ' + S.ACTIVE_MINUTES + ' phút)', (r) => (statusOf(r) === 'Incomplete' ? r.last_step || '' : '')]);
  cols.push(['Share_Click', '1 = có bấm Chia sẻ website', (r) => (r.events && r.events.share ? 1 : 0)]);
  cols.push(['Fanpage_Click', '1 = có bấm Về Fanpage chiến dịch', (r) => (r.events && r.events.fanpage ? 1 : 0)]);
  return cols;
}

/** Trạng thái phản hồi theo brief: đang thực hiện / chưa hoàn thành (bỏ dở) / hoàn thành */
function statusOf(r) {
  if (r.status === 'completed') return 'Completed';
  if (r.status === 'invalid') return 'Ineligible';
  const idle = (Date.now() - new Date(r.updated_at || r.started_at).getTime()) / 60000;
  return idle > S.ACTIVE_MINUTES ? 'Incomplete' : 'In progress';
}

/* Tiêu đề cột trên Google Sheet: cột câu hỏi dùng nguyên văn câu hỏi gốc, cột hệ thống / chỉ số tính toán giữ mã. */
const COMPUTED = /(_Coded_|_Correct$|_Score$|_Count$|_Selection$|^Select_All$)/;
const QUESTION_DESC = /^(S\d\. |Câu \d+(\.\d+)?[. ]|Câu \d+ - |Round \d - |DC5\.[12][. ]|DC5\.1 - |WF\d\. )/;
function sheetHeaders(header, descriptions) {
  const OVERRIDE = {
    Q8_Campaign_Liking: 'Câu 8. ' + F.q8.label,
    Q13_Message_Understanding: 'Câu 13. ' + F.q13.label,
    Q14_Message_Relevance: 'Câu 14. ' + F.q14.label
  };
  S.INT_ITEMS.forEach((it) => { OVERRIDE[it.code] = `${it.code}. ${it.l}`; });
  const seen = new Set();
  return header.map((name, i) => {
    let h = name;
    const desc = descriptions[i] || '';
    if (OVERRIDE[name]) h = OVERRIDE[name];
    else if (!COMPUTED.test(name) && QUESTION_DESC.test(desc)) h = desc.split(' | ')[0].replace(/\s\((nhiều lựa chọn|mã phương án)[^)]*\)$/, '');
    if (seen.has(h)) h = `${h} [${name}]`;
    seen.add(h);
    return h;
  });
}

// forSheet: bỏ các cột 0/1 theo từng phương án, mỗi câu nhiều lựa chọn chỉ còn một cột gom các đáp án (phân tách bằng ;)
function toTable(responses, forSheet) {
  const cols = columns().filter((c) => !(forSheet && c[3] && c[3].onehot));
  const rows = responses.map((r) => {
    const rr = { ...r, d: derived(r.answers, r.rounds_done, r.events) };
    return cols.map((c) => (forSheet && c[3] && c[3].sheet ? c[3].sheet : c[2])(rr));
  });
  return { header: cols.map((c) => c[0]), descriptions: cols.map((c) => c[1]), rows };
}

module.exports = { toTable, sheetHeaders, vnTime, statusOf };
