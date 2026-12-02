'use strict';
// Kiểm tra, làm sạch câu trả lời và tính điểm phía máy chủ (không tin dữ liệu điểm từ trình duyệt).
const S = require('../public/shared/survey-config');

const F = S.fields;
const AWARE_ONLY = Object.keys(F).filter((k) => F[k].aware);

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

function missingRequired(a) {
  return Object.keys(F).filter((k) => {
    const f = F[k];
    if (!f.required) return false;
    if (f.aware && a.q2 !== 'yes') return false;
    return !isAnswered(k, a);
  });
}

const round2 = (x) => Math.round(x * 100) / 100;

function derived(a) {
  const d = {};
  let total = 0;
  let allRounds = true;
  for (const r of S.ROUNDS) {
    if (a[r.key]) {
      d[r.key + '_score'] = a[r.key] === r.best ? 1 : 0;
      total += d[r.key + '_score'];
    } else allRounds = false;
  }
  d.dc_score = allRounds ? total : null;
  const ints = S.INT_ITEMS.map((it) => a[it.key]);
  d.int_score = ints.every((x) => typeof x === 'number') ? round2(ints.reduce((s, x) => s + x, 0) / ints.length) : null;
  if (a.q8 && F.q8.items.every((_, i) => a.q8[i + 1] !== undefined)) {
    d.eval_mean = round2(F.q8.items.reduce((s, _, i) => s + a.q8[i + 1], 0) / F.q8.items.length);
  } else d.eval_mean = null;
  d.understanding_correct = a.q12 ? (a.q12 === F.q12.best ? 1 : 0) : null;
  return d;
}

module.exports = { sanitizeAnswers, eligibility, missingRequired, derived, AWARE_ONLY };
