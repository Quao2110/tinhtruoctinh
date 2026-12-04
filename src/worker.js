// TÍNH TRƯỚC KHI TING – Cloudflare Worker (API) + Static Assets (giao diện trong /public) + D1 (dữ liệu)
import survey from '../lib/survey.js';
import metrics from '../lib/metrics.js';
import table from '../lib/table.js';
import { verifyUser, sessionCookie, clearCookie, currentUser } from './auth.js';

const { S, sanitizeAnswers, keepLocked, eligibility, missingRequired, derived, roundComplete, countable, validityOf, ROUND_KEYS, endsAtQ2 } = survey;
const { buildSummary } = metrics;
const { toTable, sheetHeaders, vnTime } = table;

const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'same-origin',
  'Cache-Control': 'no-store'
};
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...SEC_HEADERS, ...extra } });

/* ---------- Giới hạn tần suất (theo IP, trong phạm vi một instance) ---------- */
const buckets = new Map();
function limited(name, ip, max, windowMs) {
  const k = name + ':' + ip;
  const now = Date.now();
  let e = buckets.get(k);
  if (!e || now > e.reset) {
    if (buckets.size > 5000) buckets.clear();
    e = { n: 0, reset: now + windowMs };
    buckets.set(k, e);
  }
  return ++e.n > max;
}
const TOO_MANY = () => json({ error: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.' }, 429);

async function readBody(request) {
  const text = await request.text();
  if (text.length > 64 * 1024) throw Object.assign(new Error('too large'), { status: 413 });
  try { return text ? JSON.parse(text) : {}; } catch (_) { return {}; }
}

/* ---------- Truy cập dữ liệu ---------- */
const safeJson = (s, fb) => { try { return JSON.parse(s); } catch (_) { return fb; } };
const parse = (row) => {
  if (!row) return null;
  const rounds = safeJson(row.rounds_done || '[]', []);
  return {
    ...row, answers: safeJson(row.answers, {}), rounds_done: Array.isArray(rounds) ? rounds : [],
    coding: safeJson(row.coding || '{}', {}), events: safeJson(row.events || '{}', {})
  };
};
const getResponse = async (db, id) => parse(await db.prepare('SELECT * FROM responses WHERE id = ?').bind(id).first());
const allResponses = async (db) => (await db.prepare('SELECT * FROM responses ORDER BY started_at DESC').all()).results.map(parse);
function saveResponse(db, r) {
  r.updated_at = new Date().toISOString();
  return db.prepare(`UPDATE responses SET status = ?, eligible = ?, completed_at = ?, updated_at = ?, last_step = ?, answers = ?, rounds_done = ?, events = ? WHERE id = ?`)
    .bind(r.status, r.eligible === null || r.eligible === undefined ? null : (r.eligible ? 1 : 0), r.completed_at || null,
      r.updated_at, r.last_step || null, JSON.stringify(r.answers || {}), JSON.stringify(r.rounds_done || []), JSON.stringify(r.events || {}), r.id)
    .run();
}

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STEP_RE = /^[a-z0-9_]{1,40}$/;
const SOURCE_RE = /^[\w.\-]{1,60}$/;

function scores(r) {
  const d = derived(r.answers, r.rounds_done, r.events);
  return { decision: d.decision_score, factorCount: d.factor_count, fullSelection: d.full_selection, roundsDone: r.rounds_done };
}

/* ======================= GOOGLE SHEETS (Apps Script) =======================
 * Bật khi đặt 2 secret: SHEETS_WEBHOOK_URL (link web app Apps Script) và SHEETS_TOKEN (trùng TOKEN trong script).
 * Mỗi phản hồi là một dòng (theo Response_ID); cột cuối Updated_At giúp script bỏ qua dữ liệu cũ đến muộn.
 * Gửi lỗi không ảnh hưởng khảo sát: dữ liệu vẫn nằm trong D1, Admin có nút "Đồng bộ toàn bộ" để gửi lại. */
const sheetsOn = (env) => !!(env.SHEETS_WEBHOOK_URL && env.SHEETS_TOKEN);
function sheetPayload(env, list, withCodebook) {
  // eligible trong D1 là 1/0/NULL; bản đang xử lý có thể là true/false → đưa về như D1 để cột tính toán giống file xuất
  list = list.map((r) => ({ ...r, eligible: r.eligible === null || r.eligible === undefined ? null : (r.eligible === true || r.eligible === 1 ? 1 : 0) }));
  const t = toTable(list, true);
  const body = {
    token: env.SHEETS_TOKEN,
    header: [...sheetHeaders(t.header, t.descriptions), 'Updated_At'],
    rows: t.rows.map((row, i) => [...row, list[i].updated_at || ''])
  };
  if (withCodebook) body.descriptions = [...t.descriptions, 'Lần cập nhật cuối (UTC, dùng cho đồng bộ Google Sheets)'];
  return body;
}
async function pushToSheet(env, list, withCodebook) {
  const res = await fetch(env.SHEETS_WEBHOOK_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sheetPayload(env, list, withCodebook))
  });
  const out = await res.json().catch(() => null);
  if (!res.ok || !out || !out.ok) throw new Error('Google Sheets: ' + ((out && out.error) || 'HTTP ' + res.status));
  return out;
}
function queueSheet(env, ctx, r) {
  if (!sheetsOn(env) || !ctx || (r.survey_version || 'v1') !== S.SURVEY_VERSION) return;
  ctx.waitUntil(pushToSheet(env, [r]).catch((e) => console.error('sheets', r.id, e.message)));
}

/* ======================= API KHẢO SÁT ======================= */
async function saveAnswers(request, env, id, ctx) {
  if (!ID_RE.test(id)) return json({ error: 'Không tìm thấy phản hồi.' }, 404);
  const r = await getResponse(env.DB, id);
  if (!r) return json({ error: 'Không tìm thấy phản hồi.' }, 404);

  const body = await readBody(request);
  const action = body.action || null;
  const step = typeof body.step === 'string' && STEP_RE.test(body.step) ? body.step : r.last_step;
  const clean = sanitizeAnswers(body.answers);

  if (r.status === 'invalid') return json({ error: 'Phản hồi này đã kết thúc.', status: r.status }, 409);

  // Ghi nhận lượt bấm Chia sẻ / Về Fanpage (lần đầu), không đổi câu trả lời
  if (action === 'click') {
    const what = body.what === 'share' || body.what === 'fanpage' ? body.what : null;
    if (what && !r.events[what]) {
      const events = { ...r.events, [what]: new Date().toISOString() };
      await env.DB.prepare('UPDATE responses SET events = ? WHERE id = ?').bind(JSON.stringify(events), id).run();
      queueSheet(env, ctx, { ...r, events });
    }
    return json({ ok: true });
  }

  if (r.status === 'completed') {
    // Đã hoàn thành: chỉ nhận Website Feedback (WF1, WF2); gửi trùng "complete" trả về kết quả cũ.
    if (action === 'feedback') {
      const answers = { ...r.answers };
      ['wf1', 'wf2'].forEach((k) => { if (clean[k] !== undefined) answers[k] = clean[k]; else delete answers[k]; });
      const upd = { ...r, answers, last_step: 'done' };
      await saveResponse(env.DB, upd);
      queueSheet(env, ctx, upd);
    }
    return json({ status: r.status, eligible: true, ...scores(r), duplicate: action === 'complete' });
  }

  // Phản hồi chưa hoàn thành không lưu Website Feedback; Round đã xác nhận không được sửa.
  delete clean.wf1; delete clean.wf2;
  const next = { ...r, answers: keepLocked(clean, r.answers, r.rounds_done), last_step: step, events: { ...r.events } };
  const elig = eligibility(next.answers);
  next.eligible = elig;

  if (action === 'screen') {
    if (!next.answers.email) return json({ error: 'Vui lòng nhập địa chỉ email hợp lệ.' }, 400);
    if (elig === null) return json({ error: 'Vui lòng trả lời đủ các câu hỏi sàng lọc.' }, 400);
    if (!elig) { next.status = 'invalid'; next.completed_at = new Date().toISOString(); }
  } else if (action === 'dc_start') {
    // Bắt đầu Decision Check (vào Round 1): dùng cho KPI Decision Check Participants và thời gian Round 1
    if (elig !== true) return json({ error: 'Phản hồi chưa đủ điều kiện.' }, 400);
    if (!next.events.dc_start) next.events.dc_start = new Date().toISOString();
  } else if (action === 'round') {
    const rk = body.round;
    if (!ROUND_KEYS.includes(rk) || elig !== true) return json({ error: 'Round không hợp lệ.' }, 400);
    if (!r.rounds_done.includes(rk)) {
      if (!roundComplete(rk, next.answers)) return json({ error: 'Hãy trả lời đủ câu hỏi của Round này.' }, 400);
      next.rounds_done = [...r.rounds_done, rk];
      next.events[rk] = new Date().toISOString();
      if (!next.events.dc_start) next.events.dc_start = next.events[rk];
    }
  } else if (action === 'complete') {
    const missing = missingRequired(next.answers);
    const roundsLeft = endsAtQ2(next.answers) ? [] : ROUND_KEYS.filter((k) => !next.rounds_done.includes(k));
    if (elig !== true || missing.length || roundsLeft.length) return json({ error: 'Còn câu hỏi bắt buộc chưa trả lời.', missing, roundsLeft }, 400);
    next.status = 'completed';
    next.completed_at = new Date().toISOString();
  }

  await saveResponse(env.DB, next);
  if (action) queueSheet(env, ctx, next); // gửi khi qua sàng lọc / xong Round / nộp bài (không gửi mỗi lần lưu nháp)
  return json({ status: next.status, eligible: elig, ...scores(next) });
}

/* ======================= API QUẢN TRỊ ======================= */
function filterResponses(list, q) {
  const g = (k) => q.get(k);
  const num = (k) => (g(k) === null || g(k) === '' ? null : Number(g(k)));
  // Phiên bản khảo sát: mặc định chỉ phiên bản hiện tại (câu hỏi các phiên bản khác nhau, không gộp chung)
  const ver = g('version') || S.SURVEY_VERSION;
  if (ver !== 'all') list = list.filter((r) => (r.survey_version || 'v1') === ver);
  if (g('status')) list = list.filter((r) => r.status === g('status'));
  if (g('validity')) list = list.filter((r) => validityOf(r) === g('validity'));
  if (g('exposure')) list = list.filter((r) => r.answers.q2 === g('exposure'));
  if (g('channel')) list = list.filter((r) => (r.answers.q3 || []).includes(g('channel')));
  if (g('content')) list = list.filter((r) => (r.answers.q6 || []).includes(g('content')));
  if (g('from')) list = list.filter((r) => vnTime(r.started_at).slice(0, 10) >= g('from'));
  if (g('to')) list = list.filter((r) => vnTime(r.started_at).slice(0, 10) <= g('to'));
  if (g('q')) list = list.filter((r) => r.id.includes(g('q').toLowerCase()) || String(r.answers.email || '').includes(g('q').toLowerCase()));
  const needD = g('module') || g('dc') || g('final') || num('int_min') !== null || num('int_max') !== null;
  if (needD) {
    list = list.map((r) => ({ r, d: derived(r.answers, r.rounds_done, r.events) }));
    const m = g('module');
    const MOD = {
      dc_started: (d) => d.dc_started, dc_not_started: (d) => !d.dc_started,
      core_done: (d) => d.core_done, core_todo: (d) => d.dc_started && !d.core_done,
      full_dc_done: (d) => d.full_dc_done,
      int_done: (d) => d.intention_done, int_todo: (d) => !d.intention_done,
      campaign_done: (d) => d.campaign_done
    };
    if (m && MOD[m]) list = list.filter((x) => MOD[m](x.d));
    if (g('dc')) list = list.filter((x) => x.d.decision_score === Number(g('dc')));
    if (g('final') === 'full') list = list.filter((x) => x.d.full_selection === 1);
    if (g('final') === 'partial') list = list.filter((x) => x.d.full_selection === 0);
    if (num('int_min') !== null) list = list.filter((x) => x.d.int_mean !== null && x.d.int_mean >= num('int_min'));
    if (num('int_max') !== null) list = list.filter((x) => x.d.int_mean !== null && x.d.int_mean <= num('int_max'));
    list = list.map((x) => x.r);
  }
  return list;
}

const getSetting = async (db, key, fb) => {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  return row ? safeJson(row.value, fb) : fb;
};

async function adminRoute(request, env, url, ip, ctx) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/admin/login' && method === 'POST') {
    if (limited('login', ip, 10, 15 * 60 * 1000)) return TOO_MANY();
    const { username, password } = await readBody(request);
    const user = await verifyUser(env.DB, String(username || ''), String(password || ''));
    if (!user) return json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' }, 401);
    return json(user, 200, { 'Set-Cookie': await sessionCookie(env, user) });
  }
  if (path === '/api/admin/logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });

  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Vui lòng đăng nhập.' }, 401);
  // Admin đặt trạng thái dữ liệu / mã hóa thủ công Câu 1, Câu 10 cho một phản hồi
  const mm = path.match(/^\/api\/admin\/responses\/([0-9a-f-]{36})$/);
  if (mm && method === 'POST') {
    if (user.role !== 'admin') return json({ error: 'Tài khoản của bạn chỉ có quyền xem.' }, 403);
    const r = await getResponse(env.DB, mm[1]);
    if (!r) return json({ error: 'Không tìm thấy.' }, 404);
    const body = await readBody(request);
    let validity = r.validity;
    if ('validity' in body) {
      if (body.validity !== null && !S.VALIDITY.some((v) => v.v === body.validity)) return json({ error: 'Trạng thái không hợp lệ.' }, 400);
      validity = body.validity;
    }
    const coding = { ...r.coding };
    ['q1', 'q11'].forEach((k) => {
      if (!(k in (body.coding || {}))) return;
      const v = body.coding[k];
      if (v === null) delete coding[k]; else if (v === 0 || v === 1) coding[k] = v;
    });
    await env.DB.prepare('UPDATE responses SET validity = ?, coding = ? WHERE id = ?').bind(validity || null, JSON.stringify(coding), r.id).run();
    queueSheet(env, ctx, { ...r, validity, coding });
    return json({ ok: true, validity: validityOf({ ...r, validity }), coding });
  }

  // Kết quả nghiên cứu ban đầu (Baseline) để so sánh Intention
  if (path === '/api/admin/baseline' && method === 'POST') {
    if (user.role !== 'admin') return json({ error: 'Tài khoản của bạn chỉ có quyền xem.' }, 403);
    const body = await readBody(request);
    const numOr = (v, lo, hi) => (v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : undefined);
    const b = { int1: numOr(body.int1, 1, 7), int2: numOr(body.int2, 1, 7), int3: numOr(body.int3, 1, 7), overall: numOr(body.overall, 1, 7), n: numOr(body.n, 0, 1e7) };
    if (Object.values(b).some((v) => v === undefined)) return json({ error: 'Điểm trung bình phải từ 1 đến 7, cỡ mẫu là số không âm.' }, 400);
    await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind('baseline', JSON.stringify(b)).run();
    return json({ ok: true, baseline: b });
  }

  // Gửi lại toàn bộ phản hồi sang Google Sheets (chỉ vai trò admin)
  if (path === '/api/admin/sheets-sync' && method === 'POST') {
    if (user.role !== 'admin') return json({ error: 'Tài khoản của bạn không có quyền đồng bộ dữ liệu.' }, 403);
    if (!sheetsOn(env)) return json({ error: 'Chưa cài đặt Google Sheets.' }, 400);
    // Chỉ đồng bộ phiên bản bảng hỏi hiện tại (cột của Sheet theo phiên bản này; dữ liệu phiên bản cũ vẫn nằm trong D1)
    const list = (await allResponses(env.DB)).filter((r) => (r.survey_version || 'v1') === S.SURVEY_VERSION).reverse(); // cũ → mới
    let added = 0, updated = 0;
    for (let i = 0; i < Math.max(1, list.length); i += 300) {
      const out = await pushToSheet(env, list.slice(i, i + 300), i === 0);
      added += out.added || 0; updated += out.updated || 0;
    }
    return json({ ok: true, total: list.length, added, updated });
  }
  if (method !== 'GET') return json({ error: 'Không hỗ trợ.' }, 405);

  if (path === '/api/admin/me') {
    // SHEETS_URL: link mở Google Sheet (chỉ trả cho admin; link chỉ mở được với tài khoản đã được chia sẻ Sheet)
    const sheetsUrl = user.role === 'admin' && /^https:\/\/docs\.google\.com\/spreadsheets\//.test(env.SHEETS_URL || '') ? env.SHEETS_URL : null;
    return json({ ...user, sheets: sheetsOn(env), sheetsUrl });
  }

  if (path === '/api/admin/summary') {
    const [list, visits] = await Promise.all([
      allResponses(env.DB),
      env.DB.prepare('SELECT COUNT(*) AS n FROM visits').first()
    ]);
    const filtered = filterResponses(list, url.searchParams);
    const baseline = await getSetting(env.DB, 'baseline', {});
    const ver = url.searchParams.get('version') || S.SURVEY_VERSION;
    const verAll = ver === 'all' ? list : list.filter((r) => (r.survey_version || 'v1') === ver);
    return json({
      ...buildSummary(filtered, visits.n, baseline), filtered: filtered.length !== verAll.length, totalAll: verAll.length,
      version: ver, currentVersion: S.SURVEY_VERSION, versions: [...new Set(list.map((r) => r.survey_version || 'v1'))].sort()
    });
  }

  if (path === '/api/admin/responses') {
    const list = filterResponses(await allResponses(env.DB), url.searchParams);
    const pageSize = 50;
    const page = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
    return json({
      total: list.length, page, pageSize,
      items: list.slice((page - 1) * pageSize, page * pageSize).map((r) => {
        const d = derived(r.answers, r.rounds_done, r.events);
        return {
          id: r.id, status: r.status, eligible: r.eligible, source: r.source, version: r.survey_version || 'v1', validity: validityOf(r),
          startedAt: vnTime(r.started_at), completedAt: vnTime(r.completed_at), lastStep: r.last_step,
          exposure: r.answers.q2 || null, rounds: d.rounds_completed,
          decision: d.decision_score, factorCount: d.factor_count, fullSelection: d.full_selection, intMean: d.int_mean
        };
      })
    });
  }

  const m = path.match(/^\/api\/admin\/responses\/([0-9a-f-]{36})$/);
  if (m) {
    const r = await getResponse(env.DB, m[1]);
    if (!r) return json({ error: 'Không tìm thấy.' }, 404);
    return json({ ...r, startedAt: vnTime(r.started_at), completedAt: vnTime(r.completed_at), updatedAt: vnTime(r.updated_at), validityNow: validityOf(r), derived: derived(r.answers, r.rounds_done, r.events) });
  }

  // Dữ liệu dạng bảng để trình duyệt tạo file .xlsx / .csv (chỉ vai trò admin)
  if (path === '/api/admin/export') {
    if (user.role !== 'admin') return json({ error: 'Tài khoản của bạn không có quyền xuất dữ liệu.' }, 403);
    const list = filterResponses(await allResponses(env.DB), url.searchParams).reverse(); // cũ → mới
    return json({ ...toTable(list), exportedAt: vnTime(new Date().toISOString()) });
  }

  return json({ error: 'Không tìm thấy.' }, 404);
}

/* ======================= ĐIỀU HƯỚNG ======================= */
async function apiRoute(request, env, url, ctx) {
  const path = url.pathname;
  const method = request.method;
  const ip = request.headers.get('CF-Connecting-IP') || 'local';

  if (path.startsWith("/api/admin/")) return adminRoute(request, env, url, ip, ctx);

  if (path === '/api/visit' && method === 'POST') {
    if (limited('visit', ip, 60, 10 * 60 * 1000)) return TOO_MANY();
    await env.DB.prepare('INSERT INTO visits (ts) VALUES (?)').bind(new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (path === '/api/responses' && method === 'POST') {
    if (limited('start', ip, 20, 10 * 60 * 1000)) return TOO_MANY();
    const body = await readBody(request);
    const source = typeof body.source === 'string' && SOURCE_RE.test(body.source) ? body.source.toLowerCase() : 'direct';
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO responses (id, status, started_at, updated_at, source, survey_version) VALUES (?, 'in_progress', ?, ?, ?, ?)").bind(id, now, now, source, S.SURVEY_VERSION).run();
    return json({ id, startedAt: now });
  }
  const m = path.match(/^\/api\/responses\/([^/]+)$/);
  if (m && method === 'POST') {
    if (limited('save', ip, 400, 10 * 60 * 1000)) return TOO_MANY();
    return saveAnswers(request, env, m[1], ctx);
  }
  return json({ error: 'Không tìm thấy.' }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await apiRoute(request, env, url, ctx);
    } catch (e) {
      if (e.status === 413) return json({ error: 'Dữ liệu gửi lên quá lớn.' }, 413);
      console.error(e);
      return json({ error: 'Lỗi máy chủ.' + (e && e.message && e.message.startsWith('Google Sheets') ? ' ' + e.message : '') }, 500);
    }
  }
};
