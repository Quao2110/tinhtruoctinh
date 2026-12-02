'use strict';
// Các chỉ số cho Admin Dashboard. Phân tích chiến dịch / Decision / Intention dựa trên phản hồi
// hợp lệ đã hoàn thành (status = completed).
const S = require('../public/shared/survey-config');
const { derived } = require('./survey');

const F = S.fields;
const round = (x, d = 2) => (x === null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const mean = (arr) => (arr.length ? round(arr.reduce((s, x) => s + x, 0) / arr.length) : null);
const pct = (n, d) => (d ? round((n / d) * 100, 1) : null);

/** Phân bố một câu chọn một / chọn nhiều: [{v, label, n, pct}] */
function dist(rows, key, base = rows.length) {
  const counts = {};
  rows.forEach((r) => {
    const v = r.answers[key];
    (Array.isArray(v) ? v : v === undefined ? [] : [v]).forEach((x) => { counts[x] = (counts[x] || 0) + 1; });
  });
  return F[key].options.map((o) => ({ v: o.v, label: o.l, n: counts[o.v] || 0, pct: pct(counts[o.v] || 0, base) }));
}

function groupStats(rows) {
  const dc = rows.map((r) => r.d.dc_score).filter((x) => x !== null);
  const int = rows.map((r) => r.d.int_score).filter((x) => x !== null);
  return {
    n: rows.length,
    dcMean: mean(dc),
    intMean: mean(int),
    positiveRate: pct(int.filter((x) => x >= S.POSITIVE_INTENTION_MIN).length, int.length)
  };
}

function buildSummary(all, visits) {
  const rows = all.map((r) => ({ ...r, d: derived(r.answers) }));
  const completed = rows.filter((r) => r.status === 'completed');
  const n = completed.length;

  const overview = {
    visits,
    starts: rows.length,
    valid: rows.filter((r) => r.eligible === 1).length,
    invalid: rows.filter((r) => r.eligible === 0).length,
    completed: n,
    incomplete: rows.filter((r) => r.status === 'in_progress').length,
    validIncomplete: rows.filter((r) => r.status === 'in_progress' && r.eligible === 1).length
  };
  overview.completionRate = pct(n, overview.valid);

  // ---- Campaign ----
  const aware = completed.filter((r) => r.answers.q2 === 'yes');
  const na = aware.length;
  const evalItems = S.EVAL_ITEMS.map((text, i) => ({
    text,
    mean: mean(aware.map((r) => r.answers.q8 && r.answers.q8[i + 1]).filter((x) => typeof x === 'number'))
  }));
  const campaign = {
    base: n,
    awareBase: na,
    awarenessRate: pct(na, n),
    awareness: dist(completed, 'q2'),
    unaidedRecall: { n: completed.filter((r) => r.answers.q1).length, pct: pct(completed.filter((r) => r.answers.q1).length, n) },
    channels: dist(aware, 'q3', na),
    firstChannel: dist(aware, 'q4', na),
    content: dist(aware, 'q5', na),
    contentRecall: dist(aware, 'q6', na),
    likingMean: mean(aware.map((r) => r.answers.q7).filter((x) => typeof x === 'number')),
    liking: dist(aware, 'q7', na),
    evalItems,
    evalMean: mean(aware.map((r) => r.d.eval_mean).filter((x) => x !== null)),
    taglineRecall: { n: aware.filter((r) => r.answers.q10).length, pct: pct(aware.filter((r) => r.answers.q10).length, na) },
    messageRecognition: dist(aware, 'q11', na),
    messageRecallRate: pct(aware.filter((r) => r.answers.q11 === 'yes').length, na),
    understanding: dist(aware, 'q12', na),
    understandingRate: pct(aware.filter((r) => r.answers.q12 === F.q12.best).length, na),
    relevanceMean: mean(aware.map((r) => r.answers.q13).filter((x) => typeof x === 'number')),
    relevance: dist(aware, 'q13', na)
  };

  // ---- Decision Check ----
  const decision = {
    base: n,
    mean: mean(completed.map((r) => r.d.dc_score).filter((x) => x !== null)),
    distribution: [0, 1, 2, 3, 4].map((s) => {
      const c = completed.filter((r) => r.d.dc_score === s).length;
      return { score: s, n: c, pct: pct(c, n) };
    }),
    rounds: S.ROUNDS.map((rd) => ({
      key: rd.key,
      code: rd.code,
      title: rd.title,
      rate: pct(completed.filter((r) => r.answers[rd.key] === rd.best).length, n),
      choices: dist(completed, rd.key)
    }))
  };

  // ---- Intention ----
  const intScores = completed.map((r) => r.d.int_score).filter((x) => x !== null);
  const intention = {
    base: n,
    items: S.INT_ITEMS.map((it) => ({ code: it.code, text: it.l, mean: mean(completed.map((r) => r.answers[it.key]).filter((x) => typeof x === 'number')) })),
    mean: mean(intScores),
    positiveRate: pct(intScores.filter((x) => x >= S.POSITIVE_INTENTION_MIN).length, intScores.length),
    positiveMin: S.POSITIVE_INTENTION_MIN
  };

  // ---- Audience ----
  const screened = rows.filter((r) => r.answers.age);
  const groups = [
    { key: 'yes', label: 'Đã tiếp cận' },
    { key: 'no', label: 'Chưa tiếp cận' },
    { key: 'unsure', label: 'Không chắc/Không nhớ' }
  ];
  const notAware = completed.filter((r) => r.answers.q2 !== 'yes');
  const audience = {
    screenedBase: screened.length,
    age: dist(screened, 'age'),
    location: dist(rows.filter((r) => r.answers.location), 'location'),
    bnpl: dist(rows.filter((r) => r.answers.bnpl), 'bnpl'),
    exposure: groups.map((g) => {
      const c = completed.filter((r) => r.answers.q2 === g.key).length;
      return { label: g.label, n: c, pct: pct(c, n) };
    }),
    comparison: [
      ...groups.map((g) => ({ label: g.label, ...groupStats(completed.filter((r) => r.answers.q2 === g.key)) })),
      { label: 'Chưa tiếp cận + Không nhớ (gộp)', ...groupStats(notAware) },
      { label: 'Tất cả', ...groupStats(completed) }
    ]
  };

  return { generatedAt: new Date().toISOString(), overview, campaign, decision, intention, audience };
}

module.exports = { buildSummary };
