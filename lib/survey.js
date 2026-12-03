'use strict';
// Kiểm tra, làm sạch câu trả lời và tính điểm phía máy chủ (không tin dữ liệu điểm từ trình duyệt).
const S = require('../public/shared/survey-config');

const F = S.fields;
const AWARE_ONLY = Object.keys(F).filter((k) => F[k].aware);
const ROUND_KEYS = S.ROUNDS.map((r) => r.key);
const ROUND_FIELDS = {};
S.ROUNDS.forEach((r) => { ROUND_FIELDS[r.key] = r.questions; });
const LOCKABLE = new Set([].concat(...S.ROUNDS.map((r) => r.questions)));
const CAMPAIGN_PRE = ['q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10']; // trước Decision Check
const CAMPAIGN_POST = ['q11', 'q12', 'q13'];                             // sau Intention Check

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
  return Object.keys(F).filter((k) => {
    const f = F[k];
    if (!f.required) return false;
    if (f.aware && a.q2 !== 'yes') return false;
    return !isAnswered(k, a);
  });
}

const round2 = (x) => Math.round(x * 100) / 100;
const optScore = (key, v) => (v === undefined ? null : v === F[key].best ? 1 : 0);

/** So khớp từ khóa không phân biệt dấu/hoa thường. */
const fold = (s) => String(s || '').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
function mentions(text, keywords) {
  if (!text) return false;
  const t = fold(text);
  return keywords.some((k) => t.includes(fold(k)));
}
// Ghi nhớ thông điệp: câu trả lời có cả "tính" và "ting" (ví dụ "Sau tiếng TING, bạn đã TÍNH gì chưa")
function mentionsMessage(text) {
  if (!text) return false;
  const t = fold(text);
  return /(^|[^a-z])ting([^a-z]|$)/.test(t) && /(^|[^a-z])tinh([^a-z]|$)/.test(t);
}

/**
 * Điểm và chỉ số dẫn xuất. Câu bị bỏ qua (theo logic phân nhánh hoặc chưa làm) = null, không tính là 0.
 * roundsDone: danh sách Round đã xác nhận.
 */
function derived(a, roundsDone) {
  const d = {};
  const done = Array.isArray(roundsDone) ? roundsDone : [];

  Object.keys(F).filter((k) => F[k].score).forEach((k) => { d[k + '_score'] = optScore(k, a[k]); });
  const decisionKeys = Object.keys(F).filter((k) => F[k].score === 'decision');
  const calcKeys = Object.keys(F).filter((k) => F[k].score === 'calc');
  const sum = (keys) => (keys.every((k) => d[k + '_score'] !== null) ? keys.reduce((s, k) => s + d[k + '_score'], 0) : null);
  d.decision_score = sum(decisionKeys);
  d.calculation_score = sum(calcKeys);
  d.dc5c_count = Array.isArray(a.dc5c) ? a.dc5c.length : null;
  d.integrated_score = Array.isArray(a.dc5c)
    ? a.dc5c.reduce((s, v) => s + ((F.dc5c.options.find((o) => o.v === v) || {}).pts || 0), 0)
    : null;

  const ints = S.INT_ITEMS.map((it) => a[it.key]);
  d.int_mean = ints.every((x) => typeof x === 'number') ? round2(ints.reduce((s, x) => s + x, 0) / ints.length) : null;

  if (a.q8 && F.q8.items.every((_, i) => a.q8[i + 1] !== undefined)) {
    d.eval_mean = round2(F.q8.items.reduce((s, _, i) => s + a.q8[i + 1], 0) / F.q8.items.length);
  } else d.eval_mean = null;
  d.understanding_correct = a.q12 ? (a.q12 === F.q12.best ? 1 : 0) : null;
  d.unaided_awareness = a.q2 ? (mentions(a.q1, S.CAMPAIGN_KEYWORDS) ? 1 : 0) : null;
  d.message_recall = a.q2 === 'yes' && a.q3 ? (mentionsMessage(a.q10) ? 1 : 0) : null;

  d.rounds_completed = done.length;
  d.main_rounds_done = S.MAIN_ROUNDS.every((r) => done.includes(r.key));
  d.decision_done = d.main_rounds_done && done.includes('final');
  d.campaign_done = a.q2 === undefined ? false
    : a.q2 !== 'yes' ? true
      : missingIn(['q2', ...CAMPAIGN_PRE, ...CAMPAIGN_POST], a).length === 0;
  d.intention_done = d.int_mean !== null;
  return d;
}

module.exports = {
  sanitizeAnswers, keepLocked, eligibility, missingRequired, derived, isAnswered, roundComplete,
  mentions, AWARE_ONLY, ROUND_KEYS, ROUND_FIELDS, LOCKABLE, CAMPAIGN_PRE, CAMPAIGN_POST
};
