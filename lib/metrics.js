'use strict';
// Các chỉ số cho Admin Dashboard (brief v2, mục A-H).
// - Chỉ tính phản hồi hợp lệ: đạt sàng lọc và không bị Admin đánh dấu Không hợp lệ / Dữ liệu thử nghiệm.
// - Câu bị bỏ qua theo phân nhánh hoặc chưa trả lời không tính vào mẫu số.
// - Không làm tròn kết quả trung gian; số liệu trả về làm tròn 2 chữ số thập phân. null = N/A.
const S = require('../public/shared/survey-config');
const { derived, isAnswered, countable, validityOf, CAMPAIGN_PRE, CAMPAIGN_POST } = require('./survey');

const F = S.fields;
const round = (x, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const avg = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);
const mean = (arr) => round(avg(arr));
const sd = (arr) => {
  if (arr.length < 2) return null;
  const m = avg(arr);
  return round(Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1)));
};
const pct = (n, d) => (d ? round((n / d) * 100) : null);
const count = (rows, fn) => rows.filter(fn).length;
const rate = (rows, fn) => { const n = count(rows, fn); return { n, base: rows.length, pct: pct(n, rows.length) }; };
const nums = (rows, fn) => rows.map(fn).filter((x) => typeof x === 'number' && Number.isFinite(x));
const stat = (arr) => ({ n: arr.length, mean: mean(arr), sd: sd(arr) });

/** Phân bố một câu chọn một / chọn nhiều trên tập người đã trả lời: [{v, code, label, n, pct}] */
function dist(rows, key, extra) {
  const counts = {};
  rows.forEach((r) => {
    const v = r.answers[key];
    (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).forEach((x) => { counts[x] = (counts[x] || 0) + 1; });
  });
  return F[key].options.map((o) => ({ v: o.v, code: o.key || String(o.v), label: o.l, n: counts[o.v] || 0, pct: pct(counts[o.v] || 0, rows.length), ...(extra ? extra(o) : {}) }));
}
const answered = (rows, key) => rows.filter((r) => isAnswered(key, r.answers));
const texts = (rows, key, codeKey) => rows
  .filter((r) => r.answers[key])
  .map((r) => ({
    id: r.id, text: r.answers[key], at: r.started_at,
    ...(codeKey ? { coded: r.coding && (r.coding[codeKey] === 0 || r.coding[codeKey] === 1) ? r.coding[codeKey] : null, suggest: r.d[codeKey + '_suggest'] } : {})
  }))
  .slice(0, 500);
const isActive = (r) => (Date.now() - new Date(r.updated_at || r.started_at).getTime()) / 60000 <= S.ACTIVE_MINUTES;

/** Một câu hỏi trong mục C: văn bản gốc, phương án, n và % trên số người đã trả lời câu đó */
function question(code, key, rows, extra) {
  const f = F[key];
  const base = answered(rows, key);
  const q = { code, key, label: f.label, type: f.type, eligible: rows.length, base: base.length };
  if (f.type === 'single' || f.type === 'multi') q.options = dist(base, key, extra);
  if (f.numeric) Object.assign(q, stat(nums(base, (r) => r.answers[key])));
  if (f.type === 'grid') {
    q.items = f.items.map((text, i) => {
      const vals = nums(rows, (r) => r.answers[key] && r.answers[key][i + 1]);
      return { code: `CE${i + 1}`, text, ...stat(vals) };
    });
    q.overall = stat(nums(base, (r) => r.d.eval_mean));
  }
  return q;
}

/** Mã hóa thủ công Câu 1 / Câu 10: chỉ tính trên các câu trả lời đã được Admin mã hóa */
function coding(rows, key) {
  const wrote = rows.filter((r) => r.answers[key]);
  const coded = wrote.filter((r) => r.coding && (r.coding[key] === 0 || r.coding[key] === 1));
  const yes = count(coded, (r) => r.coding[key] === 1);
  return {
    base: rows.length, wrote: wrote.length, coded: coded.length, pending: wrote.length - coded.length,
    yes, pct: pct(yes, coded.length),
    suggested: count(wrote, (r) => r.d[key + '_suggest'] === 1)
  };
}

function buildSummary(all, visits, baseline) {
  const rows = all.map((r) => ({ ...r, d: derived(r.answers, r.rounds_done, r.events) }));
  const valid = rows.filter(countable);
  const completed = valid.filter((r) => r.status === 'completed');

  /* ---------- A. Hai chỉ số trọng tâm ---------- */
  const dc51 = valid.filter((r) => r.d.full_selection !== null);
  const intDone = valid.filter((r) => r.d.intention_done);
  const intVals = intDone.map((r) => r.d.int_mean);
  const headline = {
    fullSelection: rate(dc51, (r) => r.d.full_selection === 1),
    intentionMean: { value: mean(intVals), sd: sd(intVals), base: intDone.length }
  };

  /* ---------- B. KPI & Tổng quan ---------- */
  const dcStarted = valid.filter((r) => r.d.dc_started);
  const fullDc = valid.filter((r) => r.d.full_dc_done);
  const notDone = valid.filter((r) => r.status !== 'completed');
  const validity = {};
  rows.forEach((r) => { const v = validityOf(r) || 'none'; validity[v] = (validity[v] || 0) + 1; });
  const overview = {
    visits,
    starts: rows.length,
    valid: valid.length,
    ineligible: count(rows, (r) => r.eligible === 0),
    notScreened: count(rows, (r) => r.eligible === null || r.eligible === undefined),
    excluded: count(rows, (r) => r.eligible === 1 && !countable(r)),
    review: count(valid, (r) => r.validity === 'review'),
    validity: S.VALIDITY.map((v) => ({ v: v.v, label: v.l, n: validity[v.v] || 0 })),
    dcStarted: dcStarted.length,
    coreDone: count(valid, (r) => r.d.core_done),
    finalDone: count(valid, (r) => r.d.final_done),
    fullDcDone: fullDc.length,
    intentionDone: intDone.length,
    campaignDone: count(valid, (r) => r.d.campaign_done),
    completed: completed.length,
    inProgress: count(notDone, isActive),
    incomplete: count(notDone, (r) => !isActive(r)),
    completionRate: pct(completed.length, valid.length),
    kpi: [
      { key: 'dcParticipants', label: 'Decision Check Participants', desc: 'Người đủ điều kiện đã bắt đầu Round 1', target: S.KPI.dcParticipants, n: dcStarted.length, pct: pct(dcStarted.length, S.KPI.dcParticipants) },
      { key: 'fullDecisionCheck', label: 'Full Decision Check Participants', desc: 'Hoàn thành DC1-DC4, DC5.1 và DC5.2', target: S.KPI.fullDecisionCheck, n: fullDc.length, pct: pct(fullDc.length, S.KPI.fullDecisionCheck) }
    ]
  };

  /* ---------- C. Campaign Communication (Câu 1 - Câu 13) ---------- */
  const camp = valid.filter((r) => r.answers.q2 !== undefined);
  const aware = camp.filter((r) => r.answers.q2 === 'yes');
  const campaign = {
    base: camp.length,
    awareBase: aware.length,
    questions: [
      question('Câu 1', 'q1', camp),
      question('Câu 2', 'q2', camp),
      question('Câu 3', 'q3', aware),
      question('Câu 4', 'q4', aware),
      question('Câu 5', 'q5', aware),
      question('Câu 6', 'q6', aware),
      question('Câu 7', 'q7', aware),
      question('Câu 8', 'q8', aware),
      question('Câu 9', 'q9', aware),
      question('Câu 10', 'q10', aware),
      question('Câu 11', 'q11', aware),
      question('Câu 12', 'q12', aware, (o) => ({ best: o.v === F.q12.best })),
      question('Câu 13', 'q13', aware)
    ],
    q1Coding: coding(camp, 'q1'),
    q10Coding: coding(aware, 'q10'),
    understanding: rate(answered(aware, 'q12'), (r) => r.answers.q12 === F.q12.best),
    openEnded: { q1: texts(camp, 'q1', 'q1'), q9: texts(aware, 'q9'), q10: texts(aware, 'q10', 'q10') },
    pre: CAMPAIGN_PRE, post: CAMPAIGN_POST
  };

  /* ---------- D. Decision Check ---------- */
  const core = valid.filter((r) => r.d.decision_score !== null);
  const scores = core.map((r) => r.d.decision_score);
  const decision = {
    base: core.length,
    started: dcStarted.length,
    factors: S.MAIN_ROUNDS.map((rd) => {
      const key = rd.questions[0];
      const base = valid.filter((r) => r.d[key + '_score'] !== null);
      return { round: rd.num, code: key.toUpperCase(), key, name: rd.factorName, measure: rd.measure, ...rate(base, (r) => r.d[key + '_score'] === 1) };
    }),
    mean: mean(scores),
    sd: sd(scores),
    perfect: rate(core, (r) => r.d.decision_score === 4),
    atLeast3: rate(core, (r) => r.d.decision_score >= 3),
    distribution: [0, 1, 2, 3, 4].map((s) => ({ score: s, ...rate(core, (r) => r.d.decision_score === s) })),
    rounds: S.MAIN_ROUNDS.map((rd) => {
      const key = rd.questions[0];
      const base = answered(valid, key);
      return {
        round: rd.num, title: rd.title, factor: rd.factorName, measure: rd.measure,
        character: rd.character, say: rd.say, product: rd.product, context: rd.context, tables: rd.tables, note: rd.note,
        code: key.toUpperCase(), key, label: F[key].label, best: F[key].best, base: base.length,
        options: dist(base, key, (o) => ({ best: o.v === F[key].best }))
      };
    })
  };

  /* ---------- E. Final Round ---------- */
  const optRows = dist(dc51, 'dc51', (o) => ({ core: !!o.factor, unsure: !!o.unsure, factor: o.factor || null }));
  const dc52 = answered(valid, 'dc52');
  const finalRound = {
    base: dc51.length,
    label: F.dc51.label,
    core: optRows.filter((o) => o.core),
    supporting: optRows.filter((o) => !o.core && !o.unsure),
    unsure: optRows.filter((o) => o.unsure),
    full: headline.fullSelection,
    factorMean: mean(dc51.map((r) => r.d.factor_count)),
    factorCount: [0, 1, 2, 3, 4].map((s) => ({ score: s, ...rate(dc51, (r) => r.d.factor_count === s) })),
    selectAll: rate(dc51, (r) => r.d.select_all === 1),
    decision: { label: F.dc52.label, base: dc52.length, options: dist(dc52, 'dc52') }
  };

  /* ---------- F. Intention Check ---------- */
  const b = baseline || {};
  const diff = (now, before) => (now === null || before === null || before === undefined ? null : round(now - before));
  const items = S.INT_ITEMS.map((it) => {
    const base = answered(valid, it.key);
    const s = stat(nums(base, (r) => r.answers[it.key]));
    return { code: it.code, key: it.key, text: it.l, ...s, dist: dist(base, it.key), baseline: b[it.key] ?? null, diff: diff(s.mean, b[it.key]) };
  });
  const intention = {
    base: intDone.length,
    overall: { ...stat(intVals), baseline: b.overall ?? null, diff: diff(mean(intVals), b.overall) },
    items,
    overallDist: [1, 2, 3, 4, 5, 6, 7].map((v) => ({ v, label: v === 7 ? '[7]' : `[${v}, ${v + 1})`, ...rate(intDone, (r) => r.d.int_mean >= v && (v === 7 ? r.d.int_mean === 7 : r.d.int_mean < v + 1)) })),
    baseline: { int1: b.int1 ?? null, int2: b.int2 ?? null, int3: b.int3 ?? null, overall: b.overall ?? null, n: b.n ?? null }
  };

  /* ---------- G. So sánh ---------- */
  const group = (grp) => {
    const sc = nums(grp, (r) => r.d.decision_score);
    const fs = grp.filter((r) => r.d.full_selection !== null);
    const iv = nums(grp, (r) => r.d.int_mean);
    return {
      n: grp.length,
      dcN: sc.length, dcMean: mean(sc), perfect: pct(count(grp, (r) => r.d.decision_score === 4), sc.length),
      fsN: fs.length, fullSelection: pct(count(fs, (r) => r.d.full_selection === 1), fs.length),
      intN: iv.length, intMean: mean(iv), intSd: sd(iv)
    };
  };
  const comparisons = {
    byExposure: F.q2.options.map((o) => ({ v: o.v, label: o.l, ...group(valid.filter((r) => r.answers.q2 === o.v)) })),
    bySelection: [
      { v: 1, label: 'Chọn đủ 4 yếu tố trọng tâm' },
      { v: 0, label: 'Chưa chọn đủ 4 yếu tố' }
    ].map((g) => ({ ...g, ...group(valid.filter((r) => r.d.full_selection === g.v)) })),
    byScore: [0, 1, 2, 3, 4].map((s) => ({ score: s, label: `${s}/4`, ...group(valid.filter((r) => r.d.decision_score === s)) }))
  };

  /* ---------- H. Website ---------- */
  const wf = answered(completed, 'wf1');
  const durations = completed.map((r) => (new Date(r.completed_at) - new Date(r.started_at)) / 1000).filter((x) => x > 0);
  const sorted = durations.slice().sort((a, c) => a - c);
  const abandoned = notDone.filter((r) => !isActive(r));
  const steps = {};
  abandoned.forEach((r) => { const k = r.last_step || 'unknown'; steps[k] = (steps[k] || 0) + 1; });
  const srcBase = rows.filter((r) => r.validity !== 'test');
  const website = {
    wf1: { base: wf.length, ...stat(wf.map((r) => r.answers.wf1)), dist: dist(wf, 'wf1') },
    comments: texts(completed, 'wf2'),
    avgSeconds: durations.length ? Math.round(avg(durations)) : null,
    medianSeconds: sorted.length ? Math.round(sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null,
    durationBase: durations.length,
    rounds: S.ROUNDS.map((rd) => {
      const v = nums(valid, (r) => r.d.round_seconds[rd.key]);
      return { key: rd.key, label: rd.final ? 'Final Round' : `Round ${rd.num}`, n: v.length, avgSeconds: v.length ? Math.round(avg(v)) : null };
    }),
    dropBase: valid.length,
    dropped: abandoned.length,
    dropRate: pct(abandoned.length, valid.length),
    active: notDone.length - abandoned.length,
    dropOff: Object.entries(steps).map(([step, n]) => ({ step, n, pct: pct(n, abandoned.length) })).sort((a, c) => c.n - a.n),
    sources: Object.entries(srcBase.reduce((m, r) => { const k = r.source || 'direct'; m[k] = (m[k] || 0) + 1; return m; }, {}))
      .sort((a, c) => c[1] - a[1]).map(([label, n]) => ({ label, n, pct: pct(n, srcBase.length) })),
    share: rate(valid, (r) => !!(r.events && r.events.share)),
    fanpage: rate(valid, (r) => !!(r.events && r.events.fanpage)),
    shareCompleted: rate(completed, (r) => !!(r.events && r.events.share)),
    fanpageCompleted: rate(completed, (r) => !!(r.events && r.events.fanpage))
  };

  return { generatedAt: new Date().toISOString(), headline, overview, campaign, decision, final: finalRound, intention, comparisons, website };
}

module.exports = { buildSummary, round, mean, sd };
