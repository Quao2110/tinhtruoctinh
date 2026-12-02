'use strict';
// Đăng nhập và phân quyền khu vực quản trị.
// Vai trò: "admin" (xem + xuất dữ liệu) và "viewer" (chỉ xem).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('./db');

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const COOKIE = 'ttkt_admin';
const SESSION_HOURS = 12;
const ROLES = ['admin', 'viewer'];

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function readUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch (_) { return []; }
}
function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

function upsertUser(username, password, role = 'admin') {
  if (!ROLES.includes(role)) throw new Error('Vai trò phải là: ' + ROLES.join(', '));
  if (!username || String(password).length < 8) throw new Error('Mật khẩu cần ít nhất 8 ký tự.');
  const users = readUsers().filter((u) => u.username !== username);
  users.push({ username, role, ...hashPassword(password) });
  writeUsers(users);
}

/** Lần chạy đầu tiên: tạo tài khoản admin. */
function ensureUsers() {
  if (readUsers().length) return;
  const username = process.env.ADMIN_USER || 'admin';
  const fromEnv = !!process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  upsertUser(username, password, 'admin');
  if (!fromEnv) {
    const file = path.join(DATA_DIR, 'initial-admin-password.txt');
    fs.writeFileSync(file, `Tài khoản quản trị đầu tiên\nusername: ${username}\npassword: ${password}\n\nHãy đổi mật khẩu bằng: npm run user -- ${username} <mat-khau-moi> admin\nrồi xóa file này.\n`);
    console.log(`[admin] Đã tạo tài khoản "${username}". Mật khẩu được lưu tại: ${file}`);
  }
}

function verifyUser(username, password) {
  const u = readUsers().find((x) => x.username === username);
  // vẫn tính hash khi không có user để tránh lộ thông tin qua thời gian phản hồi
  const { hash } = hashPassword(password || '', u ? u.salt : 'no-user-salt');
  if (!u) return null;
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { username: u.username, role: u.role } : null;
}

let secret;
function getSecret() {
  if (secret) return secret;
  if (process.env.SESSION_SECRET) return (secret = process.env.SESSION_SECRET);
  if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex'));
  return (secret = fs.readFileSync(SECRET_FILE, 'utf8').trim());
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', getSecret()).update(body).digest('base64url');
  return body + '.' + mac;
}
function unsign(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', getSecret()).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now()) return null;
    // vai trò lấy lại từ file để thay đổi/xóa tài khoản có hiệu lực ngay
    const u = readUsers().find((x) => x.username === p.u);
    return u ? { username: u.username, role: u.role } : null;
  } catch (_) { return null; }
}

function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setSession(req, res, user) {
  const token = sign({ u: user.username, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${secure}`);
}
function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
}

function requireAuth(role) {
  return (req, res, next) => {
    const user = unsign(getCookie(req, COOKIE));
    if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    if (role && user.role !== role) return res.status(403).json({ error: 'Tài khoản của bạn không có quyền thực hiện thao tác này.' });
    req.user = user;
    next();
  };
}

module.exports = { ensureUsers, verifyUser, upsertUser, setSession, clearSession, requireAuth, readUsers, ROLES };
