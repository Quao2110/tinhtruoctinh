(function () {
  'use strict';
  const S = window.SURVEY;
  const F = S.fields;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (x, suf) => (x === null || x === undefined ? '–' : String(x).replace('.', ',') + (suf || ''));
  const STATUS = { completed: 'Hoàn thành', in_progress: 'Chưa hoàn thành', invalid: 'Không hợp lệ' };
  const EXPO = { yes: 'Đã tiếp cận', no: 'Chưa tiếp cận', unsure: 'Không chắc/Không nhớ' };
  const STEP_LABEL = {
    privacy: 'Quyền riêng tư', screening: 'Sàng lọc', campaign_awareness: 'Campaign · Câu 1-2',
    campaign_channels: 'Campaign · Câu 3-4', campaign_content: 'Campaign · Câu 5-7', campaign_eval: 'Campaign · Câu 8',
    campaign_recall: 'Campaign · Câu 9-10', dc_intro: 'Giới thiệu Decision Check',
    round_r1: 'Round 1', round_r2: 'Round 2', round_r3: 'Round 3', round_r4: 'Round 4', round_final: 'Final Round',
    intention: 'Intention Check', campaign_message: 'Campaign · Câu 11-13', result: 'Kết quả', done: 'Hoàn tất'
  };
  const dur = (s) => (s === null || s === undefined ? '–' : `${Math.floor(s / 60)} phút ${String(s % 60).padStart(2, '0')} giây`);

  let me = null;
  let summary = null;
  let page = 1;

  async function api(url, opts) {
    const res = await fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' }, opts || {}));
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { showLogin(); throw new Error('unauth'); }
    if (!res.ok) throw new Error(data.error || 'Lỗi');
    return data;
  }

  /* ---------------- Đăng nhập ---------------- */
  function showLogin() { $('#dash').hidden = true; $('#login').hidden = false; }
  async function showDash() {
    $('#login').hidden = true; $('#dash').hidden = false;
    $('#who').textContent = `${me.username} · ${me.role === 'admin' ? 'Quản trị' : 'Chỉ xem'}`;
    $('#exportBox').hidden = me.role !== 'admin';
    $('#btnSheets').hidden = !(me.role === 'admin' && me.sheets);
    if (me.sheetsUrl) $('#lnkSheets').href = me.sheetsUrl;
    $('#lnkSheets').hidden = !me.sheetsUrl;
    await loadSummary();
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const err = $('#loginErr');
    err.hidden = true;
    try {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: fd.get('username'), password: fd.get('password') }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Đăng nhập thất bại');
      me = data;
      e.target.reset();
      showDash();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });
  $('#btnLogout').addEventListener('click', async () => { await fetch('/api/admin/logout', { method: 'POST' }); me = null; showLogin(); });
  $('#btnRefresh').addEventListener('click', () => { loadSummary(); if (!$('[data-panel="data"]').hidden) loadRows(); });

  /* ---------------- Tabs ---------------- */
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    $$('#tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.tab; });
    if (b.dataset.tab === 'data') loadRows();
  });

  /* ---------------- Thành phần hiển thị ---------------- */
  const rateTxt = (r) => (r ? `${r.n}/${r.base} người` : '');
  const kpi = (label, value, sub, hl) => `<div class="kpi ${hl ? 'hl' : ''}"><div class="k-label">${esc(label)}</div><div class="k-value">${value}</div>${sub ? `<div class="k-sub">${esc(sub)}</div>` : ''}</div>`;
  const kpiRate = (label, r, desc, hl) => kpi(label, fmt(r.pct, '%'), `${rateTxt(r)}${desc ? ' · ' + desc : ''}`, hl);
  function bars(list, opt) {
    const o = opt || {};
    if (!list || !list.length) return '<p class="empty">Chưa có dữ liệu.</p>';
    const max = o.max || Math.max(1, ...list.map((x) => (o.value ? o.value(x) : x.pct) || 0));
    return `<div class="bars">${list.map((x) => {
      const val = (o.value ? o.value(x) : x.pct) || 0;
      const right = o.right ? o.right(x) : `${x.n} <small>(${fmt(x.pct, '%')})</small>`;
      return `<div class="bar-row"><div class="bar-label" title="${esc(x.label)}">${esc(x.label)}</div><div class="bar-track"><div class="bar-fill ${o.cls ? o.cls(x) : x.best ? 'good' : ''}" style="width:${(val / max) * 100}%"></div></div><div class="bar-val">${right}</div></div>`;
    }).join('')}</div>`;
  }
  const meanBars = (list, max) => bars(list, { value: (x) => x.mean || 0, max, right: (x) => fmt(x.mean), cls: () => 'good' });
  function cols(list, xLabel) {
    const max = Math.max(1, ...list.map((x) => x.n));
    return `<div class="cols">${list.map((x) => `<div class="col"><div class="col-bar" style="height:${(x.n / max) * 100}%"><span>${x.n} · ${fmt(x.pct, '%')}</span></div><div class="col-x">${xLabel(x)}</div></div>`).join('')}</div>`;
  }
  const panel = (title, sub, body, cls) => `<div class="panel ${cls || ''}"><h3>${esc(title)}</h3>${sub ? `<div class="p-sub">${esc(sub)}</div>` : ''}${body}</div>`;
  const textList = (items) => (items && items.length
    ? `<ul class="texts">${items.map((t) => `<li><span class="mono">${esc(t.id)}</span>${esc(t.text)}</li>`).join('')}</ul>`
    : '<p class="empty">Chưa có câu trả lời.</p>');
  const baseNote = (n, what) => `Cỡ mẫu n = ${n} ${what}`;

  /* ---------------- Tổng hợp ---------------- */
  async function loadSummary() {
    try { summary = await api(`/api/admin/summary?${filterQuery()}`); } catch (_) { return; }
    $('#updated').textContent = 'Cập nhật: ' + new Date(summary.generatedAt).toLocaleString('vi-VN');
    $('#filterState').textContent = summary.filtered ? `· Đang lọc: ${summary.overview.starts}/${summary.totalAll} phản hồi` : '';
    renderOverview(); renderCampaign(); renderDecision(); renderIntention(); renderFeedback();
  }

  function headlineCards() {
    const h = summary.headline;
    return `<div class="headline">
      <div class="hcard pink"><div class="h-label">Chỉ số trọng tâm 01 · Full 4-Factor Consideration Rate</div>
        <div class="h-value">${fmt(h.fullConsideration.pct, '%')}</div>
        <div class="h-sub"><b>${h.fullConsideration.n}</b> người đạt 4/4 yếu tố trên <b>${h.fullConsideration.base}</b> người hoàn thành 4 Round chính</div></div>
      <div class="hcard mint"><div class="h-label">Chỉ số trọng tâm 02 · Overall Intention Mean</div>
        <div class="h-value">${fmt(h.intentionMean.value)}<small>/7</small></div>
        <div class="h-sub">Trung bình INT_Mean của <b>${h.intentionMean.base}</b> người hợp lệ đã hoàn thành Intention Check</div></div>
    </div>`;
  }

  function renderOverview() {
    const o = summary.overview;
    $('[data-panel="overview"]').innerHTML = `
      ${headlineCards()}
      <h2 class="section-title">Tiến độ KPI</h2>
      <div class="grid2">${o.kpi.map((k) => `<div class="panel"><h3>${esc(k.label)}</h3><div class="p-sub">Mục tiêu ${k.target}</div>
        <div class="kpi-prog"><div class="kp-track"><div class="kp-fill" style="width:${Math.min(100, k.pct || 0)}%"></div></div><b>${k.n}/${k.target}</b><span>${fmt(k.pct, '%')}</span></div></div>`).join('')}</div>
      <h2 class="section-title">Tổng quan</h2>
      <div class="kpis">
        ${kpi('Lượt truy cập website', o.visits, 'Số phiên mở trang khảo sát (không áp dụng bộ lọc)')}
        ${kpi('Bắt đầu khảo sát', o.starts, 'Đã đồng ý quyền riêng tư')}
        ${kpi('Phản hồi hợp lệ', o.valid, `Đạt 3 tiêu chí sàng lọc · ${o.invalid} không hợp lệ`, true)}
        ${kpi('Hoàn thành Decision Check', o.decisionDone, 'Hợp lệ, xong cả 5 Round')}
        ${kpi('Hoàn thành Intention Check', o.intentionDone, 'Hợp lệ, trả lời đủ INT1-INT3')}
        ${kpi('Hoàn thành toàn bộ', o.completed, '', true)}
        ${kpi('Tỷ lệ hoàn thành', fmt(o.completionRate, '%'), `${o.completed}/${o.valid} phản hồi hợp lệ`)}
        ${kpi('Tỷ lệ bỏ dở', fmt(o.dropRate, '%'), `${o.valid - o.completed}/${o.valid} hợp lệ chưa hoàn thành (gồm ${o.inProgress} có thể đang làm)`)}
      </div>
      <div class="grid2">
        ${panel('Phễu khảo sát', 'Số lượt qua từng giai đoạn', bars([
          { label: 'Truy cập', n: o.visits },
          { label: 'Bắt đầu', n: o.starts },
          { label: 'Hợp lệ', n: o.valid },
          { label: 'Xong Decision Check', n: o.decisionDone },
          { label: 'Xong Intention Check', n: o.intentionDone },
          { label: 'Hoàn thành toàn bộ', n: o.completed }
        ], { value: (x) => x.n, max: Math.max(1, o.visits, o.starts), right: (x) => String(x.n) }))}
        ${panel('Nguồn truy cập', baseNote(o.starts, 'lượt bắt đầu'), bars(o.sources))}
      </div>`;
  }

  function renderCampaign() {
    const c = summary.campaign;
    const pre = baseNote(c.preBase, 'người đã tiếp cận và hoàn thành Câu 3-8');
    const post = baseNote(c.postBase, 'người đã tiếp cận và hoàn thành Câu 11-13');
    $('[data-panel="campaign"]').innerHTML = `
      <h2 class="section-title">Campaign Communication Dashboard</h2>
      <p class="section-note">Awareness tính trên ${c.base} người hợp lệ đã trả lời Câu 2. Các chỉ số còn lại chỉ tính trên nhóm đã tiếp cận chiến dịch (${c.awareBase} người).</p>
      <div class="kpis">
        ${kpiRate('Unaided Awareness', c.unaided, 'Câu 1 nhắc đúng chiến dịch', true)}
        ${kpiRate('Aided Awareness', c.aided, 'Câu 2 = Đã từng', true)}
        ${kpi('Campaign Liking', fmt(c.likingMean) + '<small>/5</small>', `Câu 7 · n = ${c.preBase}`)}
        ${kpi('Campaign Evaluation', fmt(c.evalMean) + '<small>/7</small>', `Trung bình CE1-CE6 · n = ${c.preBase}`)}
        ${kpiRate('Message Recall', c.messageRecall, 'Câu 10 nhắc lại được thông điệp')}
        ${kpiRate('Message Recognition', c.recognition, 'Câu 11 = Đã từng')}
        ${kpiRate('Message Understanding', c.understanding, `Câu 12 chọn ${F.q12.best}`, true)}
        ${kpi('Message Relevance', fmt(c.relevanceMean) + '<small>/5</small>', `Câu 13 · n = ${c.postBase}`)}
      </div>
      <div class="grid2">
        ${panel('Aided Awareness (Câu 2)', baseNote(c.base, 'người hợp lệ'), bars(c.awareness))}
        ${panel('Unaided Awareness (Câu 1)', baseNote(c.base, 'người hợp lệ'), bars([
          { label: 'Có ghi câu trả lời', n: c.unaidedWrote.n, pct: c.unaidedWrote.pct },
          { label: 'Nhắc đúng chiến dịch', n: c.unaided.n, pct: c.unaided.pct, best: true }
        ]) + `<p class="hint">“Nhắc đúng” = câu trả lời chứa một trong các từ khóa: ${esc(S.CAMPAIGN_KEYWORDS.join(', '))}. Nên đọc lại danh sách câu trả lời mở bên dưới để xác nhận.</p>`)}
        ${panel('Exposure Channels (Câu 3)', pre + ' · chọn nhiều', bars(c.channels))}
        ${panel('First Touchpoint (Câu 4)', pre, bars(c.firstChannel, { cls: () => 'alt' }))}
        ${panel('Content Exposure (Câu 5)', pre + ' · chọn nhiều', bars(c.content))}
        ${panel('Most Memorable Content (Câu 6)', pre, bars(c.memorable, { cls: () => 'alt' }))}
        ${panel('Campaign Liking (Câu 7)', pre, bars(c.liking))}
        ${panel('Campaign Evaluation CE1-CE6 (Câu 8)', pre + ' · thang 7', meanBars(c.evalItems.map((x) => ({ label: `${x.code}. ${x.text}`, mean: x.mean })), 7))}
        ${panel('Message Recall (Câu 10)', pre, bars([
          { label: 'Có ghi lại thông điệp', n: c.messageRecallWrote.n, pct: c.messageRecallWrote.pct },
          { label: 'Nhắc lại được thông điệp', n: c.messageRecall.n, pct: c.messageRecall.pct, best: true }
        ]) + '<p class="hint">“Nhắc lại được” = câu trả lời có cả “tính” và “ting”.</p>')}
        ${panel('Message Recognition (Câu 11)', post, bars(c.recognitionDist))}
        ${panel('Message Understanding (Câu 12)', post + ` · ${F.q12.best} là thông điệp của chiến dịch`, bars(c.understandingDist.map((x) => ({ ...x, label: `${x.v}. ${x.label}` }))))}
        ${panel('Message Relevance (Câu 13)', post, bars(c.relevance))}
      </div>
      <h2 class="section-title">Open-ended Feedback</h2>
      <div class="grid3">
        ${panel('Câu 1 · Chiến dịch BNPL bạn nhớ', `${c.openEnded.q1.length} câu trả lời`, textList(c.openEnded.q1))}
        ${panel('Câu 9 · Điều ấn tượng nhất', `${c.openEnded.q9.length} câu trả lời`, textList(c.openEnded.q9))}
        ${panel('Câu 10 · Thông điệp / tagline nhớ được', `${c.openEnded.q10.length} câu trả lời`, textList(c.openEnded.q10))}
      </div>`;
  }

  function renderDecision() {
    const d = summary.decision;
    const main = baseNote(d.base, 'người hợp lệ hoàn thành 4 Round chính');
    const fin = baseNote(d.finalBase, 'người hợp lệ hoàn thành Final Round');
    $('[data-panel="decision"]').innerHTML = `
      <div class="headline one"><div class="hcard pink"><div class="h-label">Chỉ số trọng tâm 01 · Full 4-Factor Consideration Rate</div>
        <div class="h-value">${fmt(d.full.pct, '%')}</div>
        <div class="h-sub"><b>${d.full.n}</b> người đạt 4/4 yếu tố / <b>${d.full.base}</b> người hoàn thành 4 Round chính</div></div></div>
      <p class="section-note">Decision Score, Calculation Score và Integrated Score được tính và phân tích độc lập, không cộng chung.</p>
      <div class="kpis">
        ${d.factors.map((f) => kpiRate(`${f.name} · DC${f.round}`, f, '')).join('')}
        ${kpi('Average Decision Score', fmt(d.mean) + '<small>/4</small>', main, true)}
        ${kpi('Calculation Score', fmt(d.calcMean) + '<small>/3</small>', 'Trung bình DC2B + DC3B + DC4B')}
        ${kpi('Integrated Score', fmt(d.integratedMean) + '<small>/4</small>', fin)}
      </div>
      <div class="grid2">
        ${panel('Decision Score Distribution', main, cols(d.distribution, (x) => `${x.score}/4`))}
        ${panel('Tỷ lệ chọn phương án mục tiêu theo yếu tố', main, bars(d.factors.map((f) => ({ label: `DC${f.round} · ${f.name}`, n: f.n, pct: f.pct, best: true })), { max: 100 }))}
        ${panel('Calculation Accuracy', main, bars(d.calcAccuracy.map((x) => ({ ...x, best: true })), { max: 100 }))}
        ${panel('Calculation Score Distribution', main, cols(d.calcDistribution, (x) => `${x.score}/3`))}
      </div>
      <h2 class="section-title">Answer Distribution</h2>
      <p class="section-note">Mã phương án gốc (thứ tự hiển thị được đảo ngẫu nhiên cho từng người). Thanh xanh là phương án mục tiêu.</p>
      <div class="grid2">${d.answers.map((r) => r.questions.map((q) => panel(`Round ${r.round} · ${q.key.toUpperCase()}`, `${r.title} · ${main}`, `<p class="q-label">${esc(q.label)}</p>` + bars(q.options.map((x) => ({ ...x, label: `${x.v}. ${x.label}` }))))).join('')).join('')}</div>
      <h2 class="section-title">Final Round</h2>
      <div class="grid2">
        ${panel('Final Decision (DC5A)', fin, bars(d.finalDecision.map((x) => ({ ...x, label: `${x.v}. ${x.label}` })), { cls: () => 'alt' }))}
        ${panel('Integrated Score Distribution', fin, cols(d.integratedDistribution, (x) => `${x.score}/4`))}
        ${panel('Integrated Factor Selection (DC5C)', fin + ' · chọn nhiều · thanh xanh = yếu tố được tính điểm', bars(d.factorSelection))}
        ${panel('Decision Reason (DC5B)', `${d.reasons.length} câu trả lời`, textList(d.reasons))}
      </div>
      <div class="panel" style="margin-top:16px">
        <h3>So sánh theo mức độ tiếp cận chiến dịch</h3>
        <div class="table-wrap"><table class="table cmp">
          <thead><tr><th>Nhóm</th><th class="num">n (4 Round)</th><th class="num">Avg. Decision Score</th><th class="num">Full 4/4</th><th class="num">n (INT)</th><th class="num">Avg. INT_Mean</th></tr></thead>
          <tbody>${d.byExposure.map((g) => `<tr><td>${esc(g.label)}</td><td class="num">${g.n}</td><td class="num">${fmt(g.decisionMean)}</td><td class="num">${fmt(g.fullRate, '%')}</td><td class="num">${g.intN}</td><td class="num">${fmt(g.intMean)}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>`;
  }

  function renderIntention() {
    const t = summary.intention;
    const base = baseNote(t.base, 'người hợp lệ hoàn thành Intention Check');
    $('[data-panel="intention"]').innerHTML = `
      <div class="headline one"><div class="hcard mint"><div class="h-label">Chỉ số trọng tâm 02 · Overall Intention Mean</div>
        <div class="h-value">${fmt(t.mean)}<small>/7</small></div>
        <div class="h-sub">Tổng INT_Mean / ${t.base} người hoàn thành Intention Check</div></div></div>
      <div class="kpis">
        ${t.items.map((it) => kpi(`${it.code} Mean`, fmt(it.mean) + '<small>/7</small>', base)).join('')}
        ${kpiRate('Positive Intention Rate', t.positive, `INT_Mean ≥ ${t.positiveMin}`, true)}
        ${kpiRate('Strong Intention Rate', t.strong, `INT_Mean ≥ ${t.strongMin}`, true)}
        ${kpi('Total Valid Responses', t.base, 'Phản hồi Intention hợp lệ')}
      </div>
      ${panel('Điểm trung bình từng biến', base, meanBars(t.items.map((it) => ({ label: `${it.code}. ${it.text}`, mean: it.mean })), 7))}
      <h2 class="section-title">Response Distribution</h2>
      <div class="grid3">${t.items.map((it) => panel(it.code, it.text, cols(it.dist.map((x) => ({ ...x, score: x.v })), (x) => x.score))).join('')}</div>
      <p class="section-note">1 = Hoàn toàn không đồng ý · 2 = Không đồng ý · 3 = Hơi không đồng ý · 4 = Trung lập · 5 = Hơi đồng ý · 6 = Đồng ý · 7 = Hoàn toàn đồng ý</p>`;
  }

  function renderFeedback() {
    const w = summary.feedback;
    $('[data-panel="feedback"]').innerHTML = `
      <h2 class="section-title">Website Feedback</h2>
      <div class="kpis">
        ${kpi('Điểm hài lòng trung bình', fmt(w.mean) + '<small>/5</small>', baseNote(w.base, 'người trả lời WF1'), true)}
        ${kpi('Thời gian hoàn thành trung bình', dur(w.avgSeconds), `Trung vị: ${dur(w.medianSeconds)} · n = ${w.durationBase}`)}
        ${kpi('Số góp ý (WF2)', w.comments.length, '')}
      </div>
      <div class="grid2">
        ${panel('Mức độ hài lòng (WF1)', baseNote(w.base, 'người'), bars(w.dist))}
        ${panel('Tỷ lệ bỏ dở theo màn hình / Round', `Màn hình cuối cùng của người hợp lệ chưa hoàn thành · tỷ lệ trên ${w.dropBase} người hợp lệ`,
          bars(w.dropOff.map((x) => ({ label: STEP_LABEL[x.step] || x.step, n: x.n, pct: x.pct })), { cls: () => 'alt' }))}
      </div>
      ${panel('Góp ý của người tham gia (WF2)', `${w.comments.length} góp ý`, textList(w.comments))}`;
  }

  /* ---------------- Bộ lọc ---------------- */
  const sel = $('#filters [name="exposure"]');
  F.q2.options.forEach((o) => sel.insertAdjacentHTML('beforeend', `<option value="${esc(o.v)}">${esc(o.l)}</option>`));
  const filterQuery = () => new URLSearchParams(Array.from(new FormData($('#filters'))).filter(([, v]) => v)).toString();
  let filterTimer;
  function onFilter() { clearTimeout(filterTimer); filterTimer = setTimeout(() => { page = 1; loadSummary(); if (!$('[data-panel="data"]').hidden) loadRows(); }, 300); }
  $('#filters').addEventListener('input', onFilter);
  $('#filters').addEventListener('reset', () => setTimeout(onFilter));

  /* ---------------- Dữ liệu từng phản hồi ---------------- */
  const optLabel = (key, v) => { if (v === null || v === undefined) return '–'; const o = F[key].options.find((x) => String(x.v) === String(v)); return o ? o.l : v; };

  async function loadRows() {
    let data;
    try { data = await api(`/api/admin/responses?${filterQuery()}&page=${page}`); } catch (_) { return; }
    $('#tableInfo').textContent = `${data.total} phản hồi khớp bộ lọc`;
    $('#rows').innerHTML = data.items.length ? data.items.map((r) => `<tr>
        <td class="mono">${esc(r.id.slice(0, 8))}…</td>
        <td><span class="badge ${r.status}">${STATUS[r.status]}</span></td>
        <td>${esc(r.startedAt)}</td><td>${esc(r.completedAt || '–')}</td>
        <td>${esc(r.source || '–')}</td><td>${esc(EXPO[r.exposure] || '–')}</td>
        <td class="num">${r.eligible === 1 ? r.rounds + '/5' : '–'}</td>
        <td class="num">${fmt(r.decision)}</td><td class="num">${fmt(r.calculation)}</td><td class="num">${fmt(r.integrated)}</td><td class="num">${fmt(r.intMean)}</td>
        <td><button class="btn" type="button" data-view="${esc(r.id)}">Xem</button></td></tr>`).join('')
      : '<tr><td colspan="12" class="empty">Không có phản hồi nào.</td></tr>';
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    $('#pager').innerHTML = pages > 1 ? `<button class="btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ Trước</button><span class="muted">Trang ${page}/${pages}</span><button class="btn" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>Sau ›</button>` : '';
  }
  $('#pager').addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b && !b.disabled) { page = Number(b.dataset.page); loadRows(); } });
  $('#btnSheets').addEventListener('click', async () => {
    const b = $('#btnSheets');
    if (b.disabled) return;
    const label = b.textContent;
    b.disabled = true; b.textContent = 'Đang đồng bộ...';
    try {
      const r = await api('/api/admin/sheets-sync', { method: 'POST', body: '{}' });
      alert(`Đã đồng bộ ${r.total} phản hồi sang Google Sheet (thêm mới ${r.added}, cập nhật ${r.updated}).`);
    } catch (ex) {
      if (ex.message !== 'unauth') alert('Đồng bộ chưa được: ' + ex.message);
    } finally { b.disabled = false; b.textContent = label; }
  });
  $('#exportBox').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-export]');
    if (!b || b.disabled) return;
    const label = b.textContent;
    b.disabled = true; b.textContent = 'Đang xuất...';
    try {
      const t = await api(`/api/admin/export?${filterQuery()}`);
      const blob = b.dataset.export === 'xlsx' ? window.EXPORTER.toXLSX(t) : window.EXPORTER.toCSV(t);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `tinh-truoc-khi-ting_${t.exportedAt.replace(/[: ]/g, '-')}.${b.dataset.export}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (ex) {
      if (ex.message !== 'unauth') alert(ex.message);
    } finally { b.disabled = false; b.textContent = label; }
  });

  /* ---------------- Ngăn chi tiết ---------------- */
  $('#rows').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    let r;
    try { r = await api('/api/admin/responses/' + encodeURIComponent(b.dataset.view)); } catch (_) { return; }
    const a = r.answers;
    const d = r.derived;
    const item = (k, v) => `<div><dt>${esc(k)}</dt><dd>${esc(v === undefined || v === null || v === '' ? '–' : v)}</dd></div>`;
    const ans = (key, prefix) => {
      const f = F[key]; const v = a[key];
      let text;
      if (v === undefined) text = '–';
      else if (f.type === 'multi') text = v.map((x) => optLabel(key, x)).join('; ');
      else if (f.type === 'text') text = v;
      else text = (f.type === 'single' && /^[A-E]$/.test(String(v)) ? v + '. ' : '') + optLabel(key, v);
      if (f.score && v !== undefined) text += `  (điểm: ${d[key + '_score']})`;
      return item((prefix ? prefix + ' ' : '') + f.label, text);
    };
    let html = `<dl class="kv">${item('Response ID', r.id)}${item('Trạng thái', STATUS[r.status])}${item('Bắt đầu', r.startedAt)}${item('Hoàn thành', r.completedAt)}${item('Nguồn truy cập', r.source)}${item('Màn hình cuối', STEP_LABEL[r.last_step] || r.last_step)}${item('Round đã hoàn thành', r.eligible === 1 ? `${d.rounds_completed}/5` : '–')}</dl>`;
    html += `<div class="kv-group">Sàng lọc</div><dl class="kv">${ans('age', 'S1.')}${ans('location', 'S2.')}${ans('bnpl', 'S3.')}</dl>`;
    html += `<div class="kv-group">Campaign Evaluation</div><dl class="kv">${ans('q1', 'Câu 1.')}${ans('q2', 'Câu 2.')}`;
    if (a.q2 === 'yes') {
      html += ['q3', 'q4', 'q5', 'q6', 'q7'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('');
      html += S.EVAL_ITEMS.map((t, i) => item(`CE${i + 1}. ${t}`, a.q8 && a.q8[i + 1] ? `${a.q8[i + 1]} – ${S.LIKERT7[a.q8[i + 1] - 1]}` : '–')).join('');
      html += item('CE Mean', fmt(d.eval_mean));
      html += ['q9', 'q10', 'q11', 'q12', 'q13'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('');
    } else html += item('Ghi chú', 'Chưa tiếp cận / không nhớ chiến dịch – bỏ qua Câu 3-13');
    html += '</dl>';
    S.ROUNDS.forEach((rd) => {
      html += `<div class="kv-group">${rd.final ? 'Final Round' : 'Round ' + rd.num} · ${esc(rd.title)}</div><dl class="kv">${rd.questions.map((k) => ans(k, k.toUpperCase() + '.')).join('')}</dl>`;
    });
    html += `<div class="kv-group">Điểm Decision Check</div><dl class="kv">${item('Decision Score (0-4)', d.decision_score)}${item('Calculation Score (0-3)', d.calculation_score)}${item('Integrated Score (0-4)', d.integrated_score)}</dl>`;
    html += '<div class="kv-group">Intention Check</div><dl class="kv">';
    html += S.INT_ITEMS.map((it) => item(`${it.code}. ${it.l}`, a[it.key] ? `${a[it.key]} – ${S.LIKERT7[a[it.key] - 1]}` : '–')).join('');
    html += item('INT_Mean', fmt(d.int_mean));
    html += `</dl><div class="kv-group">Website Feedback</div><dl class="kv">${ans('wf1', 'WF1.')}${ans('wf2', 'WF2.')}</dl>`;
    $('#drawerContent').innerHTML = html;
    $('#drawer').hidden = false;
  });
  $('#drawer').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) $('#drawer').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#drawer').hidden = true; });

  /* ---------------- Khởi động ---------------- */
  fetch('/api/admin/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((u) => { if (u) { me = u; showDash(); } else showLogin(); })
    .catch(showLogin);
})();
