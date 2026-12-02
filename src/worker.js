// TÍNH TRƯỚC KHI TING – Cloudflare Worker (API) + Static Assets (giao diện trong /public) + D1 (dữ liệu)
import survey from '../lib/survey.js';
import metrics from '../lib/metrics.js';
import table from '../lib/table.js';
import { verifyUser, sessionCookie, clearCookie, currentUser } from './auth.js';

const { sanitizeAnswers, eligibility, missingRequired, derived } = survey;
const { buildSummary } = metrics;
const { toTable, vnTime } = table;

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
const parse = (row) => {
  if (!row) return null;
  let answers = {};
  try { answers = JSON.parse(row.answers); } catch (_) { /* rỗng */ }
  return { ...row, answers };
};
const getResponse = async (db, id) => parse(await db.prepare('SELECT * FROM responses WHERE id = ?').bind(id).first());
const allResponses = async (db) => (await db.prepare('SELECT * FROM responses ORDER BY started_at DESC').all()).results.map(parse);
function saveResponse(db, r) {
  return db.prepare(`UPDATE responses SET status = ?, eligible = ?, completed_at = ?, updated_at = ?, last_step = ?, answers = ? WHERE id = ?`)
    .bind(r.status, r.eligible === null || r.eligible === undefined ? null : (r.eligible ? 1 : 0), r.completed_at || null,
      new Date().toISOString(), r.last_step || null, JSON.stringify(r.answers || {}), r.id)
    .run();
}

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STEP_RE = /^[a-z_]{1,40}$/;

/* ======================= API KHẢO SÁT ======================= */
async function saveAnswers(request, env, id) {
  if (!ID_RE.test(id)) return json({ error: 'Không tìm thấy phản hồi.' }, 404);
  const r = await getResponse(env.DB, id);
  if (!r) return json({ error: 'Không tìm thấy phản hồi.' }, 404);

  const body = await readBody(request);
  const action = body.action || null;
  const step = typeof body.step === 'string' && STEP_RE.test(body.step) ? body.step : r.last_step;
  const clean = sanitizeAnswers(body.answers);

  if (r.status === 'invalid') return json({ error: 'Phản hồi này đã kết thúc.', status: r.status }, 409);

  if (r.status === 'completed') {
    // Đã hoàn thành: chỉ nhận góp ý; gửi trùng "complete" trả về kết quả cũ.
    if (action === 'feedback') {
      const answers = { ...r.answers };
      if (clean.feedback) answers.feedback = clean.feedback; else delete answers.feedback;
      await saveResponse(env.DB, { ...r, answers, last_step: 'done' });
    }
    return json({ status: r.status, eligible: true, score: derived(r.answers).dc_score, duplicate: action === 'complete' });
  }

  const next = { ...r, answers: clean, last_step: step };
  const elig = eligibility(clean);
  next.eligible = elig;

  if (action === 'screen') {
    if (elig === null) return json({ error: 'Vui lòng trả lời đủ 3 câu hỏi sàng lọc.' }, 400);
    if (!elig) { next.status = 'invalid'; next.completed_at = new Date().toISOString(); }
  } else if (action === 'complete') {
    const missing = missingRequired(clean);
    if (elig !== true || missing.length) return json({ error: 'Còn câu hỏi bắt buộc chưa trả lời.', missing }, 400);
    next.status = 'completed';
    next.completed_at = new Date().toISOString();
  }

  await saveResponse(env.DB, next);
  return json({ status: next.status, eligible: elig, score: derived(clean).dc_score });
}

/* ======================= API QUẢN TRỊ ======================= */
function filterResponses(list, q) {
  const g = (k) => q.get(k);
  if (g('status')) list = list.filter((r) => r.status === g('status'));
  if (g('age')) list = list.filter((r) => r.answers.age === g('age'));
  if (g('location')) list = list.filter((r) => r.answers.location === g('location'));
  if (g('bnpl')) list = list.filter((r) => r.answers.bnpl === g('bnpl'));
  if (g('exposure')) list = list.filter((r) => r.answers.q2 === g('exposure'));
  if (g('from')) list = list.filter((r) => vnTime(r.started_at).slice(0, 10) >= g('from'));
  if (g('to')) list = list.filter((r) => vnTime(r.started_at).slice(0, 10) <= g('to'));
  if (g('q')) list = list.filter((r) => r.id.includes(g('q').toLowerCase()));
  return list;
}

async function adminRoute(request, env, url, ip) {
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
  if (method !== 'GET') return json({ error: 'Không hỗ trợ.' }, 405);

  if (path === '/api/admin/me') return json(user);

  if (path === '/api/admin/summary') {
    const [list, visits] = await Promise.all([
      allResponses(env.DB),
      env.DB.prepare('SELECT COUNT(*) AS n FROM visits').first()
    ]);
    return json(buildSummary(list, visits.n));
  }

  if (path === '/api/admin/responses') {
    const list = filterResponses(await allResponses(env.DB), url.searchParams);
    const pageSize = 50;
    const page = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
    return json({
      total: list.length, page, pageSize,
      items: list.slice((page - 1) * pageSize, page * pageSize).map((r) => {
        const d = derived(r.answers);
        return {
          id: r.id, status: r.status, eligible: r.eligible,
          startedAt: vnTime(r.started_at), completedAt: vnTime(r.completed_at), lastStep: r.last_step,
          age: r.answers.age || null, bnpl: r.answers.bnpl || null, exposure: r.answers.q2 || null,
          dcScore: d.dc_score, intScore: d.int_score
        };
      })
    });
  }

  const m = path.match(/^\/api\/admin\/responses\/([0-9a-f-]{36})$/);
  if (m) {
    const r = await getResponse(env.DB, m[1]);
    if (!r) return json({ error: 'Không tìm thấy.' }, 404);
    return json({ ...r, startedAt: vnTime(r.started_at), completedAt: vnTime(r.completed_at), derived: derived(r.answers) });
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
async function apiRoute(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  const ip = request.headers.get('CF-Connecting-IP') || 'local';

  if (path.startsWith('/api/admin/')) return adminRoute(request, env, url, ip);

  if (path === '/api/visit' && method === 'POST') {
    if (limited('visit', ip, 60, 10 * 60 * 1000)) return TOO_MANY();
    await env.DB.prepare('INSERT INTO visits (ts) VALUES (?)').bind(new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (path === '/api/responses' && method === 'POST') {
    if (limited('start', ip, 20, 10 * 60 * 1000)) return TOO_MANY();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO responses (id, status, started_at, updated_at) VALUES (?, 'in_progress', ?, ?)").bind(id, now, now).run();
    return json({ id, startedAt: now });
  }
  const m = path.match(/^\/api\/responses\/([^/]+)$/);
  if (m && method === 'POST') {
    if (limited('save', ip, 400, 10 * 60 * 1000)) return TOO_MANY();
    return saveAnswers(request, env, m[1]);
  }
  return json({ error: 'Không tìm thấy.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await apiRoute(request, env, url);
    } catch (e) {
      if (e.status === 413) return json({ error: 'Dữ liệu gửi lên quá lớn.' }, 413);
      console.error(e);
      return json({ error: 'Lỗi máy chủ.' }, 500);
    }
  }
};
