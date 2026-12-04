/* Âm thanh hiệu ứng: tạo trực tiếp bằng Web Audio (không cần file âm thanh).
 * SFX.play('click' | 'pop' | 'swoosh' | 'swooshBack' | 'thud' | 'boing' | 'ting' | 'tada' | 'error' | 'blip', opts)
 * Trình duyệt chỉ cho phát âm thanh sau lần chạm/bấm đầu tiên của người dùng.
 * Người dùng bật/tắt bằng nút loa trên thanh trên cùng; lựa chọn được nhớ trên trình duyệt.
 */
(function () {
  'use strict';
  const KEY = 'ttkt_sound';
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== '0'; } catch (_) { /* bỏ qua */ }

  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master = null, noiseBuf = null;

  function ensure() {
    if (!AC) return null;
    if (!ctx) {
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.6;
        master.connect(ctx.destination);
      } catch (_) { ctx = null; return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  // Mở khóa âm thanh ở lần tương tác đầu tiên
  // Chưa có tương tác thì không xếp hàng âm thanh (tránh phát dồn một lượt khi người dùng chạm lần đầu)
  let unlocked = false;
  const unlock = () => { unlocked = true; if (enabled) ensure(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));

  function noise() {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  // Một nốt: tần số trượt từ f1 sang f2, âm lượng tắt dần
  function tone(f1, f2, dur, { type = 'sine', vol = 0.2, at = 0, attack = 0.005 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }

  function swoosh(from, to, { dur = 0.32, vol = 0.16, at = 0 } = {}) {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise();
    bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  const SOUNDS = {
    click(o) { const k = 1 + (Math.random() - 0.5) * 0.12; tone(560 * k, 820 * k, 0.07, { type: 'triangle', vol: 0.16, at: o.at }); },
    pop(o) { tone(300, 1150, 0.09, { vol: 0.22, at: o.at }); },
    blip(o) { const n = o.n || 0; tone(520 + n * 110, 760 + n * 140, 0.09, { type: 'triangle', vol: 0.11, at: o.at }); },
    swoosh(o) { swoosh(450, 2600, { at: o.at }); },
    swooshBack(o) { swoosh(2400, 420, { at: o.at, vol: 0.12 }); },
    thud(o) { tone(170, 55, 0.2, { vol: 0.32, at: o.at }); },
    boing(o) {
      const at = o.at || 0, t = ctx.currentTime + at;
      const osc = tone(200, 460, 0.45, { vol: 0.22, at });
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 16; depth.gain.value = 70;
      lfo.connect(depth); depth.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + 0.47);
    },
    // Tiếng "TING" kiểu chuông thông báo/máy tính tiền
    ting(o) {
      const at = o.at || 0;
      tone(1567.98, 1567.98, 1.3, { vol: 0.2, at });
      tone(3135.96, 3135.96, 0.7, { vol: 0.07, at });
      tone(2349.32, 2349.32, 0.9, { vol: 0.05, at });
      tone(4200, 2600, 0.03, { type: 'square', vol: 0.03, at });
    },
    // Tiếng tiền "ka-ching" nhỏ khi bấm
    coin(o) {
      const at = o.at || 0, k = 1 + (Math.random() - 0.5) * 0.06;
      tone(1318.5 * k, 1318.5 * k, 0.08, { type: 'square', vol: 0.035, at });
      tone(1975.5 * k, 1975.5 * k, 0.32, { type: 'triangle', vol: 0.12, at: at + 0.06 });
    },
    tada(o) {
      const at = o.at || 0;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, f, 0.28, { type: 'triangle', vol: 0.14, at: at + i * 0.09 }));
      SOUNDS.ting({ at: at + 0.4 });
    },
    error(o) {
      const at = o.at || 0;
      tone(240, 220, 0.11, { type: 'square', vol: 0.05, at });
      tone(180, 160, 0.16, { type: 'square', vol: 0.05, at: at + 0.12 });
    }
  };

  function play(name, opts) {
    if (!enabled || !unlocked || !SOUNDS[name]) return;
    if (!ensure() || ctx.state === 'closed') return;
    try { SOUNDS[name](opts || {}); } catch (_) { /* không để lỗi âm thanh ảnh hưởng khảo sát */ }
  }

  function setEnabled(on) {
    enabled = !!on;
    try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (_) { /* bỏ qua */ }
    if (enabled) { ensure(); play('pop'); }
    else if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  }

  window.SFX = { play, setEnabled, get enabled() { return enabled; } };

  /* Nhạc nền của nhóm: phát lặp lại sau lần chạm/bấm đầu tiên, bật/tắt bằng nút nốt nhạc (nhớ trên trình duyệt) */
  const src = window.SURVEY && window.SURVEY.texts && window.SURVEY.texts.music;
  const btn = document.getElementById('btnMusic');
  if (!src || !btn) return;
  const MKEY = 'ttkt_music';
  let musicOn = true;
  try { musicOn = localStorage.getItem(MKEY) !== '0'; } catch (_) { /* bỏ qua */ }
  const audio = new Audio();
  audio.src = src; audio.loop = true; audio.preload = 'none'; audio.volume = 0.35;
  let started = false;
  const start = () => { if (musicOn && !document.hidden) audio.play().then(() => { started = true; }).catch(() => {}); };
  const sync = () => {
    btn.setAttribute('aria-pressed', String(musicOn));
    btn.setAttribute('aria-label', musicOn ? 'Tắt nhạc nền' : 'Bật nhạc nền');
    btn.title = btn.getAttribute('aria-label');
  };
  btn.hidden = false; sync();
  const first = (e) => {
    if (e.target && e.target.closest && e.target.closest('#btnMusic')) return;
    ['pointerdown', 'keydown'].forEach((ev) => window.removeEventListener(ev, first));
    start();
  };
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, first, { passive: true }));
  btn.addEventListener('click', () => {
    musicOn = !musicOn;
    try { localStorage.setItem(MKEY, musicOn ? '1' : '0'); } catch (_) { /* bỏ qua */ }
    sync();
    if (musicOn) start(); else audio.pause();
  });
  // Tạm dừng khi chuyển sang tab khác, phát tiếp khi quay lại
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.pause(); else if (musicOn && started) audio.play().catch(() => {});
  });
})();
