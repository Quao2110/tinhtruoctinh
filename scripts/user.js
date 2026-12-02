'use strict';
// Tạo / đổi mật khẩu tài khoản quản trị.
// Cách dùng: npm run user -- <username> <password> [admin|viewer]
const auth = require('../lib/auth');

const [username, password, role = 'admin'] = process.argv.slice(2);
if (!username || !password) {
  console.log('Cách dùng: npm run user -- <username> <password> [admin|viewer]');
  console.log('  admin  = xem dashboard + xuất dữ liệu');
  console.log('  viewer = chỉ xem dashboard');
  console.log('\nTài khoản hiện có:', auth.readUsers().map((u) => `${u.username} (${u.role})`).join(', ') || '(chưa có)');
  process.exit(1);
}
try {
  auth.upsertUser(username, password, role);
  console.log(`Đã lưu tài khoản "${username}" với vai trò "${role}".`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
