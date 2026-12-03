/**
 * Xoá mọi token đặt lại mật khẩu còn lưu trong DB (vd. sau khi vá lỗ hổng quên mật khẩu).
 *
 * Mặc định chỉ ĐẾM (dry-run). Thêm --apply để xoá thật:
 *   node server/scripts/clearResetTokens.js           # chỉ đếm
 *   node server/scripts/clearResetTokens.js --apply   # xoá
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/db.js';
import User from '../src/models/User.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const apply = process.argv.includes('--apply');
const filter = { $or: [{ resetPasswordTokenHash: { $ne: null } }, { resetPasswordExpires: { $ne: null } }] };

async function main() {
  await connectDatabase();
  const count = await User.countDocuments(filter);
  console.log(`Tài khoản còn token đặt lại mật khẩu: ${count}`);
  if (!apply) {
    console.log('Dry-run — thêm --apply để xoá.');
  } else if (count > 0) {
    const result = await User.updateMany(filter, {
      $set: { resetPasswordTokenHash: null, resetPasswordExpires: null },
    });
    console.log(`Đã xoá token của ${result.modifiedCount} tài khoản.`);
  }
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
