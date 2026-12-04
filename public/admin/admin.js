(function () {
  'use strict';
  const S = window.SURVEY;
  const F = S.fields;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Quy tắc hiển thị: không có dữ liệu → N/A; làm tròn 2 chữ số thập phân
  const fmt = (x, suf) => (x === null || x === undefined || Number.isNaN(x) ? 'N/A' : (Math.round(x * 100) / 100).toString().replace('.', ',') + (suf || ''));
  const STATUS = { completed: 'Hoàn thành', in_progress: 'Chưa hoàn thành', invalid: 'Không đủ điều kiện' };
  const EXPO = Object.fromEntries(F.q2.options.map((o) => [o.v, o.l]));
  const VALIDITY = Object.fromEntries(S.VALIDITY.map((v) => [v.v, v.l]));
  const STEP_LABEL = {
    privacy: 'Quyền riêng tư', screening: 'Sàng lọc', campaign_awareness: 'Campaign · Câu 1-2',
    campaign_channels: 'Campaign · Câu 3-5', campaign_content: 'Campaign · Câu 6-8', campaign_eval: 'Campaign · Câu 9',
    campaign_recall: 'Campaign · Câu 10-11', dc_intro: 'Giới thiệu Decision Check',
    round_r1: 'Round 1', round_r2: 'Round 2', round_r3: 'Round 3', round_r4: 'Round 4', round_final: 'Final Round',
    intention: 'Intention Check', campaign_message: 'Campaign · Câu 12-15', result: 'Kết quả', done: 'Hoàn tất', unknown: 'Không rõ'
  };
  const dur = (s) => (s === null || s === undefined ? 'N/A' : `${Math.floor(s / 60)} phút ${String(s % 60).padStart(2, '0')} giây`);

  let me = null;
  let summary = null;
  let page = 1;
  const isAdmin = () => me && me.role === 'admin';

  async function api(url, opts) {
    const res = await fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' }, opts || {}));
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { showLogin(); throw new Error('unauth'); }
    if (!res.ok) throw new Error(data.error || 'Lỗi');
    return data;
  }
  const post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body || {}) });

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
    if (!list || !list.length) return '<p class="empty">N/A · Chưa có dữ liệu.</p>';
    const max = o.max || Math.max(1, ...list.map((x) => (o.value ? o.value(x) : x.pct) || 0));
    return `<div class="bars">${list.map((x) => {
      const val = (o.value ? o.value(x) : x.pct) || 0;
      const right = o.right ? o.right(x) : `${x.n} <small>(${fmt(x.pct, '%')})</small>`;
      return `<div class="bar-row"><div class="bar-label" title="${esc(x.label)}">${esc(x.label)}</div><div class="bar-track"><div class="bar-fill ${o.cls ? o.cls(x) : x.best ? 'good' : ''}" style="width:${(val / max) * 100}%"></div></div><div class="bar-val">${right}</div></div>`;
    }).join('')}</div>`;
  }
  const meanBars = (list, max) => bars(list, { value: (x) => x.mean || 0, max, right: (x) => `${fmt(x.mean)} <small>(SD ${fmt(x.sd)} · n ${x.n})</small>`, cls: () => 'good' });
  function cols(list, xLabel) {
    const max = Math.max(1, ...list.map((x) => x.n));
    return `<div class="cols">${list.map((x) => `<div class="col"><div class="col-bar" style="height:${(x.n / max) * 100}%"><span>${x.n} · ${fmt(x.pct, '%')}</span></div><div class="col-x">${xLabel(x)}</div></div>`).join('')}</div>`;
  }
  const panel = (title, sub, body, cls) => `<div class="panel ${cls || ''}"><h3>${esc(title)}</h3>${sub ? `<div class="p-sub">${esc(sub)}</div>` : ''}${body}</div>`;
  const table = (head, rows) => `<div class="table-wrap"><table class="table cmp"><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // Câu trả lời mở; với Câu 1 / Câu 10 có nút mã hóa thủ công (1 = đúng, 0 = không)
  const textList = (items, codeKey) => (items && items.length
    ? `<ul class="texts">${items.map((t) => `<li><span class="mono">${esc(t.id.slice(0, 8))}</span>${esc(t.text)}${codeKey ? codeBtns(t, codeKey) : ''}</li>`).join('')}</ul>`
    : '<p class="empty">N/A · Chưa có câu trả lời.</p>');
  function codeBtns(t, key) {
    const hint = t.suggest === 1 ? '<span class="sug" title="Có từ khóa gợi ý">gợi ý: 1</span>' : '';
    if (!isAdmin()) return `<span class="coded">${t.coded === null ? 'Chưa mã hóa' : 'Mã: ' + t.coded}</span>${hint}`;
    return `<span class="code-btns">${hint}${[1, 0].map((v) => `<button type="button" class="cbtn ${t.coded === v ? 'on' : ''}" data-code="${esc(t.id)}" data-key="${key}" data-v="${t.coded === v ? '' : v}" title="${v ? 'Đúng' : 'Không đúng'}${t.coded === v ? ' (bấm lại để bỏ mã)' : ''}">${v}</button>`).join('')}</span>`;
  }
  const baseNote = (n, what) => `n = ${n} ${what}`;

  /* ---------------- Tổng hợp ---------------- */
  async function loadSummary() {
    try { summary = await api(`/api/admin/summary?${filterQuery()}`); } catch (_) { return; }
    $('#updated').textContent = 'Cập nhật: ' + new Date(summary.generatedAt).toLocaleString('vi-VN');
    $('#filterState').textContent = `· Phiên bản ${summary.version === 'all' ? 'tất cả' : summary.version}${summary.filtered ? ` · Đang lọc: ${summary.overview.starts}/${summary.totalAll} phản hồi` : ''}`;
    const vs = $('#filters [name="version"]');
    const cur = vs.value;
    vs.innerHTML = `<option value="">${esc(summary.currentVersion)} (hiện tại)</option>${summary.versions.filter((v) => v !== summary.currentVersion).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}<option value="all">Tất cả phiên bản</option>`;
    vs.value = cur;
    renderOverview(); renderCampaign(); renderDecision(); renderFinal(); renderIntention(); renderCompare(); renderWebsite();
  }

  function headlineCards() {
    const h = summary.headline;
    return `<div class="headline">
      <div class="hcard pink"><div class="h-label">Chỉ số chính 01 · Full 4-Factor Selection Rate</div>
        <div class="h-value">${fmt(h.fullSelection.pct, '%')}</div>
        <div class="h-sub"><b>${h.fullSelection.n}</b> người chọn đủ F01, F03, F05, F07 ở DC5.1 trên <b>${h.fullSelection.base}</b> người hợp lệ đã trả lời DC5.1</div></div>
      <div class="hcard mint"><div class="h-label">Chỉ số chính 02 · Overall Intention Mean</div>
        <div class="h-value">${fmt(h.intentionMean.value)}<small>/7</small></div>
        <div class="h-sub">Trung bình INT_Mean (SD ${fmt(h.intentionMean.sd)}) của <b>${h.intentionMean.base}</b> người hợp lệ đã trả lời đủ INT1-INT3</div></div>
    </div>`;
  }

  /* A + B */
  function renderOverview() {
    const o = summary.overview;
    $('[data-panel="overview"]').innerHTML = `
      ${headlineCards()}
      <h2 class="section-title">KPI</h2>
      <div class="grid2">${o.kpi.map((k) => `<div class="panel"><h3>${esc(k.label)} ≥ ${k.target}</h3><div class="p-sub">${esc(k.desc)}</div>
        <div class="kpi-prog"><div class="kp-track"><div class="kp-fill" style="width:${Math.min(100, k.pct || 0)}%"></div></div><b>${k.n}/${k.target}</b><span>${fmt(k.pct, '%')}</span></div></div>`).join('')}</div>
      <h2 class="section-title">Tổng quan</h2>
      <div class="kpis">
        ${kpi('Lượt truy cập website', o.visits, 'Số phiên mở trang (không áp dụng bộ lọc)')}
        ${kpi('Bắt đầu khảo sát', o.starts, 'Đã đồng ý quyền riêng tư')}
        ${kpi('Phản hồi hợp lệ', o.valid, `Đạt sàng lọc, không bị loại · ${o.ineligible} không đủ điều kiện · ${o.excluded} bị loại thủ công`, true)}
        ${kpi('Cần kiểm tra', o.review, 'Đang đánh dấu “Cần kiểm tra” (vẫn được tính)')}
        ${kpi('Bắt đầu Round 1', o.dcStarted, 'Decision Check Participants')}
        ${kpi('Hoàn thành DC1-DC4', o.coreDone, '')}
        ${kpi('Hoàn thành Final Round', o.finalDone, 'DC5.1 và DC5.2')}
        ${kpi('Full Decision Check', o.fullDcDone, 'Round 1-4 và Final Round', true)}
        ${kpi('Hoàn thành Intention Check', o.intentionDone, 'INT1-INT3')}
        ${kpi('Hoàn thành toàn bộ', o.completed, `Tỷ lệ ${fmt(o.completionRate, '%')} trên người hợp lệ`, true)}
        ${kpi('Đang thực hiện', o.inProgress, `Có hoạt động trong ${S.ACTIVE_MINUTES} phút gần nhất`)}
        ${kpi('Chưa hoàn thành (bỏ dở)', o.incomplete, `Không hoạt động quá ${S.ACTIVE_MINUTES} phút`)}
      </div>
      <div class="grid2">
        ${panel('Phễu khảo sát', 'Số người qua từng giai đoạn', bars([
          { label: 'Truy cập', n: o.visits },
          { label: 'Bắt đầu khảo sát', n: o.starts },
          { label: 'Hợp lệ', n: o.valid },
          { label: 'Bắt đầu Round 1', n: o.dcStarted },
          { label: 'Xong DC1-DC4', n: o.coreDone },
          { label: 'Full Decision Check', n: o.fullDcDone },
          { label: 'Xong Intention Check', n: o.intentionDone },
          { label: 'Hoàn thành toàn bộ', n: o.completed }
        ], { value: (x) => x.n, max: Math.max(1, o.visits, o.starts), right: (x) => String(x.n) }))}
        ${panel('Trạng thái dữ liệu', 'Tất cả phản hồi trong phạm vi lọc', bars(o.validity.map((v) => ({ label: v.label, n: v.n })), { value: (x) => x.n, right: (x) => String(x.n) }))}
      </div>`;
  }

  /* C */
  function questionPanel(q, c) {
    const who = q.key === 'q1' || q.key === 'q2' ? 'người hợp lệ đã trả lời' : 'người đã tiếp cận chiến dịch và trả lời';
    const sub = `${baseNote(q.base, who)}${q.type === 'multi' ? ' · chọn nhiều, tổng % có thể > 100%' : ''}${q.mean !== undefined ? ` · Trung bình ${fmt(q.mean)} (SD ${fmt(q.sd)})` : ''}`;
    let body = `<p class="q-label">${esc(q.label)}</p>`;
    if (q.options) body += bars(q.options.map((x) => ({ ...x, label: (q.key === 'q13' ? x.v + '. ' : '') + x.label })));
    if (q.items) body += meanBars(q.items.map((x) => ({ label: `${x.code}. ${x.text}`, ...x })), 7) + `<p class="hint">Trung bình CE1-CE6: ${fmt(q.overall.mean)} (SD ${fmt(q.overall.sd)}, n ${q.overall.n})</p>`;
    if (q.key === 'q1') body += codingBlock(c.q1Coding, 'Unaided Awareness (mã hóa thủ công)', 'q1');
    if (q.key === 'q11') body += codingBlock(c.q11Coding, 'Tagline Recall (mã hóa thủ công)', 'q11');
    if (q.key === 'q10' || q.key === 'q15') body += textList(c.openEnded[q.key]);
    return panel(`${q.code}`, sub, body, q.type === 'text' || q.items ? 'wide' : '');
  }
  function codingBlock(k, title, key) {
    return `<div class="coding"><b>${esc(title)}: ${fmt(k.pct, '%')}</b> <small>(${k.yes}/${k.coded} câu đã mã hóa · ${k.wrote} người có ghi · còn ${k.pending} chưa mã hóa · ${k.suggested} câu có từ khóa gợi ý)</small></div>`
      + textList(summary.campaign.openEnded[key], key);
  }
  function renderCampaign() {
    const c = summary.campaign;
    $('[data-panel="campaign"]').innerHTML = `
      <h2 class="section-title">Campaign Communication · Câu 1 - Câu 15</h2>
      <p class="section-note">Câu 1-2 tính trên ${c.base} người hợp lệ đã trả lời Câu 2. Câu 3-15 chỉ hỏi người chọn “${esc(EXPO.yes)}” ở Câu 2 (${c.awareBase} người); mẫu số của từng câu là số người đã trả lời câu đó. Câu 1 và Câu 11 được Admin mã hóa thủ công (1 = đúng, 0 = không); tỷ lệ chỉ tính trên các câu đã mã hóa.</p>
      <div class="kpis">
        ${kpi('Unaided Awareness (Câu 1)', fmt(c.q1Coding.pct, '%'), `${c.q1Coding.yes}/${c.q1Coding.coded} câu đã mã hóa`, true)}
        ${kpiRate('Aided Awareness (Câu 2)', { n: c.awareBase, base: c.base, pct: c.base ? Math.round((c.awareBase / c.base) * 10000) / 100 : null }, '', true)}
        ${kpi('Tagline Recall (Câu 11)', fmt(c.q11Coding.pct, '%'), `${c.q11Coding.yes}/${c.q11Coding.coded} câu đã mã hóa`)}
        ${kpiRate('Message Understanding (Câu 13)', c.understanding, `chọn ${F.q13.best}`, true)}
      </div>
      <div class="grid2">${c.questions.map((q) => questionPanel(q, c)).join('')}</div>`;
  }

  /* D */
  function roundCard(r) {
    const tables = (r.tables || []).map((t) => `<div class="sc-table">${t.title ? `<b>${esc(t.title)}</b>` : ''}<table><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((row) => `<tr>${row.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');
    return `<div class="panel wide"><h3>Round ${r.round} · ${esc(r.title)} <small class="muted">${esc(r.factor)} · ${esc(r.measure)}</small></h3>
      <details class="scenario"><summary>Xem tình huống</summary>${r.context.map((p) => `<p>${esc(p)}</p>`).join('')}${tables}${r.note ? `<p class="hint">${esc(r.note)}</p>` : ''}</details>
      <p class="q-label">${esc(r.code)}. ${esc(r.label)}</p>
      <div class="p-sub">${baseNote(r.base, 'người hợp lệ đã trả lời')} · Đáp án đúng: <b>${esc(r.best)}</b> (thanh xanh)</div>
      ${bars(r.options.map((x) => ({ ...x, label: `${x.v}. ${x.label}` })))}</div>`;
  }
  function renderDecision() {
    const d = summary.decision;
    const base = baseNote(d.base, 'người hợp lệ hoàn thành DC1-DC4');
    $('[data-panel="decision"]').innerHTML = `
      <h2 class="section-title">D1 · Tổng quan Decision Check</h2>
      <div class="kpis">
        ${d.factors.map((f) => kpiRate(`${f.code} · ${f.name}`, f, 'trả lời đúng')).join('')}
        ${kpi('Decision Check Score trung bình', fmt(d.mean) + '<small>/4</small>', `SD ${fmt(d.sd)} · ${base}`, true)}
        ${kpiRate('Đạt 4/4', d.perfect, '', true)}
        ${kpiRate('Đạt từ 3/4', d.atLeast3, '')}
      </div>
      <div class="grid2">
        ${panel('Phân bố Decision Check Score', base, cols(d.distribution, (x) => `${x.score}/4`))}
        ${panel('Tỷ lệ trả lời đúng theo yếu tố', 'Mẫu số: người đã trả lời câu đó', bars(d.factors.map((f) => ({ label: `${f.code} · ${f.name}`, n: f.n, pct: f.pct, best: true })), { max: 100, right: (x) => `${x.n} <small>(${fmt(x.pct, '%')})</small>` }))}
      </div>
      <h2 class="section-title">D2 · Phân bố phương án từng Round</h2>
      <div class="grid2">${d.rounds.map(roundCard).join('')}</div>`;
  }

  /* E */
  function renderFinal() {
    const e = summary.final;
    const base = baseNote(e.base, 'người hợp lệ đã trả lời DC5.1');
    const lab = (x) => ({ ...x, label: `${x.v}. ${x.label}` });
    $('[data-panel="final"]').innerHTML = `
      <h2 class="section-title">E1 · DC5.1 – Thông tin được xem xét</h2>
      <p class="section-note">${esc(e.label)} · Không giới hạn số phương án; người tham gia không được báo trước có 4 yếu tố trọng tâm.</p>
      <div class="kpis">
        ${kpiRate('Full 4-Factor Selection', e.full, 'chọn đủ F01, F03, F05, F07', true)}
        ${kpi('Số yếu tố trọng tâm trung bình', fmt(e.factorMean) + '<small>/4</small>', base)}
        ${kpiRate('Chọn tất cả (F01-F08)', e.selectAll, 'Select_All')}
      </div>
      <div class="grid2">
        ${panel('Yếu tố trọng tâm', base, bars(e.core.map((x) => ({ ...lab(x), best: true }))))}
        ${panel('Thông tin bổ trợ & “Tôi chưa xác định được”', base, bars(e.supporting.concat(e.unsure).map(lab), { cls: () => 'alt' }))}
        ${panel('Phân bố số yếu tố trọng tâm được chọn (Factor_Count)', base, cols(e.factorCount, (x) => `${x.score}/4`))}
      </div>
      <h2 class="section-title">E2 · DC5.2 – Quyết định mua</h2>
      ${panel('DC5.2', `${baseNote(e.decision.base, 'người hợp lệ đã trả lời')} · không tính điểm`, `<p class="q-label">${esc(e.decision.label)}</p>` + bars(e.decision.options.map(lab), { cls: () => 'alt' }))}`;
  }

  /* F */
  function renderIntention() {
    const t = summary.intention;
    const b = t.baseline;
    const base = baseNote(t.base, 'người hợp lệ hoàn thành INT1-INT3');
    const diff = (x) => (x === null ? 'N/A' : (x > 0 ? '+' : '') + fmt(x));
    const rows = t.items.map((it) => [`${it.code}`, it.n, fmt(it.mean), fmt(it.sd), fmt(it.baseline), diff(it.diff)])
      .concat([[`<b>Overall (INT_Mean)</b>`, t.overall.n, `<b>${fmt(t.overall.mean)}</b>`, fmt(t.overall.sd), fmt(t.overall.baseline), `<b>${diff(t.overall.diff)}</b>`]]);
    const form = isAdmin() ? `<form class="baseline" id="baselineForm">
        ${['int1', 'int2', 'int3', 'overall'].map((k) => `<label>${k === 'overall' ? 'Overall' : k.toUpperCase()}<input type="number" step="0.01" min="1" max="7" name="${k}" value="${b[k] ?? ''}"></label>`).join('')}
        <label>Cỡ mẫu Baseline<input type="number" min="0" step="1" name="n" value="${b.n ?? ''}"></label>
        <button class="btn primary" type="submit">Lưu Baseline</button></form>` : '';
    $('[data-panel="intention"]').innerHTML = `
      <div class="headline one"><div class="hcard mint"><div class="h-label">Overall Intention Mean</div>
        <div class="h-value">${fmt(t.overall.mean)}<small>/7</small></div>
        <div class="h-sub">SD ${fmt(t.overall.sd)} · ${base}</div></div></div>
      ${panel('Điểm trung bình từng biến', base, meanBars(t.items.map((it) => ({ label: `${it.code}. ${it.text}`, ...it })), 7))}
      ${panel('So sánh với Baseline (nghiên cứu ban đầu)', b.n ? `Baseline n = ${b.n}` : 'Nhập kết quả Baseline để so sánh', table(['Biến', 'n', 'Trung bình', 'SD', 'Baseline', 'Chênh lệch'], rows) + form)}
      <h2 class="section-title">Phân bố 1-7</h2>
      <div class="grid3">${t.items.map((it) => panel(it.code, it.text, cols(it.dist.map((x) => ({ ...x, score: x.v })), (x) => x.score))).join('')}
        ${panel('INT_Mean', 'Phân bố điểm trung bình theo khoảng', cols(t.overallDist, (x) => x.v))}</div>
      <p class="section-note">1 = Hoàn toàn không đồng ý · 4 = Trung lập · 7 = Hoàn toàn đồng ý. Khoảng INT_Mean: 1 = [1; 2), 2 = [2; 3) ... 7 = đúng 7.</p>`;
    const f = $('#baselineForm');
    if (f) f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(f));
      try { await post('/api/admin/baseline', body); loadSummary(); } catch (ex) { if (ex.message !== 'unauth') alert(ex.message); }
    });
  }

  /* G */
  function renderCompare() {
    const g = summary.comparisons;
    const head = ['Nhóm', 'n', 'n DC1-4', 'Decision Score TB', '% đạt 4/4', 'n DC5.1', '% chọn đủ 4 yếu tố', 'n INT', 'INT_Mean TB'];
    const row = (x) => [esc(x.label), x.n, x.dcN, fmt(x.dcMean), fmt(x.perfect, '%'), x.fsN, fmt(x.fullSelection, '%'), x.intN, fmt(x.intMean)];
    $('[data-panel="compare"]').innerHTML = `
      <h2 class="section-title">So sánh</h2>
      <p class="section-note">Mỗi chỉ số dùng mẫu số riêng (số người trong nhóm đã trả lời đủ phần tương ứng).</p>
      ${panel('G1 · Theo mức độ tiếp cận chiến dịch (Câu 2)', '', table(head, g.byExposure.map(row)))}
      ${panel('G2 · Chọn đủ 4 yếu tố vs. chưa chọn đủ (DC5.1)', '', table(head, g.bySelection.map(row)))}
      ${panel('G3 · Theo Decision Check Score', 'Tỷ lệ chọn đủ 4 yếu tố ở Final Round theo điểm DC1-DC4', table(head, g.byScore.map(row))
        + bars(g.byScore.map((x) => ({ label: x.label, n: x.fsN, pct: x.fullSelection, best: true })), { max: 100, right: (x) => `${fmt(x.pct, '%')} <small>(n ${x.n})</small>` }))}`;
  }

  /* H */
  function renderWebsite() {
    const w = summary.website;
    $('[data-panel="website"]').innerHTML = `
      <h2 class="section-title">Website</h2>
      <div class="kpis">
        ${kpi('WF1 · Mức độ hài lòng', fmt(w.wf1.mean) + '<small>/5</small>', `SD ${fmt(w.wf1.sd)} · n = ${w.wf1.base}`, true)}
        ${kpi('Thời gian hoàn thành TB', dur(w.avgSeconds), `Trung vị ${dur(w.medianSeconds)} · n = ${w.durationBase}`)}
        ${kpiRate('Tỷ lệ bỏ dở', { n: w.dropped, base: w.dropBase, pct: w.dropRate }, `không tính ${w.active} người đang làm`)}
        ${kpiRate('Bấm Chia sẻ website', w.share, 'trên người hợp lệ')}
        ${kpiRate('Bấm Về Fanpage', w.fanpage, 'trên người hợp lệ')}
        ${kpi('Số góp ý (WF2)', w.comments.length, '')}
      </div>
      <div class="grid2">
        ${panel('WF1 · Mức độ hài lòng', baseNote(w.wf1.base, 'người hoàn thành đã trả lời'), bars(w.wf1.dist))}
        ${panel('Thời gian từng Round (trung bình)', 'Từ lúc bắt đầu Round đến lúc xác nhận', bars(w.rounds.map((r) => ({ label: r.label, n: r.n, sec: r.avgSeconds })), { value: (x) => x.sec || 0, right: (x) => `${dur(x.sec)} <small>(n ${x.n})</small>` }))}
        ${panel('Màn hình bỏ dở (Drop-off)', `${w.dropped} người hợp lệ bỏ dở · không tính người đang thực hiện`, bars(w.dropOff.map((x) => ({ label: STEP_LABEL[x.step] || x.step, n: x.n, pct: x.pct })), { cls: () => 'alt' }))}
        ${panel('Nguồn truy cập', 'Tất cả lượt bắt đầu (trừ dữ liệu thử nghiệm)', bars(w.sources))}
      </div>
      ${panel('WF2 · Góp ý', `${w.comments.length} góp ý`, textList(w.comments))}`;
  }

  /* ---------------- I. Bộ lọc ---------------- */
  const addOpts = (name, list) => { const s = $(`#filters [name="${name}"]`); list.forEach((o) => s.insertAdjacentHTML('beforeend', `<option value="${esc(o.v)}">${esc(o.l)}</option>`)); };
  addOpts('exposure', F.q2.options);
  addOpts('channel', F.q3.options.filter((o) => o.v !== 'dontremember'));
  addOpts('content', F.q6.options.filter((o) => o.v !== 'dontremember'));
  addOpts('validity', S.VALIDITY);
  const filterQuery = () => new URLSearchParams(Array.from(new FormData($('#filters'))).filter(([, v]) => v)).toString();
  let filterTimer;
  function onFilter() { clearTimeout(filterTimer); filterTimer = setTimeout(() => { page = 1; loadSummary(); if (!$('[data-panel="data"]').hidden) loadRows(); }, 300); }
  $('#filters').addEventListener('input', onFilter);
  $('#filters').addEventListener('reset', () => setTimeout(onFilter));

  // Mã hóa thủ công ngay trong danh sách câu trả lời mở
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-code]');
    if (!b) return;
    b.disabled = true;
    try {
      await post('/api/admin/responses/' + b.dataset.code, { coding: { [b.dataset.key]: b.dataset.v === '' ? null : Number(b.dataset.v) } });
      await loadSummary();
    } catch (ex) { if (ex.message !== 'unauth') alert(ex.message); b.disabled = false; }
  });

  /* ---------------- Dữ liệu từng phản hồi ---------------- */
  const optLabel = (key, v) => { if (v === null || v === undefined) return '–'; const o = F[key].options.find((x) => String(x.v) === String(v)); return o ? o.l : v; };

  async function loadRows() {
    let data;
    try { data = await api(`/api/admin/responses?${filterQuery()}&page=${page}`); } catch (_) { return; }
    $('#tableInfo').textContent = `${data.total} phản hồi khớp bộ lọc`;
    $('#rows').innerHTML = data.items.length ? data.items.map((r) => `<tr>
        <td class="mono">${esc(r.id.slice(0, 8))}…</td>
        <td><span class="badge ${r.status}">${STATUS[r.status]}</span></td>
        <td><span class="vbadge ${esc(r.validity || '')}">${esc(VALIDITY[r.validity] || '–')}</span></td>
        <td>${esc(r.startedAt)}</td><td>${esc(r.completedAt || '–')}</td>
        <td>${esc(r.source || '–')}</td><td>${esc(EXPO[r.exposure] || '–')}</td>
        <td class="num">${r.eligible === 1 ? r.rounds + '/5' : '–'}</td>
        <td class="num">${r.decision === null ? '–' : r.decision + '/4'}</td><td class="num">${r.factorCount === null ? '–' : r.factorCount + '/4'}</td>
        <td class="num">${r.intMean === null ? '–' : fmt(r.intMean)}</td>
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
      const r = await post('/api/admin/sheets-sync');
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
  async function openDetail(id) {
    let r;
    try { r = await api('/api/admin/responses/' + encodeURIComponent(id)); } catch (_) { return; }
    const a = r.answers;
    const d = r.derived;
    const item = (k, v) => `<div><dt>${esc(k)}</dt><dd>${esc(v === undefined || v === null || v === '' ? '–' : v)}</dd></div>`;
    const ans = (key, prefix) => {
      const f = F[key]; const v = a[key];
      let text;
      if (v === undefined) text = '–';
      else if (f.type === 'multi') text = v.map((x) => (/^F\d\d$/.test(x) ? x + '. ' : '') + optLabel(key, x)).join('; ');
      else if (f.type === 'text') text = v;
      else text = (f.type === 'single' && /^[A-E]$/.test(String(v)) ? v + '. ' : '') + optLabel(key, v);
      if (f.score && v !== undefined) text += `  (điểm: ${d[key + '_score']})`;
      return item((prefix ? prefix + ' ' : '') + f.label, text);
    };
    const coding = r.coding || {};
    const codeSel = (key, label, sug) => `<label>${esc(label)} <small class="muted">${sug === 1 ? '(gợi ý từ khóa: 1)' : sug === 0 ? '(gợi ý từ khóa: 0)' : ''}</small><select name="${key}" ${a[key] ? '' : 'disabled'}>
        <option value="">Chưa mã hóa</option><option value="1" ${coding[key] === 1 ? 'selected' : ''}>1 · Đúng</option><option value="0" ${coding[key] === 0 ? 'selected' : ''}>0 · Không đúng</option></select></label>`;
    let html = isAdmin() ? `<form class="admin-edit" id="editForm" data-id="${esc(r.id)}">
        <label>Trạng thái dữ liệu<select name="validity"><option value="">Tự động (${esc(VALIDITY[r.eligible === 1 ? 'valid' : r.eligible === 0 ? 'invalid' : ''] || 'chưa sàng lọc')})</option>${S.VALIDITY.map((v) => `<option value="${v.v}" ${r.validity === v.v ? 'selected' : ''}>${esc(v.l)}</option>`).join('')}</select></label>
        ${codeSel('q1', 'Mã hóa Câu 1', d.q1_suggest)}${codeSel('q11', 'Mã hóa Câu 11', d.q11_suggest)}
        <button class="btn primary" type="submit">Lưu</button><span class="muted small" id="editMsg"></span></form>` : '';
    html += `<dl class="kv">${item('Response ID', r.id)}${item('Phiên bản', r.survey_version || 'v1')}${item('Trạng thái', STATUS[r.status])}${item('Trạng thái dữ liệu', VALIDITY[r.validityNow] || '–')}${item('Bắt đầu', r.startedAt)}${item('Tương tác gần nhất', r.updatedAt)}${item('Hoàn thành', r.completedAt)}${item('Nguồn truy cập', r.source)}${item('Màn hình cuối', STEP_LABEL[r.last_step] || r.last_step)}${item('Round đã hoàn thành', r.eligible === 1 ? `${d.rounds_completed}/5` : '–')}${item('Bấm Chia sẻ / Fanpage', `${r.events && r.events.share ? 'Có' : 'Không'} / ${r.events && r.events.fanpage ? 'Có' : 'Không'}`)}</dl>`;
    html += `<div class="kv-group">Sàng lọc</div><dl class="kv">${item('S1. ' + F.email.label, a.email || '–')}${ans('age', 'S2.')}${ans('location', 'S3.')}${ans('bnpl', 'S4.')}</dl>`;
    html += `<div class="kv-group">Campaign Evaluation</div><dl class="kv">${ans('q1', 'Câu 1.')}${item('Câu 1 mã hóa', coding.q1 ?? 'Chưa mã hóa')}${ans('q2', 'Câu 2.')}`;
    if (a.q2 === 'yes') {
      html += ['q3', 'q4', 'q5', 'q6', 'q7', 'q8'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('');
      html += S.EVAL_ITEMS.map((t, i) => item(`CE${i + 1}. ${t}`, a.q9 && a.q9[i + 1] ? `${a.q9[i + 1]} – ${S.LIKERT7[a.q9[i + 1] - 1]}` : '–')).join('');
      html += item('CE Mean', fmt(d.eval_mean));
      html += ['q10', 'q11'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('') + item('Câu 11 mã hóa', coding.q11 ?? 'Chưa mã hóa');
      html += ['q12', 'q13', 'q14', 'q15'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('');
    } else html += item('Ghi chú', 'Chưa từng / không chắc đã tiếp cận chiến dịch – bỏ qua Câu 3-15');
    html += '</dl>';
    S.ROUNDS.forEach((rd) => {
      const sec = d.round_seconds && d.round_seconds[rd.key];
      html += `<div class="kv-group">${rd.final ? 'Final Round' : 'Round ' + rd.num} · ${esc(rd.title)}${sec !== null && sec !== undefined ? ` <small>(${dur(sec)})</small>` : ''}</div><dl class="kv">${rd.questions.map((k) => ans(k, (F[k].code || k.toUpperCase()) + '.')).join('')}</dl>`;
    });
    html += `<div class="kv-group">Chỉ số Decision Check</div><dl class="kv">${item('Decision Check Score (0-4)', d.decision_score)}${item('Factor_Count (0-4)', d.factor_count)}${item('Full_4_Factor_Selection', d.full_selection)}${item('Select_All', d.select_all)}</dl>`;
    html += '<div class="kv-group">Intention Check</div><dl class="kv">';
    html += S.INT_ITEMS.map((it) => item(`${it.code}. ${it.l}`, a[it.key] ? `${a[it.key]} – ${S.LIKERT7[a[it.key] - 1]}` : '–')).join('');
    html += item('INT_Mean', d.int_mean === null ? null : fmt(d.int_mean));
    html += `</dl><div class="kv-group">Website Feedback</div><dl class="kv">${ans('wf1', 'WF1.')}${ans('wf2', 'WF2.')}</dl>`;
    $('#drawerContent').innerHTML = html;
    $('#drawer').hidden = false;
    const f = $('#editForm');
    if (f) f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      const body = { validity: fd.get('validity') || null, coding: {} };
      ['q1', 'q11'].forEach((k) => { if (a[k]) body.coding[k] = fd.get(k) === '' ? null : Number(fd.get(k)); });
      try {
        await post('/api/admin/responses/' + f.dataset.id, body);
        $('#editMsg').textContent = 'Đã lưu.';
        loadSummary(); loadRows();
      } catch (ex) { if (ex.message !== 'unauth') $('#editMsg').textContent = ex.message; }
    });
  }
  $('#rows').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) openDetail(b.dataset.view); });
  $('#drawer').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) $('#drawer').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#drawer').hidden = true; });

  /* ---------------- Khởi động ---------------- */
  fetch('/api/admin/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((u) => { if (u) { me = u; showDash(); } else showLogin(); })
    .catch(showLogin);
})();
