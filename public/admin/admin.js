(function () {
  'use strict';
  const S = window.SURVEY;
  const F = S.fields;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (x, suf) => (x === null || x === undefined ? '–' : String(x).replace('.', ',') + (suf || ''));
  const STATUS = { completed: 'Hợp lệ - Hoàn thành', in_progress: 'Chưa hoàn thành', invalid: 'Không hợp lệ' };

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
  const kpi = (label, value, sub, hl) => `<div class="kpi ${hl ? 'hl' : ''}"><div class="k-label">${esc(label)}</div><div class="k-value">${value}</div>${sub ? `<div class="k-sub">${esc(sub)}</div>` : ''}</div>`;
  function bars(list, opt) {
    const o = opt || {};
    if (!list || !list.length) return '<p class="empty">Chưa có dữ liệu.</p>';
    const max = o.max || Math.max(1, ...list.map((x) => (o.value ? o.value(x) : x.pct) || 0));
    return `<div class="bars">${list.map((x) => {
      const val = (o.value ? o.value(x) : x.pct) || 0;
      const right = o.right ? o.right(x) : `${x.n} <small>(${fmt(x.pct, '%')})</small>`;
      return `<div class="bar-row"><div class="bar-label" title="${esc(x.label)}">${esc(x.label)}</div><div class="bar-track"><div class="bar-fill ${o.cls ? o.cls(x) : ''}" style="width:${(val / max) * 100}%"></div></div><div class="bar-val">${right}</div></div>`;
    }).join('')}</div>`;
  }
  const panel = (title, sub, body) => `<div class="panel"><h3>${esc(title)}</h3>${sub ? `<div class="p-sub">${esc(sub)}</div>` : ''}${body}</div>`;

  /* ---------------- Tổng hợp ---------------- */
  async function loadSummary() {
    try { summary = await api('/api/admin/summary'); } catch (_) { return; }
    $('#updated').textContent = 'Cập nhật: ' + new Date(summary.generatedAt).toLocaleString('vi-VN');
    renderOverview(); renderCampaign(); renderDecision(); renderIntention(); renderAudience();
  }

  function renderOverview() {
    const o = summary.overview;
    $('[data-panel="overview"]').innerHTML = `
      <h2 class="section-title">Tổng quan dữ liệu</h2>
      <div class="kpis">
        ${kpi('Lượt truy cập', o.visits, 'Số phiên mở trang khảo sát')}
        ${kpi('Lượt bắt đầu khảo sát', o.starts, 'Đã đồng ý & bắt đầu')}
        ${kpi('Phản hồi hợp lệ', o.valid, 'Đạt cả 3 tiêu chí sàng lọc', true)}
        ${kpi('Phản hồi không hợp lệ', o.invalid, 'Không đạt sàng lọc')}
        ${kpi('Hoàn thành', o.completed, `Tỷ lệ hoàn thành: ${fmt(o.completionRate, '%')} (trên số hợp lệ)`, true)}
        ${kpi('Chưa hoàn thành', o.incomplete, `${o.validIncomplete} đã qua sàng lọc`)}
      </div>
      <div class="grid2">
        ${panel('Phễu khảo sát', 'Số lượt qua từng giai đoạn', bars([
          { label: 'Truy cập', n: o.visits },
          { label: 'Bắt đầu', n: o.starts },
          { label: 'Hợp lệ (qua sàng lọc)', n: o.valid },
          { label: 'Hoàn thành', n: o.completed }
        ], { value: (x) => x.n, max: Math.max(1, o.visits, o.starts), right: (x) => String(x.n) }))}
        ${panel('Chỉ số chính', `Dựa trên ${summary.decision.base} phản hồi hợp lệ đã hoàn thành`, `<div class="kpis" style="margin:0">
          ${kpi('Awareness Rate', fmt(summary.campaign.awarenessRate, '%'))}
          ${kpi('Avg. Decision Check', fmt(summary.decision.mean), 'Thang 0-4')}
          ${kpi('Avg. INT Score', fmt(summary.intention.mean), 'Thang 1-7')}
          ${kpi('Positive Intention', fmt(summary.intention.positiveRate, '%'))}
        </div>`)}
      </div>`;
  }

  function renderCampaign() {
    const c = summary.campaign;
    const note = `Tính trên ${c.awareBase} người đã tiếp cận chiến dịch (Câu 2 = “Đã từng”)`;
    $('[data-panel="campaign"]').innerHTML = `
      <h2 class="section-title">Campaign Evaluation</h2>
      <p class="section-note">Awareness tính trên ${c.base} phản hồi hợp lệ đã hoàn thành; các chỉ số còn lại tính trên nhóm đã tiếp cận.</p>
      <div class="kpis">
        ${kpi('Awareness Rate', fmt(c.awarenessRate, '%'), `${c.awareBase}/${c.base} đã từng biết chiến dịch`, true)}
        ${kpi('Campaign Evaluation Mean', fmt(c.evalMean), 'Trung bình Câu 8 (1-7)', true)}
        ${kpi('Campaign Liking Mean', fmt(c.likingMean), 'Câu 7 (1-5)')}
        ${kpi('Message Recall', fmt(c.messageRecallRate, '%'), 'Câu 11: đã từng thấy/nghe thông điệp')}
        ${kpi('Message Understanding Rate', fmt(c.understandingRate, '%'), 'Câu 12: chọn đúng thông điệp (B)', true)}
        ${kpi('Tagline Recall (tự nhớ)', fmt(c.taglineRecall.pct, '%'), `Câu 10: ${c.taglineRecall.n} người có ghi lại`)}
        ${kpi('Message Relevance Mean', fmt(c.relevanceMean), 'Câu 13 (1-5)')}
        ${kpi('Unaided Recall', fmt(c.unaidedRecall.pct, '%'), `Câu 1: ${c.unaidedRecall.n} người nhắc được một chiến dịch`)}
      </div>
      <div class="grid2">
        ${panel('Campaign Awareness (Câu 2)', `Trên ${c.base} phản hồi`, bars(c.awareness))}
        ${panel('Campaign Exposure theo kênh (Câu 3)', note + ' · chọn nhiều', bars(c.channels))}
        ${panel('Kênh tiếp cận đầu tiên (Câu 4)', note, bars(c.firstChannel, { cls: () => 'alt' }))}
        ${panel('Content Exposure theo nội dung (Câu 5)', note + ' · chọn nhiều', bars(c.content))}
        ${panel('Content Recall – nội dung ấn tượng nhất (Câu 6)', note, bars(c.contentRecall, { cls: () => 'alt' }))}
        ${panel('Mức độ yêu thích (Câu 7)', note, bars(c.liking))}
        ${panel('Campaign Evaluation – trung bình từng nhận định (Câu 8)', 'Thang 1-7', bars(c.evalItems.map((x, i) => ({ label: `${i + 1}. ${x.text}`, mean: x.mean })), { value: (x) => x.mean || 0, max: 7, right: (x) => fmt(x.mean), cls: () => 'good' }))}
        ${panel('Message Recognition (Câu 11)', note, bars(c.messageRecognition))}
        ${panel('Message Understanding (Câu 12)', note + ' · B là thông điệp của chiến dịch', bars(c.understanding.map((x) => ({ ...x, label: `${x.v}. ${x.label}` })), { cls: (x) => (x.v === 'B' ? 'good' : '') }))}
        ${panel('Message Relevance (Câu 13)', note, bars(c.relevance))}
      </div>`;
  }

  function renderDecision() {
    const d = summary.decision;
    const max = Math.max(1, ...d.distribution.map((x) => x.n));
    $('[data-panel="decision"]').innerHTML = `
      <h2 class="section-title">Decision Check</h2>
      <p class="section-note">Tính trên ${d.base} phản hồi hợp lệ đã hoàn thành. Rate = tỷ lệ chọn phương án thể hiện sự cân nhắc.</p>
      <div class="kpis">
        ${kpi('Average Decision Check Score', fmt(d.mean), 'Thang 0-4', true)}
        ${d.rounds.map((r) => kpi(`${r.code} Rate`, fmt(r.rate, '%'), r.title)).join('')}
      </div>
      <div class="grid2">
        ${panel('Decision Check Distribution', 'Số người theo từng mức điểm', `<div class="cols">${d.distribution.map((x) => `<div class="col"><div class="col-bar" style="height:${(x.n / max) * 100}%"><span>${x.n} (${fmt(x.pct, '%')})</span></div><div class="col-x">${x.score}/4</div></div>`).join('')}</div>`)}
        ${panel('Tỷ lệ cân nhắc theo yếu tố', '', bars(d.rounds.map((r) => ({ label: r.code, pct: r.rate })), { max: 100, right: (x) => fmt(x.pct, '%'), cls: () => 'good' }))}
        ${d.rounds.map((r) => panel(`${r.code} – phân bố lựa chọn`, r.title, bars(r.choices.map((x) => ({ ...x, label: `${x.v}. ${x.label}` })), { cls: (x) => (x.v === S.ROUNDS.find((y) => y.key === r.key).best ? 'good' : '') }))).join('')}
      </div>`;
  }

  function renderIntention() {
    const t = summary.intention;
    $('[data-panel="intention"]').innerHTML = `
      <h2 class="section-title">Intention Check</h2>
      <p class="section-note">Tính trên ${t.base} phản hồi hợp lệ đã hoàn thành. Thang 1-7. Positive Intention = INT Score ≥ ${t.positiveMin} (từ “Hơi đồng ý” trở lên).</p>
      <div class="kpis">
        ${t.items.map((it) => kpi(`${it.code} Mean`, fmt(it.mean))).join('')}
        ${kpi('Average INT Score', fmt(t.mean), 'Trung bình INT1-INT3', true)}
        ${kpi('Positive Intention Rate', fmt(t.positiveRate, '%'), '', true)}
      </div>
      ${panel('Trung bình từng câu', '', bars(t.items.map((it) => ({ label: `${it.code}. ${it.text}`, mean: it.mean })), { value: (x) => x.mean || 0, max: 7, right: (x) => fmt(x.mean), cls: () => 'good' }))}`;
  }

  function renderAudience() {
    const a = summary.audience;
    $('[data-panel="audience"]').innerHTML = `
      <h2 class="section-title">Audience Analysis</h2>
      <div class="grid2">
        ${panel('Phân nhóm độ tuổi', `Tất cả ${a.screenedBase} người đã trả lời sàng lọc (gồm cả không hợp lệ)`, bars(a.age))}
        ${panel('Phân nhóm trải nghiệm BNPL', 'Tất cả người đã trả lời sàng lọc', bars(a.bnpl))}
        ${panel('Khu vực TP.HCM', 'Tất cả người đã trả lời sàng lọc', bars(a.location))}
        ${panel('Đã / chưa tiếp cận chiến dịch', 'Phản hồi hợp lệ đã hoàn thành', bars(a.exposure))}
      </div>
      <div class="panel" style="margin-top:16px">
        <h3>So sánh Decision Check & INT Score giữa các nhóm tiếp cận</h3>
        <div class="p-sub">Người chưa tiếp cận vẫn được tính trong Decision Check và Intention Check.</div>
        <div class="table-wrap"><table class="table cmp">
          <thead><tr><th>Nhóm</th><th class="num">n</th><th class="num">Avg. Decision Check (0-4)</th><th class="num">Avg. INT Score (1-7)</th><th class="num">Positive Intention</th></tr></thead>
          <tbody>${a.comparison.map((g) => `<tr><td>${esc(g.label)}</td><td class="num">${g.n}</td><td class="num">${fmt(g.dcMean)}</td><td class="num">${fmt(g.intMean)}</td><td class="num">${fmt(g.positiveRate, '%')}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>`;
  }

  /* ---------------- Dữ liệu từng phản hồi ---------------- */
  function fillSelect(name, key) {
    const sel = $(`#filters [name="${name}"]`);
    F[key].options.forEach((o) => sel.insertAdjacentHTML('beforeend', `<option value="${esc(o.v)}">${esc(o.l)}</option>`));
  }
  fillSelect('age', 'age'); fillSelect('location', 'location'); fillSelect('bnpl', 'bnpl'); fillSelect('exposure', 'q2');

  const filterQuery = () => new URLSearchParams(Array.from(new FormData($('#filters'))).filter(([, v]) => v)).toString();
  const optLabel = (key, v) => { if (v === null || v === undefined) return '–'; const o = F[key].options.find((x) => String(x.v) === String(v)); return o ? o.l : v; };

  async function loadRows() {
    let data;
    try { data = await api(`/api/admin/responses?${filterQuery()}&page=${page}`); } catch (_) { return; }
    $('#tableInfo').textContent = `${data.total} phản hồi khớp bộ lọc`;
    $('#rows').innerHTML = data.items.length ? data.items.map((r) => `<tr>
        <td class="mono">${esc(r.id.slice(0, 8))}…</td>
        <td><span class="badge ${r.status}">${STATUS[r.status]}</span></td>
        <td>${esc(r.startedAt)}</td><td>${esc(r.completedAt || '–')}</td>
        <td>${esc(optLabel('age', r.age))}</td><td>${esc(optLabel('bnpl', r.bnpl))}</td><td>${esc(optLabel('q2', r.exposure))}</td>
        <td class="num">${fmt(r.dcScore)}</td><td class="num">${fmt(r.intScore)}</td>
        <td><button class="btn" type="button" data-view="${esc(r.id)}">Xem</button></td></tr>`).join('')
      : '<tr><td colspan="10" class="empty">Không có phản hồi nào.</td></tr>';
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    $('#pager').innerHTML = pages > 1 ? `<button class="btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ Trước</button><span class="muted">Trang ${page}/${pages}</span><button class="btn" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>Sau ›</button>` : '';
  }
  let filterTimer;
  $('#filters').addEventListener('input', () => { clearTimeout(filterTimer); filterTimer = setTimeout(() => { page = 1; loadRows(); }, 250); });
  $('#filters').addEventListener('reset', () => setTimeout(() => { page = 1; loadRows(); }));
  $('#pager').addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b && !b.disabled) { page = Number(b.dataset.page); loadRows(); } });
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
    const item = (k, v) => `<div><dt>${esc(k)}</dt><dd>${esc(v === undefined || v === null || v === '' ? '–' : v)}</dd></div>`;
    const ans = (key, prefix) => {
      const f = F[key]; const v = a[key];
      let text;
      if (v === undefined) text = '–';
      else if (f.type === 'multi') text = v.map((x) => optLabel(key, x)).join('; ');
      else if (f.type === 'text') text = v;
      else text = (f.type === 'single' && /^[A-D]$/.test(String(v)) ? v + '. ' : '') + optLabel(key, v);
      return item((prefix ? prefix + ' ' : '') + f.label, text);
    };
    const d = r.derived;
    let html = `<dl class="kv">${item('Response ID', r.id)}${item('Trạng thái', STATUS[r.status])}${item('Bắt đầu', r.startedAt)}${item('Hoàn thành', r.completedAt)}${item('Bước cuối', r.last_step)}</dl>`;
    html += `<div class="kv-group">Sàng lọc</div><dl class="kv">${ans('age')}${ans('location')}${ans('bnpl')}</dl>`;
    html += `<div class="kv-group">Campaign</div><dl class="kv">${ans('q1', 'Câu 1.')}${ans('q2', 'Câu 2.')}`;
    if (a.q2 === 'yes') {
      html += ['q3', 'q4', 'q5', 'q6', 'q7'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('');
      html += S.EVAL_ITEMS.map((t, i) => item(`Câu 8.${i + 1} ${t}`, a.q8 && a.q8[i + 1] ? `${a.q8[i + 1]} – ${S.LIKERT7[a.q8[i + 1] - 1]}` : '–')).join('');
      html += item('Campaign Evaluation Mean', fmt(d.eval_mean));
      html += ['q9', 'q10', 'q11', 'q12', 'q13'].map((k) => ans(k, 'Câu ' + k.slice(1) + '.')).join('');
    } else html += item('Ghi chú', 'Chưa tiếp cận / không nhớ chiến dịch – bỏ qua Câu 3-13');
    html += `</dl><div class="kv-group">Decision Check</div><dl class="kv">`;
    html += S.ROUNDS.map((rd) => item(`${rd.code} – ${rd.title}`, a[rd.key] ? `${a[rd.key]}. ${optLabel(rd.key, a[rd.key])} (điểm: ${d[rd.key + '_score']})` : '–')).join('');
    html += item('Decision Check Score', d.dc_score === null ? '–' : d.dc_score + '/4');
    html += `</dl><div class="kv-group">Intention Check</div><dl class="kv">`;
    html += S.INT_ITEMS.map((it) => item(`${it.code}. ${it.l}`, a[it.key] ? `${a[it.key]} – ${S.LIKERT7_INT[a[it.key] - 1]}` : '–')).join('');
    html += item('INT Score', fmt(d.int_score));
    html += `</dl><div class="kv-group">Feedback</div><dl class="kv">${ans('feedback')}</dl>`;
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
