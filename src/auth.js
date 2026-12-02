// Đăng nhập & phiên quản trị trên Cloudflare Workers (Web Crypto).
// Vai trò: "admin" (xem + xuất dữ liệu) và "viewer" (chỉ xem).
const enc = new TextEncoder();
export const COOKIE = 'ttkt_admin';
const SESSION_HOURS = 12;

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array(hex.match(/.{2}/g).map((h) => parseInt(h, 16)));
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (text) => b64url(enc.encode(text));
const fromB64urlText = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function pbkdf2Hex(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256);
  return toHex(bits);
}

export async function verifyUser(db, username, password) {
  const u = await db.prepare('SELECT * FROM admin_users WHERE username = ?').bind(username).first();
  // vẫn tính hash khi không có user để tránh lộ thông tin qua thời gian phản hồi
  const hash = await pbkdf2Hex(password, u ? u.salt : '00'.repeat(16), u ? u.iterations : 5000);
  if (!u || !safeEqual(hash, u.hash)) return null;
  return { username: u.username, role: u.role };
}

async function getSecret(env) {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'session_secret'").first();
  if (row) return row.value;
  const fresh = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('session_secret', ?)").bind(fresh).run();
  return (await env.DB.prepare("SELECT value FROM settings WHERE key = 'session_secret'").first()).value;
}

async function hmac(env, body) {
  const key = await crypto.subtle.importKey('raw', enc.encode(await getSecret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
}

export async function sessionCookie(env, user) {
  const body = b64urlText(JSON.stringify({ u: user.username, exp: Date.now() + SESSION_HOURS * 3600 * 1000 }));
  const token = body + '.' + (await hmac(env, body));
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}`;
}
export const clearCookie = () => `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

function getCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/** Trả về {username, role} hoặc null */
export async function currentUser(request, env) {
  const token = getCookie(request, COOKIE);
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  if (!safeEqual(mac, await hmac(env, body))) return null;
  try {
    const p = JSON.parse(fromB64urlText(body));
    if (!p.exp || p.exp < Date.now()) return null;
    // vai trò lấy lại từ CSDL để thay đổi/xóa tài khoản có hiệu lực ngay
    const u = await env.DB.prepare('SELECT username, role FROM admin_users WHERE username = ?').bind(p.u).first();
    return u || null;
  } catch (_) { return null; }
}
