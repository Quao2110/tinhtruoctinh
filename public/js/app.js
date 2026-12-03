/* TÍNH TRƯỚC KHI TING – luồng khảo sát */
(function () {
  'use strict';
  const S = window.SURVEY;
  const F = S.fields;
  const T = S.texts;
  const ART = window.ART;
  const LS_KEY = 'ttkt_state_v2';
  const LETTERS = 'ABCDEFGH';

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const progressEl = document.getElementById('progress');
  const progressFill = document.getElementById('progressFill');
  const progressLabel = document.getElementById('progressLabel');
  const btnBackTop = document.getElementById('btnBackTop');

  /* ---------------- Trạng thái (lưu trên máy để không mất dữ liệu khi tải lại) ---------------- */
  let state = load() || fresh();
  function fresh() { return { id: null, step: 'intro', answers: {}, completed: false, locked: [], order: {}, phase: {} }; }
  const isMobile = () => window.matchMedia('(max-width: 979px)').matches;
  function load() {
    try { const s = JSON.parse(localStorage.getItem(LS_KEY)); return s && s.answers ? Object.assign(fresh(), s) : null; } catch (_) { return null; }
  }
  function persist() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (_) { /* bỏ qua */ } }
  function clearPersist() { try { localStorage.removeItem(LS_KEY); } catch (_) { /* bỏ qua */ } }
  const A = () => state.answers;

  // Nguồn truy cập: ?utm_source=... hoặc ?src=..., nếu không có thì lấy tên miền trang giới thiệu
  function trafficSource() {
    try {
      const q = new URLSearchParams(location.search);
      const v = q.get('utm_source') || q.get('src') || q.get('ref');
      if (v) return v.slice(0, 60).replace(/[^\w.\-]/g, '');
      if (document.referrer) {
        const h = new URL(document.referrer).hostname.replace(/^(www|m|l|lm)\./, '');
        if (h && h !== location.hostname) return h;
      }
    } catch (_) { /* bỏ qua */ }
    return 'direct';
  }
  const SOURCE = trafficSource();

  /* ---------------- Gọi API ---------------- */
  async function api(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    let data = {};
    try { data = await res.json(); } catch (_) { /* rỗng */ }
    if (!res.ok) { const e = new Error(data.error || 'Lỗi kết nối'); e.status = res.status; e.data = data; throw e; }
    return data;
  }
  // Tự động lưu tuần tự (không chặn người dùng)
  let saveChain = Promise.resolve();
  function autosave() {
    if (!state.id || state.completed) return saveChain;
    const payload = { answers: A(), step: state.step };
    saveChain = saveChain.then(() => api(`/api/responses/${state.id}`, payload)).catch((e) => {
      if (e.status === 404 || e.status === 409) return;
      console.warn('Autosave lỗi, sẽ thử lại ở bước sau', e);
    });
    return saveChain;
  }
  async function saveWith(action, extra) {
    await saveChain.catch(() => {});
    return api(`/api/responses/${state.id}`, Object.assign({ answers: A(), step: state.step, action }, extra || {}));
  }

  // Ghi nhận lượt truy cập (1 lần mỗi phiên trình duyệt)
  try {
    if (!sessionStorage.getItem('ttkt_visit')) {
      sessionStorage.setItem('ttkt_visit', '1');
      api('/api/visit').catch(() => {});
    }
  } catch (_) { /* bỏ qua */ }

  /* ---------------- Tiện ích ---------------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }
  const ROUND_BY_STEP = {};
  S.ROUNDS.forEach((r) => { ROUND_BY_STEP['round_' + r.key] = r; });
  const aware = () => A().q2 === 'yes';

  function isAnswered(key) {
    const f = F[key]; const v = A()[key];
    if (f.type === 'bool') return v === true;
    if (f.type === 'multi') return Array.isArray(v) && v.length > 0;
    if (f.type === 'grid') return !!v && f.items.every((_, i) => v[i + 1] !== undefined);
    return v !== undefined && v !== null && v !== '';
  }
  const ptsOf = (v) => (F.dc5c.options.find((o) => o.v === v) || {}).pts || 0;
  function scores() {
    const a = A();
    const decision = S.MAIN_ROUNDS.reduce((s, r) => s + (a[r.questions[0]] === F[r.questions[0]].best ? 1 : 0), 0);
    const calc = ['dc2b', 'dc3b', 'dc4b'].reduce((s, k) => s + (a[k] === F[k].best ? 1 : 0), 0);
    const integrated = (a.dc5c || []).reduce((s, v) => s + ptsOf(v), 0);
    return { decision, calc, integrated };
  }

  // Thứ tự phương án được đảo ngẫu nhiên một lần cho mỗi người (giữ "Tôi không chắc" ở cuối)
  function orderedOptions(key) {
    const f = F[key];
    if (!f.shuffle) return f.options;
    let ord = state.order[key];
    const codes = f.options.map((o) => String(o.v));
    if (!Array.isArray(ord) || ord.length !== codes.length || !codes.every((c) => ord.includes(c))) {
      const move = f.options.filter((o) => !o.fixed).map((o) => String(o.v));
      for (let i = move.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [move[i], move[j]] = [move[j], move[i]]; }
      ord = move.concat(f.options.filter((o) => o.fixed).map((o) => String(o.v)));
      state.order[key] = ord;
      persist();
    }
    return ord.map((c) => f.options.find((o) => String(o.v) === c));
  }

  /* ---------------- Danh sách bước (có phân nhánh) ---------------- */
  function steps() {
    const s = ['intro', 'privacy', 'screening', 'campaign_awareness'];
    if (aware()) s.push('campaign_channels', 'campaign_content', 'campaign_eval', 'campaign_recall');
    s.push('dc_intro');
    S.ROUNDS.forEach((r) => s.push('round_' + r.key));
    s.push('intention');
    if (aware()) s.push('campaign_message'); // Câu 11-13 hỏi sau Intention Check
    s.push('result');
    return s;
  }

  /* ---------------- Thành phần câu hỏi ---------------- */
  function title(key, num, optional) {
    return `<legend class="q-title">${num ? `<span class="q-num">${esc(num)}</span>` : ''}${esc(F[key].label)}${optional ? '<span class="q-optional">Không bắt buộc</span>' : ''}</legend>`
      + (F[key].hint ? `<p class="q-hint">${esc(F[key].hint)}</p>` : '');
  }
  function optionsFor(key) {
    const a = A();
    // Câu 4 / Câu 6 chỉ hiện các phương án đã chọn ở Câu 3 / Câu 5
    if (key === 'q4' && a.q3 && a.q3.length) return F.q4.options.filter((o) => a.q3.includes(o.v) || o.v === 'dontremember');
    if (key === 'q6' && a.q5 && a.q5.length) return F.q6.options.filter((o) => a.q5.includes(o.v) || o.v === 'dontremember' || o.v === 'none');
    return orderedOptions(key);
  }
  function qChoice(key, num, opt) {
    const o = opt || {};
    const f = F[key];
    const multi = f.type === 'multi';
    const v = A()[key];
    const items = optionsFor(key).map((op, i) => {
      const on = multi ? (v || []).includes(op.v) : String(v) === String(op.v);
      const letter = o.letters === 'position' ? LETTERS[i] : op.v;
      return `<button type="button" class="opt" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${on}" data-q="${key}" data-v="${esc(op.v)}">`
        + (o.letters ? `<span class="opt-letter">${esc(letter)}</span>` : '<span class="opt-mark"></span>')
        + `<span class="opt-label">${esc(op.l)}</span></button>`;
    }).join('');
    const counter = f.max ? `<div class="sel-count" data-selcount="${key}">Đã chọn <b>${(v || []).length}</b>/${f.max} phương án</div>` : '';
    // Phương án ngắn xếp 2 cột (giữ nguyên kích thước nút) để giảm cuộn trang
    const maxLen = Math.max(...optionsFor(key).map((op) => String(op.l).length));
    const layout = o.cols || maxLen <= 26 ? 'cols-2' : maxLen <= 64 ? 'auto-2' : '';
    return `<fieldset class="q" data-qwrap="${key}">${o.noTitle ? '' : title(key, num)}`
      + `<div class="opts ${layout}" role="${multi ? 'group' : 'radiogroup'}">${items}</div>${counter}`
      + `<p class="q-err">${multi ? 'Vui lòng chọn ít nhất một phương án.' : 'Vui lòng chọn một phương án.'}</p></fieldset>`;
  }
  function qText(key, num, placeholder) {
    const v = A()[key] || '';
    return `<fieldset class="q" data-qwrap="${key}">${title(key, num, !F[key].required)}`
      + `<textarea class="text-input" data-text="${key}" maxlength="${S.TEXT_MAX}" placeholder="${esc(placeholder || 'Nhập câu trả lời của bạn...')}">${esc(v)}</textarea>`
      + `<div class="char-count"><span data-count="${key}">${v.length}</span>/${S.TEXT_MAX}</div></fieldset>`;
  }
  function scaleRow(key, item, labels, value) {
    const btns = labels.map((l, i) => `<button type="button" class="scale-btn" role="radio" aria-checked="${value === i + 1}" aria-label="${i + 1} - ${esc(l)}" title="${esc(l)}" data-q="${key}"${item ? ` data-item="${item}"` : ''} data-v="${i + 1}">${i + 1}</button>`).join('');
    return `<div class="likert-row ${labels.length === 5 ? 's5' : ''}" role="radiogroup">${btns}</div>`
      + `<div class="scale-ends"><span>${esc(labels[0])}</span><span>${esc(labels[labels.length - 1])}</span></div>`
      + `<div class="scale-picked" data-picked="${key}${item ? '-' + item : ''}">${value ? esc(labels[value - 1]) : ''}</div>`;
  }
  function qLikert(key, stmtHtml) {
    const labels = F[key].options.map((o) => o.l);
    return `<fieldset class="q likert" data-qwrap="${key}"><legend class="likert-stmt">${stmtHtml}</legend>${scaleRow(key, null, labels, A()[key])}<p class="q-err">Vui lòng chọn mức độ.</p></fieldset>`;
  }
  // Lưới nhận định hiển thị từng nhận định một (tự chuyển sang nhận định tiếp theo sau khi chọn)
  const gridIdx = {};
  const firstMissingItem = (key) => { const v = A()[key] || {}; const i = F[key].items.findIndex((_, j) => v[j + 1] === undefined); return i < 0 ? null : i + 1; };
  function qGrid(key, num) {
    const f = F[key];
    const n = f.items.length;
    const labels = f.options.map((o) => o.l);
    const v = A()[key] || {};
    const cur = gridIdx[key] || firstMissingItem(key) || 1;
    gridIdx[key] = cur;
    const items = f.items.map((stmt, i) => `<div class="likert ${i + 1 === cur ? 'active' : ''}" data-item-wrap="${i + 1}"><div class="likert-stmt"><span class="idx">${i + 1}.</span>${esc(stmt)}</div>${scaleRow(key, i + 1, labels, v[i + 1])}</div>`).join('');
    const done = Object.keys(v).length;
    const nav = `<div class="grid-nav">
        <button type="button" class="gn-btn" data-gridmove="-1" ${cur <= 1 ? 'disabled' : ''} aria-label="Nhận định trước">‹</button>
        <span class="gn-dots">${f.items.map((_, i) => `<button type="button" class="gn-dot ${v[i + 1] !== undefined ? 'done' : ''} ${i + 1 === cur ? 'on' : ''}" data-gridgo="${i + 1}" aria-label="Nhận định ${i + 1}"></button>`).join('')}</span>
        <span class="gn-count">${done}/${n} đã đánh giá</span>
        <button type="button" class="gn-btn" data-gridmove="1" ${cur >= n ? 'disabled' : ''} aria-label="Nhận định tiếp theo">›</button></div>`;
    return `<fieldset class="q" data-qwrap="${key}" data-num="${esc(num)}">${title(key, num)}<p class="q-hint">1 = Hoàn toàn không đồng ý · 7 = Hoàn toàn đồng ý</p>${nav}<div class="grid-items stepper">${items}</div><p class="q-err">Vui lòng đánh giá đủ ${n} nhận định.</p></fieldset>`;
  }
  function gridGo(key, idx) {
    const node = app.querySelector(`[data-qwrap="${key}"]`);
    if (!node) return;
    gridIdx[key] = Math.min(Math.max(1, idx), F[key].items.length);
    const hadErr = node.classList.contains('has-err');
    node.outerHTML = qGrid(key, node.dataset.num);
    if (hadErr && !isAnswered(key)) app.querySelector(`[data-qwrap="${key}"]`).classList.add('has-err');
  }

  // Sau khi chọn, tự cuộn tới câu tiếp theo còn trống nếu câu đó đang nằm dưới màn hình
  let advanceTimer;
  function advanceFrom(wrap) {
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(() => {
      const qs = Array.from(app.querySelectorAll('[data-qwrap]'));
      const nextQ = qs.slice(qs.indexOf(wrap) + 1).find((n) => F[n.dataset.qwrap] && !isAnswered(n.dataset.qwrap) && F[n.dataset.qwrap].type !== 'text');
      if (!nextQ) return;
      const top = nextQ.getBoundingClientRect().top;
      if (top > window.innerHeight * 0.55) nextQ.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 320);
  }
  function nav(o) {
    const opt = Object.assign({ back: true, next: 'TIẾP TỤC' }, o || {});
    return `<div class="nav">${opt.back && canGoBack() ? '<button type="button" class="btn btn-ghost" data-act="back">Quay lại</button>' : ''}<button type="button" class="btn btn-primary" data-act="next">${esc(opt.next)}</button></div>`;
  }
  const section = (label) => `<span class="eyebrow">${esc(label)}</span>`;
  const speech = (name, say, cls) => `<div class="speaker ${cls || ''}">${ART.character(name)}${say ? `<div class="bubble">${esc(say)}</div>` : ''}</div>`;

  /* ---------------- Thẻ tình huống ---------------- */
  function productCard(p) {
    return `<div class="product">
      <div class="product-media">${ART.product(p)}${p.flash ? `<span class="flash">⚡ ${esc(p.flash)}</span>` : ''}</div>
      <div class="product-info">
        <div class="product-name">${esc(p.name)}</div>
        <div class="price-row"><span class="price">${esc(p.price)}</span>${p.oldPrice ? `<s class="old-price">${esc(p.oldPrice)}</s>` : ''}</div>
        ${p.installment ? `<div class="installment"><span>Mua trước trả sau</span><b>${esc(p.installment)}</b></div>` : ''}
        ${(p.tags || []).map((t) => `<span class="ptag">${esc(t)}</span>`).join('')}
        ${p.meta ? `<div class="pmeta">★ ${esc(p.meta)}</div>` : ''}
      </div></div>`;
  }
  function infoTable(t) {
    return `<div class="info-table">${t.title ? `<div class="it-title">${esc(t.title)}</div>` : ''}
      <table><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${t.rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function schedule(sc) {
    return `<div class="info-table"><div class="it-title">${esc(sc.title)}</div>
      <div class="sched">${sc.items.map((it) => `<div class="sched-item"><span class="si-label">${esc(it.label)}</span><span class="si-day">${esc(it.day)}</span><span class="si-sub">Ngày đến hạn</span><b>${esc(it.amount)}</b></div>`).join('')}</div>
      <div class="sched-notes">${sc.notes.map((n) => `<div><span>${esc(n[0])}</span><b>${esc(n[1])}</b></div>`).join('')}</div></div>`;
  }

  /* ---------------- Định nghĩa từng màn hình ---------------- */
  const STEPS = {
    intro: {
      noProgress: true,
      render: () => `<div class="hero">
        <div class="hero-art">${ART.character('chi-tu', 'hero-char')}</div>
        <h1>TÍNH TRƯỚC KHI <span>TING</span></h1>
        <div class="tagline">${esc(T.tagline)}</div>
        ${T.intro.map((p) => `<p>${esc(p)}</p>`).join('')}
        <div class="meta-row"><span class="chip">⏱ 7-10 phút</span><span class="chip">🔒 Ẩn danh</span><span class="chip">🛍 5 tình huống</span></div>
        <div class="nav"><button type="button" class="btn btn-primary" data-act="next">BẮT ĐẦU</button></div>
      </div>`
    },
    privacy: {
      noProgress: true,
      required: ['consent'],
      render: () => `${section('Trước khi bắt đầu')}
        <h2 class="screen-title">Thông báo quyền riêng tư</h2>
        <div class="notice">${esc(T.privacy)}</div>
        <fieldset class="q" data-qwrap="consent" style="margin-bottom:6px">
          <button type="button" class="toggle" role="checkbox" aria-checked="${A().consent === true}" data-q="consent" data-v="1"><span class="box"></span><span>${esc(T.consent)}</span></button>
          <p class="q-err">Bạn cần đồng ý để tiếp tục.</p>
        </fieldset>
        ${nav({ next: 'ĐỒNG Ý & TIẾP TỤC' })}`,
      async onNext() {
        if (state.id) return true;
        const r = await api('/api/responses', { source: SOURCE });
        state.id = r.id;
        return true;
      }
    },
    screening: {
      required: ['age', 'location', 'bnpl'],
      render: () => `${section('Màn hình 01 · Sàng lọc')}
        <h2 class="screen-title">Làm quen một chút nhé!</h2>
        ${qChoice('age', '1.')}${qChoice('location', '2.', { cols: true })}${qChoice('bnpl', '3.')}
        ${nav({ back: false })}`,
      async onNext() {
        const r = await saveWith('screen');
        if (r.eligible === false) { goTerminal('ineligible'); return false; }
        return true;
      }
    },
    campaign_awareness: {
      required: ['q2'],
      render: () => `${section('Màn hình 02 · Campaign Evaluation')}
        <h2 class="screen-title">Bạn có nhớ không?</h2>
        ${qText('q1', 'Câu 1.')}${qChoice('q2', 'Câu 2.')}${nav()}`
    },
    campaign_channels: {
      required: ['q3', 'q4'],
      render: () => `${section('Campaign · Kênh tiếp cận')}${qChoice('q3', 'Câu 3.')}${qChoice('q4', 'Câu 4.')}${nav()}`
    },
    campaign_content: {
      required: ['q5', 'q6', 'q7'],
      render: () => `${section('Campaign · Nội dung tiếp cận')}${qChoice('q5', 'Câu 5.')}${qChoice('q6', 'Câu 6.')}${qChoice('q7', 'Câu 7.')}${nav()}`
    },
    campaign_eval: {
      required: ['q8'],
      render: () => `${section('Campaign · Đánh giá nội dung')}${qGrid('q8', 'Câu 8.')}${nav()}`
    },
    campaign_recall: {
      required: [],
      render: () => `${section('Campaign · Ghi nhớ')}${qText('q9', 'Câu 9.')}${qText('q10', 'Câu 10.', 'Ghi lại theo trí nhớ của bạn (có thể để trống nếu không nhớ)')}${nav()}`
    },
    dc_intro: {
      render: () => `${section('Màn hình 03 · Decision Check')}
        ${speech('em-trai-nhay', 'Sẵn sàng chưa nè?', 'center')}
        <h2 class="screen-title center">VÀO CUỘC THÔI!</h2>
        <p class="lead">${esc(T.dcIntro)}</p>
        <ol class="step-list">${S.ROUNDS.map((r) => `<li><b>${r.final ? 'FINAL' : 'ROUND ' + r.num}</b>${esc(r.title)}</li>`).join('')}</ol>
        <ul class="rules">${T.dcRules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        ${nav({ next: 'BẮT ĐẦU TRẢI NGHIỆM' })}`
    },
    intention: {
      required: S.INT_ITEMS.map((i) => i.key),
      render: () => `${section('Màn hình 04 · Intention Check')}
        ${speech('chi-ca', '', 'small')}
        <h2 class="screen-title">${esc(T.intTitle)}</h2>
        <p class="lead">${esc(T.intIntro)}</p>
        <p class="q-hint">1 = Hoàn toàn không đồng ý · 7 = Hoàn toàn đồng ý</p>
        ${S.INT_ITEMS.map((it, i) => qLikert(it.key, `<span class="idx">${i + 1}.</span>${esc(it.l)}`)).join('')}
        ${nav({ next: aware() ? 'TIẾP TỤC' : 'XEM KẾT QUẢ' })}`
    },
    campaign_message: {
      required: ['q11', 'q12', 'q13'],
      render: () => `${section('Campaign · Thông điệp')}
        <h2 class="screen-title">Một chút về thông điệp chiến dịch</h2>
        ${qChoice('q11', 'Câu 11.')}${qChoice('q12', 'Câu 12.', { letters: true })}${qChoice('q13', 'Câu 13.')}
        ${nav({ next: 'XEM KẾT QUẢ' })}`
    },
    result: {
      noBack: true,
      render: renderResult,
      async onNext() {
        if (!isAnswered('wf1')) {
          const n = app.querySelector('[data-qwrap="wf1"]');
          n.classList.add('has-err'); n.scrollIntoView({ behavior: 'smooth', block: 'center' });
          toast('Bạn chấm điểm trải nghiệm giúp mình nhé!');
          return false;
        }
        await saveWith('feedback');
        goTerminal('done');
        return false;
      }
    }
  };

  // Màn hình 5 Round. Trên điện thoại mỗi Round gồm 2 bước: xem tình huống → trả lời câu hỏi.
  const roundPhase = (key) => ((state.phase || {})[key] === 'q' ? 'q' : 'info');
  function setPhase(key, phase) {
    state.phase = Object.assign({}, state.phase, { [key]: phase });
    persist();
    render();
  }
  function toggleSheet(open) {
    const sh = app.querySelector('[data-sheet]');
    if (!sh) return;
    sh.hidden = !open;
    document.body.classList.toggle('no-scroll', open);
  }
  S.ROUNDS.forEach((r, idx) => {
    STEPS['round_' + r.key] = {
      round: r,
      required: r.questions.filter((k) => F[k].required),
      render: () => {
        const qs = r.questions.map((key, qi) => {
          const f = F[key];
          const num = key.toUpperCase().replace('DC', 'DC') + '.';
          if (f.type === 'text') return qText(key, num, 'Chia sẻ ngắn lý do của bạn...');
          return qChoice(key, num, { letters: f.type === 'single' ? 'position' : false }) + (qi < r.questions.length - 1 ? '<hr class="q-sep">' : '');
        }).join('');
        const info = `<div class="scene">${speech(r.character, r.say)}${productCard(r.product)}</div>
              ${r.table ? infoTable(r.table) : ''}${r.schedule ? schedule(r.schedule) : ''}
              <div class="context"><span class="ctx-label">Bối cảnh</span>${r.context.map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;
        return `<div class="round-head"><span class="round-no">${r.final ? 'FINAL ROUND' : 'ROUND <b>' + r.num + '</b>'}<small>${r.num}/${S.ROUNDS.length}</small></span>
            <span class="dots" aria-hidden="true">${S.ROUNDS.map((_, i) => `<i class="${i < idx ? 'done' : i === idx ? 'on' : ''}"></i>`).join('')}</span></div>
          <h2 class="round-title">${esc(r.title)}</h2>
          <div class="round-body phase-${roundPhase(r.key)}">
            <div class="round-info">
              ${info}
              <div class="nav only-mobile"><button type="button" class="btn btn-primary" data-act="toq">TRẢ LỜI CÂU HỎI (${r.questions.length})</button></div>
            </div>
            <div class="round-qs">
              <button type="button" class="review-btn only-mobile" data-act="review">📋 Xem lại thông tin tình huống</button>
              ${qs}
              ${nav({ next: r.final ? 'XÁC NHẬN LỰA CHỌN' : 'XÁC NHẬN & SANG ROUND TIẾP' })}
            </div>
          </div>
          <div class="sheet" data-sheet hidden>
            <div class="sheet-bg" data-act="closesheet"></div>
            <div class="sheet-body" role="dialog" aria-modal="true" aria-label="Thông tin tình huống">
              <div class="sheet-head"><b>Round ${r.final ? 'cuối' : r.num} · ${esc(r.title)}</b><button type="button" class="btn btn-ghost" data-act="closesheet">Đóng</button></div>
              ${info}
            </div>
          </div>`;
      },
      async onNext() {
        if (!state.locked.includes(r.key)) {
          await saveWith('round', { round: r.key });
          state.locked.push(r.key);
        }
        return true;
      }
    };
  });

  function renderResult() {
    const a = A();
    const sc = scores();
    const res = S.RESULTS[sc.decision];
    const calcRows = S.MAIN_ROUNDS.filter((r) => r.formula).map((r) => {
      const key = r.questions[1];
      const f = F[key];
      const pick = f.options.find((o) => o.v === a[key]);
      const right = f.options.find((o) => o.v === f.best);
      const ok = a[key] === f.best;
      return `<div class="calc ${ok ? 'ok' : 'miss'}"><div class="calc-head"><span class="calc-tag">Round ${r.num} · ${key.toUpperCase()}</span><span class="calc-mark">${ok ? '✓ Chính xác' : '✗ Chưa chính xác'}</span></div>
        <div class="calc-row"><span>Bạn chọn</span><b>${esc(pick ? pick.l : '–')}</b></div>
        <div class="calc-row"><span>Đáp án</span><b>${esc(right.l)}</b></div>
        <div class="formula">${esc(r.formula)}</div></div>`;
    }).join('');
    const finalRound = S.ROUNDS.find((r) => r.final);
    const chosen = (a.dc5c || []).map((v) => F.dc5c.options.find((o) => o.v === v)).filter(Boolean);
    const fanpage = S.LINKS && S.LINKS.fanpage;
    const wfLabels = F.wf1.options.map((o) => o.l);
    return `${section('Màn hình 05 · Kết quả')}
      <h2 class="screen-title center">${esc(T.resultTitle)}</h2>
      <div class="score-wrap">
        ${speech(sc.decision >= 3 ? 'chi-ba' : 'em-ut', sc.decision >= 3 ? 'Tính kỹ ghê!' : 'Tính lại chút nha!', 'center')}
        <div class="score-big"><span>${sc.decision}</span><small>/4</small></div>
        <p class="score-line">Bạn đã ưu tiên <b>${sc.decision}/4</b> yếu tố trong các tình huống vừa rồi.</p>
        <h3 class="result-title">${esc(res.title)}</h3>
        <p class="lead">${esc(res.comment)}</p>
      </div>
      <p class="swipe-hint">Vuốt ngang để xem đủ 4 yếu tố →</p>
      <div class="factors swipe">${S.MAIN_ROUNDS.map((r) => {
        const ok = a[r.questions[0]] === F[r.questions[0]].best;
        return `<div class="factor ${ok ? 'ok' : 'more'}">
          <div class="f-top"><h4>${esc(r.factorName)}</h4><span class="f-status">${ok ? '✓ ' + esc(T.statusOk) : '! ' + esc(T.statusMore)}</span></div>
          <p class="f-q">${esc(r.cardQuestion)}</p>
          <p class="f-exp">${esc(r.feedback)}</p></div>`;
      }).join('')}</div>
      <h3 class="block-title">Kết quả tính toán <small>${sc.calc}/3 câu chính xác</small></h3>
      <p class="swipe-hint">Vuốt ngang để xem 3 câu tính toán →</p>
      <div class="calcs swipe">${calcRows}</div>
      <h3 class="block-title">Final Round · ${esc(finalRound.title)}</h3>
      <div class="final-box">
        <p>Bạn đã chọn <b>${chosen.length}</b> yếu tố ảnh hưởng nhiều nhất đến quyết định:</p>
        <ul class="chosen">${chosen.map((o) => `<li class="${o.pts ? 'key' : ''}">${esc(o.l.replace(/\.$/, ''))}</li>`).join('')}</ul>
        <p class="f-exp">${esc(finalRound.feedback)}</p>
      </div>
      <div class="closing"><div class="closing-title">${esc(T.closingTitle)}</div><p>${esc(T.closing)}</p><div class="slogan">${esc(T.slogan)}</div></div>
      <p class="small-note">${esc(T.scoreNote)}</p>
      <div class="wf">
        <fieldset class="q" data-qwrap="wf1"><legend class="q-title"><span class="q-num">WF1.</span>${esc(F.wf1.label)}</legend>${scaleRow('wf1', null, wfLabels, a.wf1)}<p class="q-err">Vui lòng chọn mức độ hài lòng.</p></fieldset>
        ${qText('wf2', 'WF2.', 'Góp ý của bạn...')}
      </div>
      <div class="end-actions">
        ${fanpage ? `<a class="btn btn-ghost" href="${esc(fanpage)}" target="_blank" rel="noopener" data-act="fanpage">VỀ FANPAGE CHIẾN DỊCH</a>` : ''}
        <button type="button" class="btn btn-ghost" data-act="share">CHIA SẺ WEBSITE</button>
      </div>
      <div class="nav"><button type="button" class="btn btn-primary" data-act="next">KẾT THÚC</button></div>`;
  }

  const TERMINAL = {
    ineligible: () => `<div class="center">
        ${speech('chi-ba', 'Cảm ơn bạn nha!', 'center')}
        <h2 class="screen-title">${esc(T.ineligibleTitle)}</h2>
        <p class="lead">${esc(T.ineligible)}</p>
        <div class="slogan">${esc(T.slogan)}</div></div>`,
    done: () => `<div class="center">
        ${speech('em-trai-nhay', 'TING!', 'center')}
        <h2 class="screen-title">${esc(T.doneTitle)}</h2>
        <p class="lead">${esc(T.done)}</p>
        <div class="slogan">${esc(T.slogan)}</div>
        <div class="end-actions">
          ${S.LINKS && S.LINKS.fanpage ? `<a class="btn btn-ghost" href="${esc(S.LINKS.fanpage)}" target="_blank" rel="noopener">VỀ FANPAGE CHIẾN DỊCH</a>` : ''}
          <button type="button" class="btn btn-ghost" data-act="share">CHIA SẺ WEBSITE</button>
        </div></div>`
  };

  /* ---------------- Hiển thị ---------------- */
  let terminal = null;
  function goTerminal(name) {
    terminal = name;
    clearPersist();
    state = fresh();
    render();
  }

  function updateProgress() {
    if (terminal) {
      progressEl.hidden = terminal !== 'done';
      progressFill.style.width = '100%'; progressLabel.textContent = '100%';
      btnBackTop.hidden = true;
      return;
    }
    const list = steps();
    const def = STEPS[state.step];
    const first = list.indexOf('screening');
    const idx = list.indexOf(state.step);
    progressEl.hidden = !!def.noProgress;
    const pctv = Math.max(0, Math.round(((idx - first) / (list.length - 1 - first)) * 100));
    progressFill.style.width = pctv + '%';
    progressLabel.textContent = def.round ? `Round ${def.round.num}/${S.ROUNDS.length}` : pctv + '%';
    btnBackTop.hidden = !canGoBack();
  }

  function canGoBack() {
    if (terminal || state.completed || STEPS[state.step].noBack) return false;
    const cur = STEPS[state.step].round;
    if (cur && isMobile() && roundPhase(cur.key) === 'q') return true; // quay về bước xem tình huống
    const list = steps();
    const idx = list.indexOf(state.step);
    const prev = STEPS[list[idx - 1]];
    if (prev && prev.round && state.locked.includes(prev.round.key)) return false; // Round đã xác nhận không được sửa
    if (state.id) return idx > list.indexOf('screening');
    return idx > 0;
  }

  function render(focusTop) {
    Object.keys(gridIdx).forEach((k) => delete gridIdx[k]);
    document.body.classList.remove('no-scroll');
    app.innerHTML = terminal ? TERMINAL[terminal]() : STEPS[state.step].render();
    app.classList.toggle('wide', !terminal && (!!STEPS[state.step].round || state.step === 'result'));
    app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
    updateProgress();
    if (focusTop !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- Điều hướng ---------------- */
  function validate() {
    const req = STEPS[state.step].required || [];
    const missing = req.filter((k) => !isAnswered(k));
    app.querySelectorAll('.q.has-err').forEach((n) => n.classList.remove('has-err'));
    if (!missing.length) return true;
    missing.forEach((k) => { const n = app.querySelector(`[data-qwrap="${k}"]`); if (n) n.classList.add('has-err'); });
    if (missing.includes('q8')) {
      const v = A().q8 || {};
      const left = F.q8.items.filter((_, i) => v[i + 1] === undefined).length;
      gridGo('q8', firstMissingItem('q8'));
      toast(`Bạn còn ${left} nhận định chưa đánh giá.`);
    } else if (state.step.startsWith('round_')) {
      toast(missing.length > 1 ? `Bạn còn ${missing.length} câu chưa trả lời trong Round này.` : 'Hãy trả lời câu hỏi để xác nhận Round này nhé!');
    } else {
      toast(missing.length > 1 ? `Bạn còn ${missing.length} câu bắt buộc chưa trả lời.` : 'Bạn còn 1 câu bắt buộc chưa trả lời.');
    }
    const first = app.querySelector('.q.has-err');
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }

  let busy = false;
  async function next(btn) {
    if (busy) return; // chặn bấm nhiều lần
    if (!validate()) return;
    const def = STEPS[state.step];
    busy = true;
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Đang lưu...'; }
    try {
      if (def.onNext) {
        const go = await def.onNext();
        if (go === false) return;
      }
      const list = steps();
      const nextStep = list[list.indexOf(state.step) + 1];
      if (nextStep === 'result' && !state.completed) {
        await saveWith('complete');
        state.completed = true;
      }
      state.step = nextStep;
      persist();
      autosave();
      render();
    } catch (e) {
      console.error(e);
      if (e.status === 409 || e.status === 404) {
        toast('Phiên khảo sát đã kết thúc. Bắt đầu lại từ đầu nhé.');
        clearPersist(); state = fresh(); terminal = null; render();
      } else {
        toast(e.status === 429 || e.status === 400 ? e.message : 'Không lưu được câu trả lời. Kiểm tra kết nối mạng và thử lại nhé.');
      }
    } finally {
      busy = false;
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = btn.dataset.label; }
    }
  }
  function back() {
    if (!canGoBack()) return;
    const cur = STEPS[state.step].round;
    if (cur && isMobile() && roundPhase(cur.key) === 'q') { setPhase(cur.key, 'info'); return; }
    const list = steps();
    state.step = list[list.indexOf(state.step) - 1];
    persist();
    render();
  }

  async function share() {
    const url = location.origin + '/';
    try {
      if (navigator.share) { await navigator.share({ title: T.title, text: T.shareText, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); toast('Đã sao chép link website, gửi cho bạn bè nhé!'); } catch (_) { toast(url); }
  }

  /* ---------------- Chọn đáp án ---------------- */
  function choose(btn) {
    const key = btn.dataset.q;
    const f = F[key];
    const a = A();
    const raw = btn.dataset.v;
    const val = f.numeric || f.type === 'grid' ? Number(raw) : raw;

    if (f.type === 'bool') {
      a.consent = a.consent === true ? undefined : true;
      btn.setAttribute('aria-checked', String(a.consent === true));
    } else if (f.type === 'grid') {
      const item = btn.dataset.item;
      a[key] = Object.assign({}, a[key], { [item]: val });
      setGroup(btn, val, f.options[val - 1].l, `${key}-${item}`);
      // tự chuyển sang nhận định tiếp theo còn trống
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => {
        const n = f.items.length;
        const v = a[key];
        let nextIdx = null;
        for (let i = 1; i <= n; i++) { const j = ((Number(item) - 1 + i) % n) + 1; if (v[j] === undefined) { nextIdx = j; break; } }
        gridGo(key, nextIdx || Number(item));
        if (isAnswered(key)) advanceFrom(app.querySelector(`[data-qwrap="${key}"]`));
      }, 380);
    } else if (f.type === 'multi') {
      let arr = (a[key] || []).slice();
      if (arr.includes(val)) arr = arr.filter((x) => x !== val);
      else if ((f.exclusive || []).includes(val)) arr = [val];
      else {
        if (f.max && arr.length >= f.max) { toast(`Bạn chỉ chọn được tối đa ${f.max} phương án.`); return; }
        arr = arr.filter((x) => !(f.exclusive || []).includes(x)); arr.push(val);
      }
      a[key] = arr;
      btn.closest('.opts').querySelectorAll('.opt').forEach((b) => b.setAttribute('aria-checked', String(arr.includes(b.dataset.v))));
      const counter = app.querySelector(`[data-selcount="${key}"] b`);
      if (counter) counter.textContent = arr.length;
      // Câu phụ thuộc: cập nhật lại Câu 4 / Câu 6
      const dep = key === 'q3' ? 'q4' : key === 'q5' ? 'q6' : null;
      if (dep) {
        if (a[dep] !== undefined && !optionsFor(dep).some((o) => o.v === a[dep])) delete a[dep];
        const node = app.querySelector(`[data-qwrap="${dep}"]`);
        if (node) node.outerHTML = qChoice(dep, dep === 'q4' ? 'Câu 4.' : 'Câu 6.');
      }
    } else {
      a[key] = val;
      setGroup(btn, val, null, key);
      if (key === 'q2' && val !== 'yes') Object.keys(F).forEach((k) => { if (F[k].aware) delete a[k]; });
    }
    const wrap = btn.closest('[data-qwrap]');
    if (wrap && (f.type !== 'grid' || isAnswered(key))) wrap.classList.remove('has-err');
    if (wrap && f.type === 'single') advanceFrom(wrap);
    persist();
  }
  function setGroup(btn, val, label, pickedKey) {
    const group = btn.closest('[role="radiogroup"]');
    group.querySelectorAll('[role="radio"]').forEach((b) => b.setAttribute('aria-checked', String(String(b.dataset.v) === String(val))));
    const picked = app.querySelector(`[data-picked="${pickedKey}"]`);
    if (picked) picked.textContent = label || F[btn.dataset.q].options.find((o) => String(o.v) === String(val)).l;
  }

  /* ---------------- Sự kiện ---------------- */
  app.addEventListener('click', (e) => {
    const gn = e.target.closest('[data-gridgo],[data-gridmove]');
    if (gn) {
      const key = gn.closest('[data-qwrap]').dataset.qwrap;
      clearTimeout(advanceTimer);
      gridGo(key, gn.dataset.gridgo ? Number(gn.dataset.gridgo) : gridIdx[key] + Number(gn.dataset.gridmove));
      return;
    }
    const q = e.target.closest('[data-q]');
    if (q) { choose(q); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'next') next(act);
    else if (name === 'back') back();
    else if (name === 'share') share();
    else if (name === 'toq') setPhase(STEPS[state.step].round.key, 'q');
    else if (name === 'review') toggleSheet(true);
    else if (name === 'closesheet') toggleSheet(false);
    else if (name === 'fanpage' && state.completed) saveWith('feedback').catch(() => {}); // vẫn mở link bình thường
  });
  app.addEventListener('input', (e) => {
    const key = e.target.dataset.text;
    if (!key) return;
    const v = e.target.value.slice(0, S.TEXT_MAX);
    if (v.trim()) A()[key] = v; else delete A()[key];
    const c = app.querySelector(`[data-count="${key}"]`);
    if (c) c.textContent = v.length;
    persist();
  });
  btnBackTop.addEventListener('click', back);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleSheet(false); });

  // Khôi phục bước đang làm dở
  if (!STEPS[state.step] || (state.step !== 'intro' && state.step !== 'privacy' && !state.id)) state = fresh();
  if (state.completed && state.step !== 'result') state.step = 'result';
  if (!steps().includes(state.step)) state.step = state.id ? 'campaign_awareness' : 'intro';
  render(false);
})();
