# پرونده محرمانه | CASE-001-REMAKE

نسخه بازطراحی‌شده بازی آنلاین معمایی «قتل در عمارت آریا».

## معماری
- رابط کاربری: HTML، CSS و JavaScript
- سرور پایدار: Cloudflare Workers + Durable Objects
- میزبانی رابط: GitHub Pages یا Cloudflare Pages

هر اتاق روی سرور مستقل نگهداری می‌شود. ادمین فقط از پنل مدیریت وارد می‌شود و بازیکن محسوب نمی‌شود؛ بسته‌شدن مرورگر ادمین نباید اتاق را متوقف کند.

## فایل‌های اصلی
- `backend/worker.js`: API سرور، ورود امن مدیر، مدیریت اتاق‌ها و رأی‌گیری
- `wrangler.toml`: پیکربندی Worker و Durable Object
- `js/config.js`: آدرس عمومی API
- `js/app.js`: رابط بازیکنان متصل به API
- `js/admin.js`: پنل مدیریت متصل به API

## استقرار با یک کلیک
[شروع استقرار در Cloudflare]( https://deploy.workers.cloudflare.com/?url=https://github.com/masih23kk-max/CASE-001-REMAKE )

## راه‌اندازی سرور
1. Worker را در Cloudflare مستقر کنید.
2. در Secrets مربوط به Worker دو مقدار تنظیم کنید: `ADMIN_PASSWORD` (رمز ورود پنل مدیر) و `TOKEN_SECRET` (یک مقدار تصادفی طولانی برای امضای نشست مدیر).
3. پیکربندی Durable Object و migration موجود در `wrangler.toml` را اعمال کنید.
4. آدرس Worker را در `js/config.js` جایگزین `https://YOUR-WORKER.workers.dev` کنید.

**مهم:** هیچ‌یک از دو مقدار محرمانه را داخل GitHub یا فایل‌های مرورگر قرار ندهید.

## وضعیت
رابط بازیکن و پنل مدیر به API جدید متصل شده‌اند و کد اولیه سرور نیز اضافه شده است. هنوز Worker مستقر و تست واقعی چنددستگاهی انجام نشده؛ بنابراین بازی هنوز آماده استفاده عمومی نیست. هیچ سرویس پولی یا ارتقای پلن بدون تأیید صریح کاربر فعال نمی‌شود.
