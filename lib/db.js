'use strict';
// Lưu trữ bằng SQLite có sẵn trong Node.js 22 (node:sqlite) – không cần cài thêm CSDL.
const fs = require('fs');
const path = require('path');

// Ẩn cảnh báo "SQLite is an experimental feature" cho log gọn hơn.
const origEmitWarning = process.emitWarning;
process.emitWarning = function (warning, ...args) {
  if (String(warning && warning.message ? warning.message : warning).includes('SQLite')) return;
  return origEmitWarning.call(process, warning, ...args);
};
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'survey.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'in_progress',   -- in_progress | invalid | completed
    eligible INTEGER,                              -- NULL = chưa sàng lọc, 1 = đạt, 0 = không đạt
    started_at TEXT NOT NULL,
    completed_at TEXT,
    updated_at TEXT NOT NULL,
    last_step TEXT,
    answers TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_responses_status ON responses(status);
`);

const stmts = {
  addVisit: db.prepare('INSERT INTO visits (ts) VALUES (?)'),
  countVisits: db.prepare('SELECT COUNT(*) AS n FROM visits'),
  create: db.prepare("INSERT INTO responses (id, status, started_at, updated_at) VALUES (?, 'in_progress', ?, ?)"),
  get: db.prepare('SELECT * FROM responses WHERE id = ?'),
  all: db.prepare('SELECT * FROM responses ORDER BY started_at DESC'),
  save: db.prepare(`UPDATE responses
    SET status = ?, eligible = ?, completed_at = ?, updated_at = ?, last_step = ?, answers = ?
    WHERE id = ?`)
};

function parse(row) {
  if (!row) return null;
  let answers = {};
  try { answers = JSON.parse(row.answers); } catch (_) { /* giữ rỗng */ }
  return { ...row, answers };
}

module.exports = {
  addVisit() { stmts.addVisit.run(new Date().toISOString()); },
  countVisits() { return stmts.countVisits.get().n; },
  createResponse(id) {
    const now = new Date().toISOString();
    stmts.create.run(id, now, now);
    return now;
  },
  getResponse(id) { return parse(stmts.get.get(id)); },
  allResponses() { return stmts.all.all().map(parse); },
  saveResponse(r) {
    stmts.save.run(
      r.status,
      r.eligible === null || r.eligible === undefined ? null : (r.eligible ? 1 : 0),
      r.completed_at || null,
      new Date().toISOString(),
      r.last_step || null,
      JSON.stringify(r.answers || {}),
      r.id
    );
  },
  DATA_DIR
};
