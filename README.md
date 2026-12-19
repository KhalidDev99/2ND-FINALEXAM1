# 2ND-FINALEXAM1

هيكل المستودع فقط. كود الموقع والذكاء الاصطناعي يُدار من التطبيق (جعفر).

- `site/` — كود الموقع
- `worker/` — كود Cloudflare Worker (`final-exam-ai`) وإعداداته في `worker/wrangler.toml`

## حالة الربط

- جُلب كود الـ Worker المنشور حالياً من Cloudflare في 19 ديسمبر 2026
  ووُضع كما هو في `worker/src/index.js`، واجتاز فحص الصياغة، ولا يحتوي
  مفتاحاً مكتوباً في الكود (يقرأ `GEMINI_API_KEY` من بيئة Cloudflare).
- رؤية المستودع بحسب قرار خالد: خاص أثناء رفع الملفات، ثم عام بعد
  رفعها لنشر GitHub Pages. قبل جعله عاماً يجب فحص كل الملفات والتأكد
  أن لا أسرار فيها، لأن كود `site/` و`worker/` سيصبح مكشوفاً.
- جُهّز `.github/workflows/pages.yml` لنشر مجلد `site/` على GitHub Pages
  عبر GitHub Actions عند الدفع إلى `main`، ويحتاج تفعيل Pages بمصدر
  GitHub Actions في إعدادات المستودع.
- إعدادات Workers Builds المطلوبة:
  - Root directory: `worker`
  - Deploy command: `npx wrangler deploy`
  - Build watch paths: `worker/**`
  - الفرع: الرئيسي (`main`)
- بعد أول نشر: التحقق من
  `GET https://final-exam-ai.oojigamer763.workers.dev/health`

## الأسرار

المفاتيح (مثل `GEMINI_API_KEY`) أسرار في Cloudflare فقط، ولا تدخل
المستودع أبداً. ملفات `.dev.vars` و`.env*` مستبعدة في `.gitignore`.
