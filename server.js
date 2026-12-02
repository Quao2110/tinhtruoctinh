'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const db = require('./lib/db');
const auth = require('./lib/auth');
const { sanitizeAnswers, eligibility, missingRequired, derived } = require('./lib/survey');
const { buildSummary } = require('./lib/metrics');
const { toCSV, toXLSX, vnTime } = require('./lib/export');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

app.use(express.json({ limit: '64kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Referrer-Policy', 'same-origin');
  next();
});

/* ---------- Giới hạn tần suất đơn giản (theo IP) ---------- */
function rateLimit(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, e] of hits) if (now > e.reset) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    let e = hits.get(req.ip);
    if (!e || now > e.reset) { e = { n: 0, reset: now + windowMs }; hits.set(req.ip, e); }
    if (++e.n > max) return res.status(429).json({ error: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.' });
    next();
  };
}

/* ======================= API KHẢO SÁT ======================= */
app.post('/api/visit', rateLimit(60, 10 * 60 * 1000), (req, res) => {
  db.addVisit();
  res.json({ ok: true });
});

app.post('/api/responses', rateLimit(20, 10 * 60 * 1000), (req, res) => {
  const id = crypto.randomUUID();
  const startedAt = db.createResponse(id);
  res.json({ id, startedAt });
});

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STEP_RE = /^[a-z_]{1,40}$/;

/**
 * Lưu câu trả lời (gửi toàn bộ bộ câu trả lời hiện tại).
 * action: "screen"   – chấm sàng lọc, nếu không đạt thì khóa phản hồi (Invalid)
 *         "complete" – kiểm tra đủ câu bắt buộc rồi đánh dấu hoàn thành (chỉ một lần)
 *         "feedback" – cập nhật góp ý sau khi đã hoàn thành
 */
app.post('/api/responses/:id', rateLimit(400, 10 * 60 * 1000), (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Không tìm thấy phản hồi.' });
  const r = db.getResponse(req.params.id);
  if (!r) return res.status(404).json({ error: 'Không tìm thấy phản hồi.' });

  const body = req.body || {};
  const action = body.action || null;
  const step = typeof body.step === 'string' && STEP_RE.test(body.step) ? body.step : r.last_step;
  const clean = sanitizeAnswers(body.answers);

  if (r.status === 'invalid') return res.status(409).json({ error: 'Phản hồi này đã kết thúc.', status: r.status });

  if (r.status === 'completed') {
    // Đã hoàn thành: chỉ nhận góp ý; các lần gửi trùng "complete" trả về kết quả cũ.
    if (action === 'feedback') {
      const answers = { ...r.answers };
      if (clean.feedback) answers.feedback = clean.feedback; else delete answers.feedback;
      db.saveResponse({ ...r, answers, last_step: 'done' });
    }
    return res.json({ status: r.status, eligible: true, score: derived(r.answers).dc_score, duplicate: action === 'complete' });
  }

  const next = { ...r, answers: clean, last_step: step };
  const elig = eligibility(clean);
  next.eligible = elig;

  if (action === 'screen') {
    if (elig === null) return res.status(400).json({ error: 'Vui lòng trả lời đủ 3 câu hỏi sàng lọc.' });
    if (!elig) { next.status = 'invalid'; next.completed_at = new Date().toISOString(); }
  } else if (action === 'complete') {
    const missing = missingRequired(clean);
    if (elig !== true || missing.length) return res.status(400).json({ error: 'Còn câu hỏi bắt buộc chưa trả lời.', missing });
    next.status = 'completed';
    next.completed_at = new Date().toISOString();
  }

  db.saveResponse(next);
  res.json({ status: next.status, eligible: elig, score: derived(clean).dc_score });
});

/* ======================= API QUẢN TRỊ ======================= */
auth.ensureUsers();

app.post('/api/admin/login', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  const { username, password } = req.body || {};
  const user = auth.verifyUser(String(username || ''), String(password || ''));
  if (!user) return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
  auth.setSession(req, res, user);
  res.json(user);
});
app.post('/api/admin/logout', (req, res) => { auth.clearSession(res); res.json({ ok: true }); });
app.get('/api/admin/me', auth.requireAuth(), (req, res) => res.json(req.user));

app.get('/api/admin/summary', auth.requireAuth(), (req, res) => {
  res.json(buildSummary(db.allResponses(), db.countVisits()));
});

function filterResponses(q) {
  let list = db.allResponses();
  if (q.status) list = list.filter((r) => r.status === q.status);
  if (q.age) list = list.filter((r) => r.answers.age === q.age);
  if (q.location) list = list.filter((r) => r.answers.location === q.location);
  if (q.bnpl) list = list.filter((r) => r.answers.bnpl === q.bnpl);
  if (q.exposure) list = list.filter((r) => r.answers.q2 === q.exposure);
  if (q.from) list = list.filter((r) => vnTime(r.started_at).slice(0, 10) >= q.from);
  if (q.to) list = list.filter((r) => vnTime(r.started_at).slice(0, 10) <= q.to);
  if (q.q) list = list.filter((r) => r.id.includes(String(q.q).toLowerCase()));
  return list;
}

app.get('/api/admin/responses', auth.requireAuth(), (req, res) => {
  const list = filterResponses(req.query);
  const pageSize = 50;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  res.json({
    total: list.length,
    page,
    pageSize,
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
});

app.get('/api/admin/responses/:id', auth.requireAuth(), (req, res) => {
  const r = db.getResponse(req.params.id);
  if (!r) return res.status(404).json({ error: 'Không tìm thấy.' });
  res.json({ ...r, startedAt: vnTime(r.started_at), completedAt: vnTime(r.completed_at), derived: derived(r.answers) });
});

app.get('/api/admin/export', auth.requireAuth('admin'), async (req, res, next) => {
  try {
    const list = filterResponses(req.query).slice().reverse(); // cũ → mới
    const stamp = vnTime(new Date().toISOString()).replace(/[: ]/g, '-');
    if (req.query.format === 'xlsx') {
      const buf = await toXLSX(list);
      res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.set('Content-Disposition', `attachment; filename="tinh-truoc-khi-ting_${stamp}.xlsx"`);
      return res.send(Buffer.from(buf));
    }
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="tinh-truoc-khi-ting_${stamp}.csv"`);
    res.send(toCSV(list));
  } catch (e) { next(e); }
});

/* ======================= TRANG TĨNH ======================= */
app.use('/shared', express.static(path.join(__dirname, 'shared')));
app.use(express.static(path.join(__dirname, 'public')));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Lỗi máy chủ.' });
});

app.listen(PORT, () => {
  console.log(`TÍNH TRƯỚC KHI TING đang chạy:`);
  console.log(`  Khảo sát : http://localhost:${PORT}/`);
  console.log(`  Quản trị : http://localhost:${PORT}/admin/`);
});
