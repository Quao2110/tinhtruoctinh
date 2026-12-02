/* TÍNH TRƯỚC KHI TING – luồng khảo sát */
(function () {
  'use strict';
  const S = window.SURVEY;
  const F = S.fields;
  const T = S.texts;
  const ART = window.ART;
  const LS_KEY = 'ttkt_state_v1';

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const progressEl = document.getElementById('progress');
  const progressFill = document.getElementById('progressFill');
  const progressLabel = document.getElementById('progressLabel');
  const btnBackTop = document.getElementById('btnBackTop');

  /* ---------------- Trạng thái (lưu trên máy để không mất dữ liệu khi tải lại) ---------------- */
  let state = load() || fresh();
  function fresh() { return { id: null, step: 'intro', answers: {}, completed: false, feedbackSent: false }; }
  function load() {
    try { const s = JSON.parse(localStorage.getItem(LS_KEY)); return s && s.answers ? s : null; } catch (_) { return null; }
  }
  function persist() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (_) { /* bỏ qua */ } }
  function clearPersist() { try { localStorage.removeItem(LS_KEY); } catch (_) { /* bỏ qua */ } }
  const A = () => state.answers;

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
      if (e.status === 404 || e.status === 409) return; // phản hồi đã đóng / không tồn tại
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

  function isAnswered(key) {
    const f = F[key]; const v = A()[key];
    if (f.type === 'bool') return v === true;
    if (f.type === 'multi') return Array.isArray(v) && v.length > 0;
    if (f.type === 'grid') return !!v && f.items.every((_, i) => v[i + 1] !== undefined);
    return v !== undefined && v !== null && v !== '';
  }
  function score() { return S.ROUNDS.reduce((s, r) => s + (A()[r.key] === r.best ? 1 : 0), 0); }

  /* ---------------- Danh sách bước (có phân nhánh) ---------------- */
  function steps() {
    const s = ['intro', 'privacy', 'screening', 'campaign_awareness'];
    if (A().q2 === 'yes') s.push('campaign_channels', 'campaign_content', 'campaign_eval', 'campaign_recall', 'campaign_message');
    s.push('dc_intro');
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
    // Câu 4 / Câu 6 chỉ hiện các phương án đã chọn ở Câu 3 / Câu 5
    if (key === 'q4' && a.q3 && a.q3.length) return F.q4.options.filter((o) => a.q3.includes(o.v) || o.v === 'dontremember');
    if (key === 'q6' && a.q5 && a.q5.length) return F.q6.options.filter((o) => a.q5.includes(o.v) || o.v === 'dontremember' || o.v === 'none');
    return F[key].options;
  }
  function qChoice(key, num, opt) {
    const o = opt || {};
    const f = F[key];
    const multi = f.type === 'multi';
    const v = A()[key];
    const items = optionsFor(key).map((op) => {
      const on = multi ? (v || []).includes(op.v) : String(v) === String(op.v);
      return `<button type="button" class="opt" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${on}" data-q="${key}" data-v="${esc(op.v)}">`
        + (o.letters ? `<span class="opt-letter">${esc(op.v)}</span>` : '<span class="opt-mark"></span>')
        + `<span class="opt-label">${esc(op.l)}</span></button>`;
    }).join('');
    return `<fieldset class="q" data-qwrap="${key}">${o.noTitle ? '' : title(key, num)}`
      + `<div class="opts ${o.cols ? 'cols-2' : ''}" role="${multi ? 'group' : 'radiogroup'}">${items}</div>`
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
      + `<div class="scale-ends"><span>1 · ${esc(labels[0])}</span><span>${labels.length} · ${esc(labels[labels.length - 1])}</span></div>`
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
    return `<div class="nav">${opt.back ? '<button type="button" class="btn btn-ghost" data-act="back">Quay lại</button>' : ''}<button type="button" class="btn btn-primary" data-act="next">${esc(opt.next)}</button></div>`;
  }
  const section = (label) => `<span class="eyebrow">${esc(label)}</span>`;

  /* ---------------- Định nghĩa từng màn hình ---------------- */
  const STEPS = {
    intro: {
      noProgress: true,
      render: () => `<div class="hero">
        <div class="art">${ART.mascot({ size: 210 })}</div>
        <h1>TÍNH TRƯỚC KHI <span>TING</span></h1>
        <div class="tagline">${esc(T.tagline)}</div>
        ${T.intro.map((p) => `<p>${esc(p)}</p>`).join('')}
        <div class="meta-row"><span class="chip">⏱ 7-10 phút</span><span class="chip">🔒 Ẩn danh</span><span class="chip">🎯 4 tình huống</span></div>
        <button type="button" class="btn btn-primary btn-block" data-act="next">BẮT ĐẦU</button>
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
        const r = await api('/api/responses');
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
      render: () => `${section('Màn hình 02 · Chiến dịch')}
        <h2 class="screen-title">Bạn có nhớ không?</h2>
        ${qText('q1', 'Câu 1.')}${qChoice('q2', 'Câu 2.')}${nav()}`
    },
    campaign_channels: {
      required: ['q3', 'q4'],
      render: () => `${section('Chiến dịch · Kênh tiếp cận')}${qChoice('q3', 'Câu 3.')}${qChoice('q4', 'Câu 4.')}${nav()}`
    },
    campaign_content: {
      required: ['q5', 'q6', 'q7'],
      render: () => `${section('Chiến dịch · Nội dung')}${qChoice('q5', 'Câu 5.')}${qChoice('q6', 'Câu 6.')}${qChoice('q7', 'Câu 7.')}${nav()}`
    },
    campaign_eval: {
      required: ['q8'],
      render: () => `${section('Chiến dịch · Đánh giá')}${qGrid('q8', 'Câu 8.')}${nav()}`
    },
    campaign_recall: {
      required: ['q11'],
      render: () => `${section('Chiến dịch · Ghi nhớ thông điệp')}${qText('q9', 'Câu 9.')}${qText('q10', 'Câu 10.', 'Ghi lại theo trí nhớ của bạn (có thể để trống nếu không nhớ)')}${qChoice('q11', 'Câu 11.')}${nav()}`
    },
    campaign_message: {
      required: ['q12', 'q13'],
      render: () => `${section('Chiến dịch · Hiểu thông điệp')}${qChoice('q12', 'Câu 12.', { letters: true })}${qChoice('q13', 'Câu 13.')}${nav()}`
    },
    dc_intro: {
      render: () => `${section('Màn hình 03 · Decision Check')}
        <div class="art">${ART.mascot({ mood: 'think', bubble: '4 điều?', size: 170 })}</div>
        <h2 class="screen-title center">${esc(T.dcTitle)}</h2>
        ${T.dcIntro.map((p, i) => `<p class="${i === 0 ? 'lead' : ''}">${i === T.dcIntro.length - 1 ? `<b>${esc(p)}</b>` : esc(p)}</p>`).join('')}
        <ol class="step-list">${S.ROUNDS.map((r) => `<li><b>${r.num}</b>${esc(r.code)}</li>`).join('')}</ol>
        ${nav({ next: 'VÀO ROUND 01' })}`
    },
    intention: {
      required: S.INT_ITEMS.map((i) => i.key),
      render: () => `${section('Màn hình 04 · Intention Check')}
        <h2 class="screen-title">${esc(T.intTitle)}</h2>
        ${T.intIntro.map((p) => `<p class="lead">${esc(p)}</p>`).join('')}
        <p class="q-hint">1 = Hoàn toàn không đồng ý · 7 = Hoàn toàn đồng ý</p>
        ${S.INT_ITEMS.map((it, i) => qLikert(it.key, `<span class="idx">${i + 1}.</span>${esc(it.l)}`)).join('')}
        ${nav({ next: 'XEM KẾT QUẢ' })}`,
      async onNext() {
        const r = await saveWith('complete');
        state.completed = true;
        state.serverScore = r.score;
        return true;
      }
    },
    result: {
      render: () => {
        const sc = score();
        const res = S.RESULTS[sc];
        const fb = A().feedback || '';
        return `${section('Màn hình 05 · Kết quả')}
          <div class="score-wrap">
            <div class="score-ring" style="--p:${sc * 25}"><div><span>${sc}<small>/4</small></span></div></div>
            <h2 class="result-title">${esc(res.title)}</h2>
            <p class="lead">${esc(res.comment)}</p>
          </div>
          <div class="factors">${S.ROUNDS.map((r) => {
            const ok = A()[r.key] === r.best;
            return `<div class="factor ${ok ? '' : 'flag'}"><span class="f-icon">${ok ? '✓' : '!'}</span><h3>${esc(r.code)}</h3><p>${esc(r.card)}</p>${ok ? '' : '<span class="f-note">Cần tính thêm</span>'}</div>`;
          }).join('')}</div>
          <p class="small-note">${esc(T.scoreNote)}</p>
          <fieldset class="q" data-qwrap="feedback" style="margin-top:18px">${title('feedback', '', true)}
            <textarea class="text-input" data-text="feedback" maxlength="${S.TEXT_MAX}" placeholder="Góp ý của bạn...">${esc(fb)}</textarea>
            <div class="char-count"><span data-count="feedback">${fb.length}</span>/${S.TEXT_MAX}</div>
          </fieldset>
          <div class="closing"><p>“${esc(T.closing)}”</p><div class="slogan">${esc(T.slogan)}</div></div>
          ${nav({ back: false, next: 'HOÀN TẤT' })}`;
      },
      async onNext() {
        await saveWith('feedback');
        state.feedbackSent = true;
        goTerminal('done');
        return false;
      }
    }
  };

  // Màn hình 4 Round
  S.ROUNDS.forEach((r, idx) => {
    STEPS['round_' + r.key] = {
      required: [r.key],
      render: () => {
        const v = A()[r.key];
        return `<div class="round-head"><span class="round-no">ROUND <b>${r.num}</b> / 04</span>
            <span class="dots" aria-hidden="true">${S.ROUNDS.map((_, i) => `<i class="${i < idx ? 'done' : i === idx ? 'on' : ''}"></i>`).join('')}</span></div>
          <span class="round-tag">${esc(r.code)}</span>
          <h2 class="round-title">${esc(r.title)}</h2>
          ${ART.round(r.key)}
          <div class="context">${esc(r.context)}</div>
          <fieldset class="q" data-qwrap="${r.key}"><legend class="q-title">${esc(r.question)}</legend>
            <div class="opts" role="radiogroup">${r.options.map((o) => `<button type="button" class="opt" role="radio" aria-checked="${v === o.v}" data-q="${r.key}" data-v="${o.v}"><span class="opt-letter">${o.v}</span><span class="opt-label">${esc(o.l)}</span></button>`).join('')}</div>
            <p class="q-err">Hãy chọn cách bạn sẽ xử lý tình huống này.</p>
            <div class="feedback" data-feedback="${r.key}" ${v ? '' : 'hidden'}><span class="fb-icon">💡</span><span>${v ? esc(r.feedback[v]) : ''}</span></div>
          </fieldset>
          ${nav({ next: idx < S.ROUNDS.length - 1 ? 'ROUND TIẾP THEO' : 'TIẾP TỤC' })}`;
      }
    };
  });

  const TERMINAL = {
    ineligible: () => `<div class="center">
        <div class="art">${ART.mascot({ mood: 'happy', bubble: 'Cảm ơn!', size: 190 })}</div>
        <h2 class="screen-title">${esc(T.ineligibleTitle)}</h2>
        <p class="lead">${esc(T.ineligible)}</p>
        <div class="slogan" style="color:var(--primary)">${esc(T.slogan)}</div></div>`,
    done: () => `<div class="center">
        <div class="art">${ART.mascot({ mood: 'wow', bubble: 'TING!', size: 200 })}</div>
        <h2 class="screen-title">${esc(T.doneTitle)}</h2>
        <p class="lead">${esc(T.done)}</p>
        <div class="slogan" style="color:var(--primary)">${esc(T.slogan)}</div>
        <button type="button" class="btn btn-ghost btn-block" data-act="restart" style="margin-top:18px">Về trang đầu</button></div>`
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
    progressLabel.textContent = pctv + '%';
    btnBackTop.hidden = !canGoBack();
  }

  function canGoBack() {
    if (terminal || state.completed) return false;
    const list = steps();
    const idx = list.indexOf(state.step);
    if (state.id) return idx > list.indexOf('screening') ? true : false;
    return idx > 0;
  }

  function render(focusTop) {
    app.innerHTML = terminal ? TERMINAL[terminal]() : STEPS[state.step].render();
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
    if (missing.length === 1 && missing[0] === 'q8') {
      const v = A().q8 || {};
      const left = F.q8.items.filter((_, i) => v[i + 1] === undefined).length;
      toast(`Bạn còn ${left} nhận định chưa đánh giá.`);
    } else if (state.step.startsWith('round_')) {
      toast('Hãy chọn một phương án để tiếp tục nhé!');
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
      state.step = list[list.indexOf(state.step) + 1];
      persist();
      autosave();
      render();
    } catch (e) {
      console.error(e);
      if (e.status === 409 || e.status === 404) {
        toast('Phiên khảo sát đã kết thúc. Bắt đầu lại từ đầu nhé.');
        clearPersist(); state = fresh(); terminal = null; render();
      } else {
        toast(e.status === 429 ? e.message : 'Không lưu được câu trả lời. Kiểm tra kết nối mạng và thử lại nhé.');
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
    render();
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
      else { arr = arr.filter((x) => !(f.exclusive || []).includes(x)); arr.push(val); }
      a[key] = arr;
      btn.closest('.opts').querySelectorAll('.opt').forEach((b) => b.setAttribute('aria-checked', String(arr.includes(b.dataset.v))));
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
      const fbBox = app.querySelector(`[data-feedback="${key}"]`);
      if (fbBox) {
        const r = S.ROUNDS.find((x) => x.key === key);
        fbBox.querySelector('span:last-child').textContent = r.feedback[val];
        fbBox.hidden = false;
        fbBox.style.animation = 'none'; void fbBox.offsetWidth; fbBox.style.animation = '';
      }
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
    if (act.dataset.act === 'next') next(act);
    else if (act.dataset.act === 'back') back();
    else if (act.dataset.act === 'restart') { terminal = null; state = fresh(); render(); }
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

  // Khôi phục bước đang làm dở
  if (!STEPS[state.step] || (state.step !== 'intro' && state.step !== 'privacy' && !state.id)) state = fresh();
  if (state.completed && state.step !== 'result') state.step = 'result';
  render(false);
})();
