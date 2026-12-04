/* TÍNH TRƯỚC KHI TING – luồng khảo sát */
(function () {
  'use strict';
  const S = window.SURVEY;
  const F = S.fields;
  const T = S.texts;
  const ART = window.ART;
  const LS_KEY = 'ttkt_state_v5';
  const LETTERS = 'ABCDEFGH';

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const progressEl = document.getElementById('progress');
  const progressFill = document.getElementById('progressFill');
  const progressLabel = document.getElementById('progressLabel');
  const btnBackTop = document.getElementById('btnBackTop');

  /* ---------------- Trạng thái (lưu trên máy để không mất dữ liệu khi tải lại) ---------------- */
  let state = load() || fresh();
  function fresh() { return { id: null, step: 'intro', answers: {}, completed: false, locked: [] }; }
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

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function isAnswered(key) {
    const f = F[key]; const v = A()[key];
    if (f.type === 'bool') return v === true;
    if (f.type === 'email') return typeof v === 'string' && EMAIL_RE.test(v.trim());
    if (f.type === 'multi') return Array.isArray(v) && v.length > 0;
    if (f.type === 'grid') return !!v && f.items.every((_, i) => v[i + 1] !== undefined);
    return v !== undefined && v !== null && v !== '';
  }
  // Điểm Decision Check (DC1-DC4) và lựa chọn yếu tố trọng tâm ở DC5.1, chỉ dùng để hiển thị kết quả
  function scores() {
    const a = A();
    const decision = S.MAIN_ROUNDS.reduce((s, r) => s + (a[r.questions[0]] === F[r.questions[0]].best ? 1 : 0), 0);
    const sel = a.dc51 || [];
    const core = F.dc51.options.filter((o) => o.factor);
    return { decision, chosen: core.filter((o) => sel.includes(o.v)), missing: core.filter((o) => !sel.includes(o.v)) };
  }

  /* ---------------- Danh sách bước (có phân nhánh) ---------------- */
  function steps() {
    const s = ['intro', 'privacy', 'screening', 'campaign_awareness'];
    // Câu 2 = "Chưa từng" / "Không chắc": khảo sát kết thúc ngay sau Câu 2 (sang màn Cảm ơn)
    if (A().q2 !== undefined && !aware()) return s;
    s.push('campaign_channels', 'campaign_content', 'campaign_eval', 'campaign_recall', 'campaign_message', 'dc_intro');
    S.ROUNDS.forEach((r) => s.push('round_' + r.key));
    s.push('intention', 'result');
    return s;
  }

  /* ---------------- Thành phần câu hỏi ---------------- */
  function title(key, num, optional) {
    return `<legend class="q-title">${num ? `<span class="q-num">${esc(num)}</span>` : ''}${esc(F[key].label)}${optional ? '<span class="q-optional">Không bắt buộc</span>' : ''}</legend>`
      + (F[key].hint ? `<p class="q-hint">${esc(F[key].hint)}</p>` : '');
  }
  function optionsFor(key) {
    const a = A();
    // Câu 4 / Câu 7 chỉ hiện các phương án đã chọn ở Câu 3 / Câu 6
    if (key === 'q4' && a.q3 && a.q3.length) return F.q4.options.filter((o) => a.q3.includes(o.v) || o.v === 'dontremember');
    if (key === 'q7' && a.q6 && a.q6.length) return F.q7.options.filter((o) => a.q6.includes(o.v) || o.v === 'dontremember' || o.v === 'none');
    return F[key].options;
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
    const counter = !multi ? '' : f.max ? `<div class="sel-count" data-selcount="${key}">Đã chọn <b>${(v || []).length}</b>/${f.max} phương án</div>`
      : o.counter ? `<div class="sel-count" data-selcount="${key}">Đã chọn <b>${(v || []).length}</b> phương án</div>` : '';
    return `<fieldset class="q" data-qwrap="${key}">${o.noTitle ? '' : title(key, num)}`
      + `<div class="opts ${o.cols ? 'cols-2' : ''}" role="${multi ? 'group' : 'radiogroup'}">${items}</div>${counter}`
      + `<p class="q-err">${multi ? 'Vui lòng chọn ít nhất một phương án.' : 'Vui lòng chọn một phương án.'}</p></fieldset>`;
  }
  function qText(key, num, placeholder) {
    const v = A()[key] || '';
    return `<fieldset class="q" data-qwrap="${key}">${title(key, num, !F[key].required)}`
      + `<textarea class="text-input" data-text="${key}" maxlength="${S.TEXT_MAX}" placeholder="${esc(placeholder || 'Nhập câu trả lời của bạn...')}">${esc(v)}</textarea>`
      + `<div class="char-count"><span data-count="${key}">${v.length}</span>/${S.TEXT_MAX}</div></fieldset>`;
  }
  function qEmail(key, num) {
    const v = A()[key] || '';
    return `<fieldset class="q" data-qwrap="${key}">${title(key, num)}`
      + `<input class="text-input one-line" type="email" inputmode="email" autocomplete="email" data-text="${key}" maxlength="254" placeholder="ten@email.com" value="${esc(v)}">`
      + `<p class="q-err">Vui lòng nhập địa chỉ email hợp lệ.</p></fieldset>`;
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
  function qGrid(key, num) {
    const f = F[key];
    const labels = f.options.map((o) => o.l);
    const v = A()[key] || {};
    const items = f.items.map((stmt, i) => `<div class="likert" data-item-wrap="${i + 1}"><div class="likert-stmt"><span class="idx">${i + 1}.</span>${esc(stmt)}</div>${scaleRow(key, i + 1, labels, v[i + 1])}</div>`).join('');
    return `<fieldset class="q" data-qwrap="${key}">${title(key, num)}<p class="q-hint">1 = Hoàn toàn không đồng ý · 7 = Hoàn toàn đồng ý</p><div class="grid-items">${items}</div><p class="q-err">Vui lòng đánh giá đủ ${f.items.length} nhận định.</p></fieldset>`;
  }
  function nav(o) {
    const opt = Object.assign({ back: true, next: 'TIẾP TỤC' }, o || {});
    return `<div class="nav">${opt.back && canGoBack() ? '<button type="button" class="btn btn-ghost" data-act="back">Quay lại</button>' : ''}<button type="button" class="btn btn-primary" data-act="next">${esc(opt.next)}</button></div>`;
  }
  // Nhân vật dẫn đường: điện thoại hiện trong thẻ; máy tính màn rộng hiện to ở bên trái/phải ngoài khung (#sideGuide)
  const guide = () => {
    const g = T.guides && T.guides[state.step];
    if (!g) return '';
    const side = Object.keys(T.guides).indexOf(state.step) % 2 ? 'from-r' : 'from-l';
    return `<div class="guide ${side}"><span class="actor ${side}">${ART.character(g.c)}</span>${g.say ? `<div class="bubble">${esc(g.say)}</div>` : ''}</div>`;
  };
  const sideGuide = document.getElementById('sideGuide');
  let sideKey = null;
  function updateSideGuide() {
    const key = terminal ? null : state.step;
    if (!sideGuide || key === sideKey) return; // không chạy lại hiệu ứng khi chỉ chọn đáp án
    sideKey = key;
    sideGuide.innerHTML = key ? guide() : '';
  }
  const section = (label) => `<span class="eyebrow">${esc(label)}</span>${guide()}`;
  const speech = (name, say, cls) => `<div class="speaker ${cls || ''}">${ART.character(name)}${say ? `<div class="bubble">${esc(say)}</div>` : ''}</div>`;

  /* ---------------- Thẻ tình huống ---------------- */
  function productCard(p) {
    return `<div class="product">
      <div class="product-media">${ART.product(p)}${p.flash ? `<span class="flash">⚡ ${esc(p.flash)}</span>` : ''}</div>
      <div class="product-info">
        <div class="product-name">${esc(p.name)}</div>
        <div class="price-row"><span class="price">${esc(p.price)}</span>${p.oldPrice ? `<s class="old-price">${esc(p.oldPrice)}</s>` : ''}</div>
        ${p.installment ? `<div class="installment"><span>Mua trước - Trả sau</span><b>${esc(p.installment)}</b></div>` : ''}
        ${(p.tags || []).map((t) => `<span class="ptag">${esc(t)}</span>`).join('')}
        ${p.meta ? `<div class="pmeta">★ ${esc(p.meta)}</div>` : ''}
      </div></div>`;
  }
  function infoTable(t) {
    const wide = t.head.length > 2;
    return `<div class="info-table ${wide ? 'cols-' + t.head.length : ''}">${t.title ? `<div class="it-title">${esc(t.title)}</div>` : ''}
      <div class="it-scroll"><table><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${t.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------------- Định nghĩa từng màn hình ---------------- */
  const STEPS = {
    intro: {
      noProgress: true,
      render: () => `<div class="hero">
        <div class="cast">${(T.cast || ['chi-tu']).map((c, i, all) => {
          const mid = Math.floor(all.length / 2), side = i === mid ? 'from-top' : i < mid ? 'from-l' : 'from-r';
          const d = i === mid ? 0.55 : Math.abs(i - mid) * 0.18 - 0.1;
          return `<span class="cast-item actor ${side}${i === mid ? ' lead' : ''}" style="--i:${i};--d:${d.toFixed(2)}s">${ART.character(c)}</span>`;
        }).join('')}</div>
        ${T.logo ? `<img class="hero-logo" src="${esc(T.logo)}" alt="${esc(T.logoAlt || '')}" onerror="this.remove()">` : ''}
        <h1>TÍNH TRƯỚC KHI <span>TING</span></h1>
        <div class="tagline">${esc(T.tagline)}</div>
        <div class="intro-text">${T.intro.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        ${T.introGo ? `<p class="intro-go">${esc(T.introGo)}</p>` : ''}
        <div class="meta-row"><span class="chip">⏱ 7-10 phút</span><span class="chip">🔒 Bảo mật</span><span class="chip">🛍 5 tình huống</span></div>
        <button type="button" class="btn btn-primary btn-block" data-act="next">BẮT ĐẦU</button>
      </div>`
    },
    privacy: {
      noProgress: true,
      required: ['consent'],
      render: () => `${section('Trước khi bắt đầu')}
        <h2 class="screen-title">${esc(T.privacyTitle)}</h2>
        <div class="notice">${T.privacy.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        <fieldset class="q" data-qwrap="consent" style="margin-bottom:6px">
          <label class="consent-label" for="consentInput">Nhập cụm từ: <b>“${esc(T.consentPhrase)}”</b></label>
          <input id="consentInput" class="text-input one-line${A().consent === true ? ' ok' : ''}" type="text" data-consent="1" autocomplete="off" maxlength="120" placeholder="${esc(T.consentPhrase)}" value="${esc(state.consentText || '')}">
          <p class="q-err">Vui lòng nhập đúng cụm từ “${esc(T.consentPhrase)}” để tiếp tục.</p>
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
      required: ['email', 'age', 'location', 'bnpl'],
      render: () => `${section('SCREENING')}
        <h2 class="screen-title">Làm quen một chút nhé!</h2>
        ${qEmail('email', '1.')}${qChoice('age', '2.')}${qChoice('location', '3.', { cols: true })}${qChoice('bnpl', '4.')}
        ${nav({ back: false })}`,
      async onNext() {
        const r = await saveWith('screen');
        if (r.eligible === false) { goTerminal('ineligible'); return false; }
        return true;
      }
    },
    campaign_awareness: {
      required: ['q2'],
      render: () => `${section('Campaign Evaluation')}
        <h2 class="screen-title">Bạn có nhớ không?</h2>
        ${qText('q1', 'Câu 1.')}${qChoice('q2', 'Câu 2.')}${nav()}`,
      async onNext() {
        if (aware()) return true;
        // Chưa từng / Không chắc tiếp cận chiến dịch: ghi nhận hoàn thành và sang màn Cảm ơn
        await saveWith('complete');
        goTerminal('done');
        return false;
      }
    },
    campaign_channels: {
      required: ['q3', 'q4', 'q5'],
      render: () => `${section('Campaign · Kênh tiếp cận')}${qChoice('q3', 'Câu 3.')}${qChoice('q4', 'Câu 4.')}${qChoice('q5', 'Câu 5.')}${nav()}`
    },
    campaign_content: {
      required: ['q6', 'q7', 'q8'],
      render: () => `${section('Campaign · Nội dung tiếp cận')}${qChoice('q6', 'Câu 6.')}${qChoice('q7', 'Câu 7.')}${qChoice('q8', 'Câu 8.')}${nav()}`
    },
    campaign_eval: {
      required: ['q9'],
      render: () => `${section('Campaign · Đánh giá nội dung')}${qGrid('q9', 'Câu 9.')}${nav()}`
    },
    campaign_recall: {
      required: ['q11'],
      render: () => `${section('Campaign · Ghi nhớ')}${qText('q10', 'Câu 10.')}${qText('q11', 'Câu 11.', 'Ghi lại theo trí nhớ của bạn')}${nav()}`
    },
    dc_intro: {
      render: () => `${section('Decision Check')}
        ${speech('em-trai-nhay', 'Sẵn sàng chưa nè?', 'center')}
        <h2 class="screen-title center">VÀO CUỘC THÔI!</h2>
        ${T.dcIntro.map((p) => `<p class="lead">${esc(p)}</p>`).join('')}
        <ol class="step-list">${S.ROUNDS.map((r) => `<li><b>${r.final ? 'FINAL' : 'ROUND ' + r.num}</b>${esc(r.title)}</li>`).join('')}</ol>
        <ul class="rules">${T.dcRules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        ${nav({ next: 'BẮT ĐẦU TRẢI NGHIỆM' })}`,
      async onNext() { await saveWith('dc_start'); return true; } // mốc bắt đầu Round 1 (KPI Decision Check Participants)
    },
    intention: {
      required: S.INT_ITEMS.map((i) => i.key),
      render: () => `${section('Intention Check')}
        <h2 class="screen-title">${esc(T.intTitle)}</h2>
        <p class="lead">${esc(T.intIntro)}</p>
        <p class="q-hint">1 = Hoàn toàn không đồng ý · 7 = Hoàn toàn đồng ý</p>
        ${S.INT_ITEMS.map((it, i) => qLikert(it.key, `<span class="idx">${i + 1}.</span>${esc(it.l)}`)).join('')}
        ${nav({ next: 'XEM KẾT QUẢ' })}`
    },
    campaign_message: {
      required: ['q12', 'q13', 'q14'],
      render: () => `${section('Campaign · Thông điệp')}
        <h2 class="screen-title">Một chút về thông điệp chiến dịch</h2>
        ${qChoice('q12', 'Câu 12.')}${qChoice('q13', 'Câu 13.', { letters: true })}${qChoice('q14', 'Câu 14.')}${qText('q15', 'Câu 15.', 'Góp ý ngắn của bạn...')}
        ${nav()}`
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

  // Màn hình 5 Round
  S.ROUNDS.forEach((r, idx) => {
    STEPS['round_' + r.key] = {
      round: r,
      required: r.questions.filter((k) => F[k].required),
      render: () => {
        const qs = r.questions.map((key, qi) => {
          const f = F[key];
          const num = ''; // không hiện mã câu (DC1, DC2...) trước câu hỏi
          if (f.type === 'text') return qText(key, num, 'Chia sẻ ngắn lý do của bạn...');
          return qChoice(key, num, { letters: f.type === 'single' ? true : false, counter: f.type === 'multi' }) + (qi < r.questions.length - 1 ? '<hr class="q-sep">' : '');
        }).join('');
        return `<div class="round-head"><span class="round-no">${r.final ? 'FINAL ROUND' : 'ROUND <b>' + r.num + '</b>'}<small>${r.num}/${S.ROUNDS.length}</small></span>
            <span class="dots" aria-hidden="true">${S.ROUNDS.map((_, i) => `<i class="${i < idx ? 'done' : i === idx ? 'on' : ''}"></i>`).join('')}</span></div>
          <h2 class="round-title">${esc(r.title)}</h2>
          <div class="scene">${speech(r.character, r.say)}${productCard(r.product)}</div>
          <div class="context"><span class="ctx-label">Bối cảnh</span>${r.context.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
          ${(r.tables || []).map(infoTable).join('')}${r.note ? `<p class="it-note">${esc(r.note)}</p>` : ''}
          ${qs}
          ${nav({ next: r.final ? 'XÁC NHẬN LỰA CHỌN' : 'XÁC NHẬN & SANG ROUND TIẾP' })}`;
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
    const fanpage = S.LINKS && S.LINKS.fanpage;
    const wfLabels = F.wf1.options.map((o) => o.l);
    const factorName = (o) => (S.MAIN_ROUNDS.find((r) => r.factor === o.factor) || {}).factorName || o.l;
    const finalRound = S.ROUNDS.find((r) => r.final);
    const finalMsg = !sc.missing.length
      ? `<p class="final-msg ok">✓ ${esc(T.finalFull)}</p>`
      : `${sc.chosen.length ? `<p>${esc(T.finalChosen)}:</p><ul class="chosen">${sc.chosen.map((o) => `<li class="key">${esc(factorName(o))}</li>`).join('')}</ul>` : ''}
         <p>${esc(T.finalMore)}:</p><ul class="chosen more">${sc.missing.map((o) => `<li>${esc(factorName(o))}</li>`).join('')}</ul>`;
    const feedback = S.MAIN_ROUNDS.map((r) => {
      const key = r.questions[0];
      const ok = a[key] === F[key].best;
      return `<div class="calc ${ok ? 'ok' : 'miss'}">
        <div class="calc-head"><span class="calc-tag">Round ${r.num} · ${esc(r.title)}</span><span class="calc-mark">${ok ? '✓ ' + esc(T.statusOk) : '! ' + esc(T.statusMore)}</span></div>
        <p class="fb-title">${esc(r.feedbackTitle)}</p>
        ${(r.formula || []).map((x) => `<div class="formula">${esc(x)}</div>`).join('')}
        ${(r.feedback || []).map((x) => `<p class="f-exp">${esc(x)}</p>`).join('')}</div>`;
    }).join('');
    return `${section('Kết quả')}
      <h2 class="screen-title center">${esc(T.resultTitle)}</h2>
      <div class="score-wrap">
        ${speech(sc.decision >= 3 ? 'chi-ba' : 'em-ut', sc.decision >= 3 ? 'Tính kỹ ghê!' : 'Tính thêm chút nha!', 'center')}
        <div class="score-big"><span>${sc.decision}</span><small>/4</small></div>
        <p class="score-line">Bạn đã trả lời đúng <b>${sc.decision}</b> trong 4 câu hỏi kiểm tra mức độ hiểu.</p>
      </div>
      <div class="factors">${S.MAIN_ROUNDS.map((r) => {
        const ok = a[r.questions[0]] === F[r.questions[0]].best;
        return `<div class="factor ${ok ? 'ok' : 'more'}">
          <div class="f-top"><h4>${esc(r.factorName)}</h4><span class="f-status">${ok ? '✓ ' + esc(T.statusOk) : '! ' + esc(T.statusMore)}</span></div>
          <p class="f-q">${esc(r.cardQuestion)}</p></div>`;
      }).join('')}</div>
      <h3 class="block-title">Final Round · ${esc(finalRound.title)}</h3>
      <div class="final-box"><p class="muted-line">${esc(T.finalLabel)}:</p>${finalMsg}</div>
      <h3 class="block-title">Nhìn lại từng Round</h3>
      <div class="calcs">${feedback}</div>
      <div class="closing"><div class="closing-title">${esc(T.closingTitle)}</div><p>${esc(T.closing)}</p><div class="slogan">${esc(T.slogan)}</div></div>
      <p class="small-note">${esc(T.scoreNote)}</p>
      <div class="wf">
        <fieldset class="q" data-qwrap="wf1"><legend class="q-title"><span class="q-num">WF1.</span>${esc(F.wf1.label)}</legend>${scaleRow('wf1', null, wfLabels, a.wf1)}<p class="q-err">Vui lòng chọn mức độ hài lòng.</p></fieldset>
        ${qText('wf2', 'WF2.', 'Góp ý của bạn...')}
      </div>
      <div class="end-actions">
        ${fanpage ? `<a class="btn btn-ghost" href="${esc(fanpage)}" target="_blank" rel="noopener" data-act="fanpage">VỀ FANPAGE CHIẾN DỊCH</a>` : ''}
        <button type="button" class="btn btn-ghost" data-act="share">CHIA SẺ WEBSITE</button>
        <button type="button" class="btn btn-primary" data-act="next">KẾT THÚC</button>
      </div>`;
  }

  const TERMINAL = {
    ineligible: () => `<div class="center">
        ${speech('chi-ba', 'Cảm ơn bạn nha!', 'center')}
        <h2 class="screen-title">${esc(T.ineligibleTitle)}</h2>
        ${T.ineligible.map((p) => `<p class="lead">${esc(p)}</p>`).join('')}
        <button type="button" class="btn btn-primary btn-block btn-home" data-act="home">↩ VỀ TRANG ĐẦU</button></div>`,
    done: () => `<div class="center">
        ${speech('em-trai-nhay', 'TING!', 'center')}
        <h2 class="screen-title">${esc(T.doneTitle)}</h2>
        ${T.done.map((p) => `<p class="lead">${esc(p)}</p>`).join('')}
        <div class="slogan">${esc(T.slogan)}</div>
        <div class="end-actions">
          ${S.LINKS && S.LINKS.fanpage ? `<a class="btn btn-ghost" href="${esc(S.LINKS.fanpage)}" target="_blank" rel="noopener" data-act="fanpage">VỀ FANPAGE CHIẾN DỊCH</a>` : ''}
          <button type="button" class="btn btn-ghost" data-act="share">CHIA SẺ WEBSITE</button>
        </div>
        <button type="button" class="btn btn-primary btn-block btn-home" data-act="home">↩ VỀ TRANG ĐẦU</button></div>`
  };

  /* ---------------- Hiển thị ---------------- */
  let terminal = null;
  function goTerminal(name) {
    terminal = name;
    if (state.id) lastId = state.id; // để vẫn ghi nhận được lượt bấm Chia sẻ / Fanpage ở màn cảm ơn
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
    const list = steps();
    const idx = list.indexOf(state.step);
    const prev = STEPS[list[idx - 1]];
    if (prev && prev.round && state.locked.includes(prev.round.key)) return false; // Round đã xác nhận không được sửa
    if (state.id) return idx > list.indexOf('screening');
    return idx > 0;
  }

  const sfx = (name, opts) => { if (window.SFX) window.SFX.play(name, opts); };
  // Âm thanh khi vào màn: nhân vật chạy vào (vút), rơi xuống (bịch), bong bóng thoại (póc)
  function enterSounds() {
    if (terminal === 'done') { sfx('tada', { at: 0.2 }); return; }
    if (state.step === 'result' && !terminal) { sfx('tada', { at: 0.3 }); return; }
    const cast = app.querySelectorAll('.cast-item');
    if (cast.length) {
      cast.forEach((it) => {
        const d = parseFloat(it.style.getPropertyValue('--d')) || 0;
        if (it.classList.contains('from-top')) { sfx('thud', { at: d + 0.5 }); sfx('pop', { at: d + 0.62 }); }
        else sfx('swoosh', { at: Math.max(0, d) });
      });
      return;
    }
    const g = [...document.querySelectorAll('.guide')].find((n) => n.offsetParent !== null);
    if (g) { sfx('swoosh'); if (g.querySelector('.bubble')) sfx('pop', { at: 0.95 }); return; }
    if (app.querySelector('.speaker')) sfx('pop', { at: 0.15 });
  }

  function render(focusTop) {
    app.innerHTML = terminal ? TERMINAL[terminal]() : STEPS[state.step].render();
    app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
    updateProgress();
    updateSideGuide();
    enterSounds();
    if (focusTop !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- Điều hướng ---------------- */
  function validate() {
    const req = STEPS[state.step].required || [];
    const missing = req.filter((k) => !isAnswered(k));
    app.querySelectorAll('.q.has-err').forEach((n) => n.classList.remove('has-err'));
    if (!missing.length) return true;
    sfx('error');
    missing.forEach((k) => { const n = app.querySelector(`[data-qwrap="${k}"]`); if (n) n.classList.add('has-err'); });
    if (missing.length === 1 && missing[0] === 'email') {
      toast('Vui lòng nhập địa chỉ email hợp lệ.');
    } else if (missing.length === 1 && missing[0] === 'q9') {
      const v = A().q9 || {};
      const left = F.q9.items.filter((_, i) => v[i + 1] === undefined).length;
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
      if (state.step.startsWith('round_')) sfx('ting'); // xác nhận Round: TING!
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
    const list = steps();
    state.step = list[list.indexOf(state.step) - 1];
    persist();
    sfx('swooshBack');
    render();
  }

  // Ghi nhận lượt bấm Chia sẻ / Về Fanpage (lưu lần bấm đầu tiên)
  let lastId = null;
  function track(what) {
    const id = state.id || lastId;
    if (!id) return;
    fetch(`/api/responses/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'click', what }), keepalive: true }).catch(() => {});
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
    } else if (f.type === 'multi') {
      let arr = (a[key] || []).slice();
      if (arr.includes(val)) arr = arr.filter((x) => x !== val);
      else if ((f.exclusive || []).includes(val)) arr = [val];
      else {
        if (f.max && arr.length >= f.max) { sfx('error'); toast(`Bạn chỉ chọn được tối đa ${f.max} phương án.`); return; }
        arr = arr.filter((x) => !(f.exclusive || []).includes(x)); arr.push(val);
      }
      a[key] = arr;
      btn.closest('.opts').querySelectorAll('.opt').forEach((b) => b.setAttribute('aria-checked', String(arr.includes(b.dataset.v))));
      const counter = app.querySelector(`[data-selcount="${key}"] b`);
      if (counter) counter.textContent = arr.length;
      // Câu phụ thuộc: cập nhật lại Câu 4 / Câu 7
      const dep = key === 'q3' ? 'q4' : key === 'q6' ? 'q7' : null;
      if (dep) {
        if (a[dep] !== undefined && !optionsFor(dep).some((o) => o.v === a[dep])) delete a[dep];
        const node = app.querySelector(`[data-qwrap="${dep}"]`);
        if (node) node.outerHTML = qChoice(dep, dep === 'q4' ? 'Câu 4.' : 'Câu 7.');
      }
    } else {
      a[key] = val;
      setGroup(btn, val, null, key);
      if (key === 'q2' && val !== 'yes') Object.keys(F).forEach((k) => { if (F[k].aware) delete a[k]; });
    }
    const wrap = btn.closest('[data-qwrap]');
    if (wrap && (f.type !== 'grid' || isAnswered(key))) wrap.classList.remove('has-err');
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
    const q = e.target.closest('[data-q]');
    if (q) { choose(q); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'next') next(act);
    else if (name === 'back') back();
    else if (name === 'share') { sfx('pop'); track('share'); share(); }
    else if (name === 'home') { clearPersist(); state = fresh(); terminal = null; lastId = null; render(); window.scrollTo(0, 0); }
    else if (name === 'fanpage') track('fanpage'); // vẫn mở link bình thường
  });
  // Chạm vào nhân vật: nhảy lên một cái
  /* ---------------- Nhân vật nhảy múa ----------------
   * Sau khi vào màn xong, nhân vật được gắn .ready (nhún nhẹ). Cứ vài giây, vài nhân vật đang hiện
   * được chọn ngẫu nhiên một điệu (.mv-*) khác điệu trước đó; dàn nhân vật ở màn giới thiệu thỉnh thoảng
   * nhảy "sóng" lần lượt từ trái sang phải. Chạm vào nhân vật cũng làm nhân vật nhảy một điệu. */
  const MOVES = ['hop', 'spin', 'wiggle', 'shimmy', 'squat', 'sway', 'look', 'twirl', 'groove', 'moon'];
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function dance(c, move, delay) {
    if (!c.classList.contains('ready') || [...c.classList].some((k) => k.startsWith('mv-'))) return false;
    if (!move) {
      const opts = MOVES.filter((m) => m !== c.dataset.last);
      move = opts[Math.floor(Math.random() * opts.length)];
    }
    c.dataset.last = move;
    c.style.setProperty('--mvd', (delay || 0) + 's');
    c.classList.add('mv-' + move);
    return true;
  }
  function endDance(c) {
    [...c.classList].filter((k) => k.startsWith('mv-')).forEach((k) => c.classList.remove(k));
    c.style.removeProperty('--mvd');
  }
  document.addEventListener('animationend', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.classList.contains('actor') && /^(runL|runR|drop)$/.test(e.animationName)) {
      const c = t.querySelector('.char'); if (c) c.classList.add('ready');
    } else if (t.classList.contains('char')) {
      if (e.animationName === 'pop') t.classList.add('ready');
      else if (e.animationName !== 'idle') endDance(t);
    }
  });
  let danceTick = 0;
  function visibleChars() {
    return [...document.querySelectorAll('.char.ready')].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.width && r.bottom > 0 && r.top < innerHeight;
    });
  }
  if (!reduceMotion) {
    setInterval(() => {
      if (document.hidden) return;
      danceTick++;
      const cast = [...document.querySelectorAll('.cast .char.ready')];
      if (cast.length > 1 && danceTick % 4 === 0) { // sóng: cả dàn nhảy lần lượt
        cast.forEach((c, i) => { if (dance(c, 'wave', i * 0.12)) sfx('blip', { n: i, at: i * 0.12 }); });
        return;
      }
      const chars = visibleChars();
      chars.forEach((c) => { if (Math.random() < (chars.length > 2 ? 0.35 : 0.6)) dance(c); });
    }, 1700);
  }
  // Bấm/chạm ở bất kỳ đâu: tiền đô bay ra từ chỗ bấm + tiếng "ka-ching"
  const moneyLayer = document.createElement('div');
  moneyLayer.className = 'money-fx';
  moneyLayer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(moneyLayer);
  document.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    sfx('coin');
    if (reduceMotion) return;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      const bill = i % 3 === 0;
      s.className = bill ? 'bill' : 'dollar';
      s.textContent = bill ? '💵' : '$';
      const ang = (-90 + (i - (n - 1) / 2) * 32 + (Math.random() - 0.5) * 18) * Math.PI / 180;
      const dist = 46 + Math.random() * 34;
      s.style.left = e.clientX + 'px';
      s.style.top = e.clientY + 'px';
      s.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
      s.style.setProperty('--dy', Math.round(Math.sin(ang) * dist - 10) + 'px');
      s.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 80) + 'deg');
      s.addEventListener('animationend', () => s.remove());
      moneyLayer.appendChild(s);
    }
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.char');
    if (!c) return;
    c.classList.add('ready');
    endDance(c); void c.offsetWidth;
    dance(c, Math.random() < 0.5 ? 'boing' : null);
    sfx('boing');
  });
  const fold = (x) => String(x || '').normalize('NFC').toLowerCase().replace(/[.!\s]+$/g, '').replace(/\s+/g, ' ').trim();
  app.addEventListener('input', (e) => {
    if (e.target.dataset.consent) {
      state.consentText = e.target.value;
      const ok = fold(e.target.value) === fold(T.consentPhrase);
      if (ok) A().consent = true; else delete A().consent;
      e.target.classList.toggle('ok', ok);
      if (ok) e.target.closest('[data-qwrap]').classList.remove('has-err');
      persist();
      return;
    }
    const key = e.target.dataset.text;
    if (!key) return;
    const v = e.target.value.slice(0, S.TEXT_MAX);
    if (v.trim()) A()[key] = v; else delete A()[key];
    if (F[key].type === 'email' && isAnswered(key)) e.target.closest('[data-qwrap]').classList.remove('has-err');
    const c = app.querySelector(`[data-count="${key}"]`);
    if (c) c.textContent = v.length;
    persist();
  });
  btnBackTop.addEventListener('click', back);
  // Nút bật/tắt âm thanh
  const btnSound = document.getElementById('btnSound');
  function syncSoundBtn() {
    const on = !!(window.SFX && window.SFX.enabled);
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.setAttribute('aria-label', on ? 'Tắt âm thanh' : 'Bật âm thanh');
    btnSound.title = on ? 'Tắt âm thanh' : 'Bật âm thanh';
  }
  if (btnSound && window.SFX) {
    syncSoundBtn();
    btnSound.addEventListener('click', () => { window.SFX.setEnabled(!window.SFX.enabled); syncSoundBtn(); });
  } else if (btnSound) btnSound.hidden = true;

  // Khôi phục bước đang làm dở
  if (!STEPS[state.step] || (state.step !== 'intro' && state.step !== 'privacy' && !state.id)) state = fresh();
  if (state.completed && state.step !== 'result') state.step = 'result';
  if (!steps().includes(state.step)) state.step = state.id ? 'campaign_awareness' : 'intro';
  render(false);
})();
