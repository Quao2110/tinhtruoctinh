// Tạo / đổi mật khẩu tài khoản quản trị trong D1.
// Cách dùng:
//   npm run admin -- <username> [admin|viewer] [--local]
// Mật khẩu được tạo ngẫu nhiên và ghi vào file admin-password.txt (không đưa lên git).
// Muốn tự đặt mật khẩu: đặt biến môi trường ADMIN_PASSWORD (ít nhất 10 ký tự) trước khi chạy.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const ITERATIONS = 5000; // phải khớp giới hạn CPU của Workers; mật khẩu ngẫu nhiên dài nên vẫn an toàn
const args = process.argv.slice(2);
const local = args.includes('--local');
const [username, role = 'admin'] = args.filter((a) => !a.startsWith('--'));

if (!username || !/^[A-Za-z0-9_.-]{3,32}$/.test(username) || !['admin', 'viewer'].includes(role)) {
  console.log('Cách dùng: npm run admin -- <username> [admin|viewer] [--local]');
  console.log('  admin  = xem dashboard + xuất dữ liệu');
  console.log('  viewer = chỉ xem dashboard');
  process.exit(1);
}

const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
if (password.length < 10) { console.error('Mật khẩu cần ít nhất 10 ký tự.'); process.exit(1); }

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), ITERATIONS, 32, 'sha256').toString('hex');
const sqlFile = '.tmp-create-admin.sql';
fs.writeFileSync(sqlFile, `INSERT OR REPLACE INTO admin_users (username, role, salt, hash, iterations) VALUES ('${username}', '${role}', '${salt}', '${hash}', ${ITERATIONS});\n`);

const res = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', local ? '--local' : '--remote', '--file', sqlFile, '-y'], { stdio: 'inherit', shell: true });
fs.unlinkSync(sqlFile);
if (res.status !== 0) { console.error('Không lưu được tài khoản vào D1.'); process.exit(1); }

if (!process.env.ADMIN_PASSWORD) {
  const out = 'admin-password.txt';
  fs.appendFileSync(out, `[${new Date().toISOString()}] ${local ? 'LOCAL' : 'ONLINE'}  username: ${username}  role: ${role}  password: ${password}\n`);
  console.log(`\nĐã lưu tài khoản "${username}" (${role}). Mật khẩu được ghi vào file ${out}.`);
} else {
  console.log(`\nĐã lưu tài khoản "${username}" (${role}) với mật khẩu từ ADMIN_PASSWORD.`);
}
