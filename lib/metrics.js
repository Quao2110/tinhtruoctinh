'use strict';
// Các chỉ số cho Admin Dashboard. Mỗi nhóm chỉ số chỉ dùng phản hồi HỢP LỆ đã hoàn thành đầy đủ
// module tương ứng; câu bị bỏ qua theo logic phân nhánh không tính là 0.
const S = require('../public/shared/survey-config');
const { derived, isAnswered, CAMPAIGN_PRE, CAMPAIGN_POST } = require('./survey');

const F = S.fields;
const round = (x, d = 2) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const mean = (arr) => (arr.length ? round(arr.reduce((s, x) => s + x, 0) / arr.length) : null);
const pct = (n, d) => (d ? round((n / d) * 100, 1) : null);
const count = (rows, fn) => rows.filter(fn).length;
const rate = (rows, fn) => { const n = count(rows, fn); return { n, base: rows.length, pct: pct(n, rows.length) }; };
const nums = (rows, fn) => rows.map(fn).filter((x) => typeof x === 'number');

/** Phân bố một câu chọn một / chọn nhiều: [{v, label, n, pct}] */
function dist(rows, key, extra) {
  const counts = {};
  rows.forEach((r) => {
    const v = r.answers[key];
    (Array.isArray(v) ? v : v === undefined ? [] : [v]).forEach((x) => { counts[x] = (counts[x] || 0) + 1; });
  });
  return F[key].options.map((o) => ({ v: o.v, label: o.l, n: counts[o.v] || 0, pct: pct(counts[o.v] || 0, rows.length), ...(extra ? extra(o) : {}) }));
}
const texts = (rows, key) => rows
  .filter((r) => r.answers[key])
  .map((r) => ({ id: r.id.slice(0, 8), text: r.answers[key], at: r.started_at }))
  .slice(0, 300);
const allAnswered = (keys) => (r) => keys.every((k) => !F[k].required || isAnswered(k, r.answers));

function buildSummary(all, visits) {
  const rows = all.map((r) => ({ ...r, d: derived(r.answers, r.rounds_done) }));
  const valid = rows.filter((r) => r.eligible === 1);
  const completed = rows.filter((r) => r.status === 'completed');

  /* ---------- Hai chỉ số trọng tâm ---------- */
  const mainDone = valid.filter((r) => r.d.main_rounds_done);
  const intDone = valid.filter((r) => r.d.intention_done);
  const headline = {
    fullConsideration: rate(mainDone, (r) => r.d.decision_score === 4),
    intentionMean: { value: mean(intDone.map((r) => r.d.int_mean)), base: intDone.length }
  };

  /* ---------- Tổng quan ---------- */
  const decisionDone = valid.filter((r) => r.d.decision_done);
  const overview = {
    visits,
    starts: rows.length,
    valid: valid.length,
    invalid: count(rows, (r) => r.eligible === 0),
    notScreened: count(rows, (r) => r.eligible === null),
    decisionDone: decisionDone.length,
    intentionDone: intDone.length,
    completed: completed.length,
    inProgress: count(valid, (r) => r.status === 'in_progress'),
    completionRate: pct(completed.length, valid.length),
    dropRate: pct(valid.length - completed.length, valid.length),
    kpi: [
      { label: 'Tool Completions', target: S.KPI.toolCompletions, n: completed.length, pct: pct(completed.length, S.KPI.toolCompletions) },
      { label: 'Full Decision Check Participants', target: S.KPI.fullDecisionCheck, n: decisionDone.length, pct: pct(decisionDone.length, S.KPI.fullDecisionCheck) }
    ],
    sources: Object.entries(rows.reduce((m, r) => { const k = r.source || 'direct'; m[k] = (m[k] || 0) + 1; return m; }, {}))
      .sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n, pct: pct(n, rows.length) }))
  };

  /* ---------- Campaign Communication ---------- */
  const camp = valid.filter((r) => r.answers.q2);
  const aware = camp.filter((r) => r.answers.q2 === 'yes');
  const awarePre = aware.filter(allAnswered(CAMPAIGN_PRE));
  const awarePost = aware.filter(allAnswered(CAMPAIGN_POST));
  const recallWrote = awarePre.filter((r) => r.answers.q10);
  const campaign = {
    base: camp.length,
    awareBase: aware.length,
    preBase: awarePre.length,
    postBase: awarePost.length,
    unaided: rate(camp, (r) => r.d.unaided_awareness === 1),
    unaidedWrote: rate(camp, (r) => !!r.answers.q1),
    aided: rate(camp, (r) => r.answers.q2 === 'yes'),
    awareness: dist(camp, 'q2'),
    channels: dist(awarePre, 'q3'),
    firstChannel: dist(awarePre, 'q4'),
    content: dist(awarePre, 'q5'),
    memorable: dist(awarePre, 'q6'),
    likingMean: mean(nums(awarePre, (r) => r.answers.q7)),
    liking: dist(awarePre, 'q7'),
    evalItems: S.EVAL_ITEMS.map((text, i) => ({ code: `CE${i + 1}`, text, mean: mean(nums(awarePre, (r) => r.answers.q8 && r.answers.q8[i + 1])) })),
    evalMean: mean(nums(awarePre, (r) => r.d.eval_mean)),
    messageRecall: rate(awarePre, (r) => r.d.message_recall === 1),
    messageRecallWrote: { n: recallWrote.length, base: awarePre.length, pct: pct(recallWrote.length, awarePre.length) },
    recognition: rate(awarePost, (r) => r.answers.q11 === 'yes'),
    recognitionDist: dist(awarePost, 'q11'),
    understanding: rate(awarePost, (r) => r.answers.q12 === F.q12.best),
    understandingDist: dist(awarePost, 'q12', (o) => ({ best: o.v === F.q12.best })),
    relevanceMean: mean(nums(awarePost, (r) => r.answers.q13)),
    relevance: dist(awarePost, 'q13'),
    openEnded: { q1: texts(camp, 'q1'), q9: texts(awarePre, 'q9'), q10: texts(awarePre, 'q10') }
  };

  /* ---------- Decision Check ---------- */
  const finalDone = decisionDone;
  const qDist = (key) => ({ key, label: F[key].label, best: F[key].best, base: mainDone.length, options: dist(mainDone, key, (o) => ({ best: o.v === F[key].best })) });
  const decision = {
    base: mainDone.length,
    full: headline.fullConsideration,
    factors: S.MAIN_ROUNDS.map((rd) => {
      const key = rd.questions[0];
      return { round: rd.num, name: rd.factorName, key, ...rate(mainDone, (r) => r.d[key + '_score'] === 1) };
    }),
    mean: mean(nums(mainDone, (r) => r.d.decision_score)),
    distribution: [0, 1, 2, 3, 4].map((s) => ({ score: s, ...rate(mainDone, (r) => r.d.decision_score === s) })),
    answers: S.MAIN_ROUNDS.map((rd) => ({ round: rd.num, title: rd.title, factor: rd.factorName, questions: rd.questions.map(qDist) })),
    calcMean: mean(nums(mainDone, (r) => r.d.calculation_score)),
    calcAccuracy: ['dc2b', 'dc3b', 'dc4b'].map((k) => ({ key: k, label: k.toUpperCase(), ...rate(mainDone, (r) => r.d[k + '_score'] === 1) })),
    calcDistribution: [0, 1, 2, 3].map((s) => ({ score: s, ...rate(mainDone, (r) => r.d.calculation_score === s) })),
    finalBase: finalDone.length,
    finalDecision: dist(finalDone, 'dc5a'),
    integratedMean: mean(nums(finalDone, (r) => r.d.integrated_score)),
    integratedDistribution: [0, 1, 2, 3, 4].map((s) => ({ score: s, ...rate(finalDone, (r) => r.d.integrated_score === s) })),
    factorSelection: dist(finalDone, 'dc5c', (o) => ({ best: o.pts === 1 })),
    reasons: texts(finalDone, 'dc5b'),
    byExposure: [
      { key: 'yes', label: 'Đã tiếp cận chiến dịch' },
      { key: 'no', label: 'Chưa tiếp cận' },
      { key: 'unsure', label: 'Không chắc/Không nhớ' }
    ].map((g) => {
      const grp = mainDone.filter((r) => r.answers.q2 === g.key);
      const gi = intDone.filter((r) => r.answers.q2 === g.key);
      return {
        label: g.label, n: grp.length, decisionMean: mean(nums(grp, (r) => r.d.decision_score)),
        fullRate: pct(count(grp, (r) => r.d.decision_score === 4), grp.length),
        intN: gi.length, intMean: mean(gi.map((r) => r.d.int_mean))
      };
    })
  };

  /* ---------- Intention Check ---------- */
  const intention = {
    base: intDone.length,
    mean: headline.intentionMean.value,
    items: S.INT_ITEMS.map((it) => ({
      code: it.code, text: it.l, mean: mean(nums(intDone, (r) => r.answers[it.key])),
      dist: dist(intDone, it.key)
    })),
    positive: rate(intDone, (r) => r.d.int_mean >= S.POSITIVE_INTENTION_MIN),
    strong: rate(intDone, (r) => r.d.int_mean >= S.STRONG_INTENTION_MIN),
    positiveMin: S.POSITIVE_INTENTION_MIN,
    strongMin: S.STRONG_INTENTION_MIN
  };

  /* ---------- Website Feedback ---------- */
  const wf = completed.filter((r) => typeof r.answers.wf1 === 'number');
  const durations = completed.map((r) => (new Date(r.completed_at) - new Date(r.started_at)) / 1000).filter((x) => x > 0);
  const sorted = durations.slice().sort((a, b) => a - b);
  const stopped = valid.filter((r) => r.status === 'in_progress');
  const steps = {};
  stopped.forEach((r) => { const k = r.last_step || 'unknown'; steps[k] = (steps[k] || 0) + 1; });
  const feedback = {
    base: wf.length,
    mean: mean(wf.map((r) => r.answers.wf1)),
    dist: dist(wf, 'wf1'),
    comments: texts(completed, 'wf2'),
    avgSeconds: durations.length ? Math.round(durations.reduce((s, x) => s + x, 0) / durations.length) : null,
    medianSeconds: sorted.length ? Math.round(sorted[Math.floor((sorted.length - 1) / 2)]) : null,
    durationBase: durations.length,
    dropBase: valid.length,
    dropOff: Object.entries(steps).map(([step, n]) => ({ step, n, pct: pct(n, valid.length) })).sort((a, b) => b.n - a.n)
  };

  return { generatedAt: new Date().toISOString(), headline, overview, campaign, decision, intention, feedback };
}

module.exports = { buildSummary };
