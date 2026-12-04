'use strict';
// Kiểm tra, làm sạch câu trả lời và tính điểm phía máy chủ (không tin dữ liệu điểm từ trình duyệt).
const S = require('../public/shared/survey-config');

const F = S.fields;
const AWARE_ONLY = Object.keys(F).filter((k) => F[k].aware);
const ROUND_KEYS = S.ROUNDS.map((r) => r.key);
const ROUND_FIELDS = {};
S.ROUNDS.forEach((r) => { ROUND_FIELDS[r.key] = r.questions; });
const LOCKABLE = new Set([].concat(...S.ROUNDS.map((r) => r.questions)));
// Toàn bộ Câu 3-15 hỏi trước Decision Check (chỉ người chọn "Đã từng" ở Câu 2)
const CAMPAIGN_PRE = ['q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'q11', 'q12', 'q13', 'q14', 'q15'];
const CAMPAIGN_POST = [];
// Câu 2 = "Chưa từng" / "Không chắc": kết thúc khảo sát ngay sau Câu 2 (không làm Decision Check, Intention Check)
const SHORT_PATH = ['consent', 'email', 'age', 'location', 'bnpl', 'q2'];
const endsAtQ2 = (a) => a.q2 !== undefined && a.q2 !== 'yes';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function optionValues(f) {
  return new Set(f.options.map((o) => String(o.v)));
}

function cleanText(v) {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\u0000/g, '').trim().slice(0, S.TEXT_MAX);
  return t.length ? t : undefined;
}

/** Chỉ giữ lại các khóa và giá trị hợp lệ theo cấu hình khảo sát. */
function sanitizeAnswers(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of Object.keys(F)) {
    if (!(key in input)) continue;
    const f = F[key];
    const v = input[key];
    let clean;
    switch (f.type) {
      case 'bool':
        clean = v === true ? true : undefined;
        break;
      case 'text':
        clean = cleanText(v);
        break;
      case 'email':
        if (typeof v === 'string') {
          const e = v.trim().toLowerCase().slice(0, 254);
          if (EMAIL_RE.test(e)) clean = e;
        }
        break;
      case 'single':
        if (v !== null && v !== undefined && optionValues(f).has(String(v))) {
          clean = f.numeric ? Number(v) : String(v);
        }
        break;
      case 'multi':
        if (Array.isArray(v)) {
          const ok = optionValues(f);
          let arr = [...new Set(v.map(String).filter((x) => ok.has(x)))];
          // phương án loại trừ (ví dụ "Không nhớ rõ") không đi kèm phương án khác
          const ex = (f.exclusive || []).find((e) => arr.includes(e));
          if (ex && arr.length > 1) arr = arr.filter((x) => x !== ex);
          if (f.max && arr.length > f.max) arr = arr.slice(0, f.max);
          // giữ thứ tự như trong cấu hình
          arr.sort((a, b) => f.options.findIndex((o) => o.v === a) - f.options.findIndex((o) => o.v === b));
          if (arr.length) clean = arr;
        }
        break;
      case 'grid':
        if (v && typeof v === 'object') {
          const g = {};
          f.items.forEach((_, i) => {
            const n = Number(v[i + 1]);
            if (Number.isInteger(n) && n >= 1 && n <= f.options.length) g[i + 1] = n;
          });
          if (Object.keys(g).length) clean = g;
        }
        break;
    }
    if (clean !== undefined) out[key] = clean;
  }
  if (out.q2 !== 'yes') AWARE_ONLY.forEach((k) => delete out[k]);
  return out;
}

/** Giữ nguyên câu trả lời của các Round đã xác nhận (lưu lựa chọn đầu tiên, không cho sửa). */
function keepLocked(clean, prev, roundsDone) {
  (roundsDone || []).forEach((rk) => (ROUND_FIELDS[rk] || []).forEach((k) => {
    if (prev[k] === undefined) delete clean[k]; else clean[k] = prev[k];
  }));
  return clean;
}

/** null = chưa trả lời đủ 3 câu sàng lọc */
function eligibility(a) {
  if (!a.age || !a.location || !a.bnpl) return null;
  return a.age === '18-24' && a.location === 'yes' && a.bnpl === 'yes';
}

function isAnswered(key, a) {
  const f = F[key];
  const v = a[key];
  if (f.type === 'bool') return v === true;
  if (f.type === 'multi') return Array.isArray(v) && v.length > 0;
  if (f.type === 'grid') return !!v && f.items.every((_, i) => v[i + 1] !== undefined);
  return v !== undefined && v !== null && v !== '';
}

const missingIn = (keys, a) => keys.filter((k) => F[k].required && !(F[k].aware && a.q2 !== 'yes') && !isAnswered(k, a));
const roundComplete = (roundKey, a) => missingIn(ROUND_FIELDS[roundKey], a).length === 0;

/** Câu bắt buộc còn thiếu để hoàn thành khảo sát (không gồm phần Website Feedback). */
function missingRequired(a) {
  if (endsAtQ2(a)) return SHORT_PATH.filter((k) => !isAnswered(k, a));
  return Object.keys(F).filter((k) => {
    const f = F[k];
    if (!f.required) return false;
    if (f.aware && a.q2 !== 'yes') return false;
    return !isAnswered(k, a);
  });
}

const optScore = (key, v) => (v === undefined ? null : v === F[key].best ? 1 : 0);
const SCORE_KEYS = S.MAIN_ROUNDS.map((r) => r.questions[0]); // dc1-dc4

/** So khớp từ khóa không phân biệt dấu/hoa thường (gợi ý cho Admin khi mã hóa Câu 1, Câu 11). */
const fold = (s) => String(s || '').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
function mentions(text, keywords) {
  if (!text) return false;
  const t = fold(text);
  return keywords.some((k) => t.includes(fold(k)));
}

/**
 * Điểm và chỉ số dẫn xuất. Câu chưa trả lời / bị bỏ qua theo phân nhánh = null (không tính là 0).
 * Không làm tròn kết quả trung gian (chỉ làm tròn khi hiển thị).
 * roundsDone: danh sách Round đã xác nhận; events: mốc thời gian ({ dc_start, r1, ..., final, share, fanpage }).
 */
function derived(a, roundsDone, events) {
  const d = {};
  const done = Array.isArray(roundsDone) ? roundsDone : [];
  const ev = events || {};

  SCORE_KEYS.forEach((k) => { d[k + '_score'] = optScore(k, a[k]); });
  d.decision_score = SCORE_KEYS.every((k) => d[k + '_score'] !== null) ? SCORE_KEYS.reduce((s, k) => s + d[k + '_score'], 0) : null;

  // Final Round · DC5.1
  const sel = Array.isArray(a.dc51) && a.dc51.length ? a.dc51 : null;
  d.factor_count = sel ? S.CORE_OPTIONS.filter((v) => sel.includes(v)).length : null;
  d.full_selection = sel ? (d.factor_count === S.CORE_OPTIONS.length ? 1 : 0) : null;
  d.select_all = sel ? (S.INFO_OPTIONS.every((v) => sel.includes(v)) ? 1 : 0) : null;

  const ints = S.INT_ITEMS.map((it) => a[it.key]);
  d.int_mean = ints.every((x) => typeof x === 'number') ? ints.reduce((s, x) => s + x, 0) / ints.length : null;

  d.eval_mean = a.q9 && F.q9.items.every((_, i) => a.q9[i + 1] !== undefined)
    ? F.q9.items.reduce((s, _, i) => s + a.q9[i + 1], 0) / F.q9.items.length : null;
  d.understanding_correct = a.q13 ? (a.q13 === F.q13.best ? 1 : 0) : null;
  d.q1_suggest = a.q1 ? (mentions(a.q1, S.CAMPAIGN_KEYWORDS) ? 1 : 0) : null;
  d.q11_suggest = a.q11 ? (mentions(a.q11, S.MESSAGE_KEYWORDS) ? 1 : 0) : null;

  // Theo dõi hoàn thành
  d.rounds_completed = done.length;
  d.dc_started = !!ev.dc_start || done.length > 0;
  d.core_done = S.MAIN_ROUNDS.every((r) => done.includes(r.key));
  d.final_done = done.includes('final');
  d.full_dc_done = d.core_done && d.final_done;
  d.campaign_done = a.q2 === undefined ? false
    : a.q2 !== 'yes' ? true
      : missingIn(['q2', ...CAMPAIGN_PRE, ...CAMPAIGN_POST], a).length === 0;
  d.intention_done = d.int_mean !== null;

  // Thời gian từng Round (giây): từ lúc bắt đầu Round đến lúc xác nhận
  const secs = (from, to) => (from && to ? Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000)) : null);
  let prev = ev.dc_start;
  d.round_seconds = {};
  S.ROUNDS.forEach((r) => { d.round_seconds[r.key] = secs(prev, ev[r.key]); prev = ev[r.key]; });
  return d;
}

/** Trạng thái dữ liệu: Admin đặt (valid | review | invalid | test), nếu chưa đặt thì theo kết quả sàng lọc. */
function validityOf(r) {
  if (r.validity) return r.validity;
  return r.eligible === 1 ? 'valid' : r.eligible === 0 ? 'invalid' : null;
}
/** Phản hồi được tính vào phân tích: đạt sàng lọc và không bị đánh dấu Không hợp lệ / Dữ liệu thử nghiệm. */
const countable = (r) => r.eligible === 1 && r.validity !== 'invalid' && r.validity !== 'test';

module.exports = {
  S, validityOf, countable,
  sanitizeAnswers, keepLocked, eligibility, missingRequired, derived, isAnswered, roundComplete,
  mentions, EMAIL_RE, endsAtQ2, SCORE_KEYS, AWARE_ONLY, ROUND_KEYS, ROUND_FIELDS, LOCKABLE, CAMPAIGN_PRE, CAMPAIGN_POST
};
