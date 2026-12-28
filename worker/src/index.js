// وسيط الذكاء الاصطناعي لموقع «الاختبار النهائي»
// المفاتيح تعيش في أسرار Cloudflare Worker فقط، ولا تصل إلى المتصفح أبداً.
//
// مزودون متعددون: كل مزود له محوّل خاص يعرف صيغة طلبه وردّه وتنسيقه.
// المزود يشتغل تلقائياً متى وُجد سرّه، دون تغيير كود الموقع:
//   GEMINI_API_KEY1   -> Gemini (المفتاح الجديد، يُجرّب أولاً)
//   GEMINI_API_KEY    -> Gemini (المفتاح القديم، احتياطي بعده)
//   ANTHROPIC_API_KEY -> Claude
//   OPENAI_API_KEY    -> ChatGPT
//   GROQ_API_KEY      -> Groq
// ترتيب المحاولة يضبطه متغير PROVIDER_ORDER مثل "gemini,groq,claude,openai".
// أسماء النماذج قابلة للضبط بمتغيرات مثل GEMINI_MODEL_LITE وCLAUDE_MODEL_HARD.

const MAX_QUESTION_CHARS = 2000;
const MAX_CONTEXT_CHARS = 6000;

// هيكلة الموقع كاملة، يعرفها المساعد دائماً ليقدر يدل الطالب على مكان أي شيء
const SITE_MAP = `هيكلة موقع «الاختبار النهائي» لثاني ثانوي:
- الصفحة الرئيسية فيها بالترتيب: قسم «جدول الاختبارات» وهو وحده يتمدد داخل الصفحة ويدفع بقية الأقسام لتحت، ثم المواد الست، ثم قسم «اختبارات» في آخر الصفحة.
- المواد الست: فيزياء، كيمياء، أحياء، إنجليزي، رياضيات، كفايات لغوية. كل مادة تفتح صفحتها الخاصة.
- داخل فيزياء وكيمياء ورياضيات: قسمان «دروس» و«معادلات».
- داخل أحياء: عنوان «أحياء» وتحته «نشاطات فصلية» والمحتوى في نفس الصفحة.
- داخل إنجليزي: «Grammar» لوحده، و«Real Talk و Quick Check» مع بعض في قسم واحد.
- كفايات لغوية: قائمة خمس كفايات بالترتيب: النحوية، الإملائية ومعها تنبيه مهم، القرائية، الرابعة، الخامسة ومعها عناصر التأثير الأربعة واستراتيجيات كشف الكذب والخداع، وكل كفاية تفتح صفحتها بصورها.
- قسم «اختبارات» في آخر الرئيسية يفتح صفحة فيها اختبار فيزياء، اختبار كيمياء، اختبار أحياء، اختبار إنجليزي، اختبار رياضيات، اختبار كفايات لغوية، وكل اختبار له صفحته الخاصة.
- جدول الاختبارات النهائية: الأربعاء 2026-12-30 كيمياء، الخميس 2026-12-31 فيزياء، الأحد 2027-01-03 رياضيات وكفايات لغوية، الاثنين 2027-01-04 أحياء، الثلاثاء 2027-01-05 إنجليزي، الأربعاء 2027-01-06 إجازة.
- إذا سأل الطالب وين يلقى شيئاً في الموقع، دلّه على الطريق خطوة بخطوة بهذه الهيكلة.`;

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function json(env, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(env) },
  });
}

// توجيه ذكي لتوفير التوكنز: الأقل استهلاكاً افتراضياً، والأذكى فقط
// لمعادلات ومسائل الفيزياء والرياضيات والحساب والاشتقاق.
function classify(question, subject) {
  const q = question.trim();
  const hardWords = ["اشتق", "برهن", "حل المسألة", "حل مسألة", "خطوة بخطوة", "احسب", "أوجد", "حل المعادلة", "عوّض", "فسّر بالتفصيل", "قارن بين", "حلّل"];
  const simpleWords = ["وين", "أين", "ما قانون", "ما تعريف", "ما معنى", "ما وحدة", "عرّف", "اذكر"];
  const hasNumbers = /[0-9٠-٩]/.test(q);
  const mathSubject = ["فيزياء", "رياضيات"].includes(subject);
  const lawWords = ["قانون", "معادلة", "زخم", "تسارع", "سرعة", "قوة", "طاقة", "شغل", "قدرة", "موجة", "تيار", "جهد", "مقاومة"];
  if (hardWords.some((w) => q.includes(w))) return "hard";
  // أسئلة القوانين والمعادلات تروح للنموذج الأذكى حتى لو قصيرة،
  // عشان ما يخلط بين القوانين المتشابهة
  if (lawWords.some((w) => q.includes(w))) return "hard";
  if (mathSubject && hasNumbers) return "hard";
  if (q.length > 260) return "hard";
  if (q.length < 90 && simpleWords.some((w) => q.includes(w))) return "simple";
  return "medium";
}

// توحيد تنسيق الإجابة مهما كان المزود، حتى يعرضها الموقع بنفس الشكل:
// - إزالة وسوم التفكير الداخلية
// - تحويل محددات المعادلات \(...\) و\[...\] إلى $...$ و$$...$$
// - إزالة أسوار كود تلف الإجابة كلها
function normalizeAnswer(text) {
  let t = String(text || "").trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  t = t.replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => `$$${m.trim()}$$`);
  t = t.replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => `$${m.trim()}$`);
  const fence = t.match(/^```(?:markdown|md)?\n([\s\S]*)\n```$/);
  if (fence) t = fence[1].trim();
  return t;
}

function providerError(status) {
  const err = new Error("provider_error");
  err.status = status;
  return err;
}

// --- محوّلات المزودين: كل واحد يعرف نموذجه الخفيف والذكي وصيغة API ---

// مفاتيح Gemini بالترتيب: الجديد GEMINI_API_KEY1 أولاً، والقديم
// GEMINI_API_KEY احتياطياً إذا فشل الأول (نفدت حصته أو رُفض).
function geminiKeys(env) {
  return [...new Set([env.GEMINI_API_KEY1, env.GEMINI_API_KEY]
    .map((k) => String(k || "").trim()).filter(Boolean))];
}

function withTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function askGemini(env, level, prompt, maxTokens, signal, image) {
  const model = level === "hard"
    ? env.GEMINI_MODEL_HARD || "gemini-3.5-flash-lite"
    : env.GEMINI_MODEL_LITE || "gemini-3.5-flash-lite";
  const keys = geminiKeys(env);
  let lastStatus = 503;
  for (let i = 0; i < keys.length; i++) {
    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          signal: withTimeout(signal, 15000),
          headers: { "Content-Type": "application/json", "x-goog-api-key": keys[i] },
          body: JSON.stringify({
            contents: [{ parts: image ? [{ text: prompt }, { inlineData: { mimeType: image.mime, data: image.base64 } }] : [{ text: prompt }] }],
            generationConfig: {
              maxOutputTokens: maxTokens,
              temperature: 0.4,
              thinkingConfig: { thinkingLevel: "minimal" },
            },
          }),
        }
      );
    } catch {
      lastStatus = 503;
      if (signal?.aborted) break;
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastStatus = res.status;
      continue;
    }
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
    if (!text.trim()) {
      lastStatus = 502;
      continue;
    }
    // key_slot: 1 يعني المفتاح الجديد GEMINI_API_KEY1، و2 يعني القديم
    return { text, model, key_slot: i + 1 };
  }
  throw providerError(lastStatus);
}

async function askClaude(env, level, prompt, maxTokens, signal, image) {
  const model = level === "hard"
    ? env.CLAUDE_MODEL_HARD || "claude-sonnet-4-5"
    : env.CLAUDE_MODEL_LITE || "claude-3-5-haiku-latest";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: withTimeout(signal, 20000),
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content: image ? [{ type: "image", source: { type: "base64", media_type: image.mime, data: image.base64 } }, { type: "text", text: prompt }] : prompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw providerError(res.status);
  const text = (data?.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text || "")
    .join("");
  if (!text.trim()) throw providerError(502);
  return { text, model };
}

// ChatGPT وGroq وأي مزود متوافق مع صيغة OpenAI
function openAiStyle({ url, key, liteModel, hardModel, vision }) {
  return async (env, level, prompt, maxTokens, signal, image) => {
    const model = level === "hard" ? hardModel(env) : liteModel(env);
    const res = await fetch(url, {
      method: "POST",
      signal: withTimeout(signal, 20000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key(env)}` },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0.4,
        messages: [{ role: "user", content: image && vision ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } }] : prompt }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw providerError(res.status);
    const text = data?.choices?.[0]?.message?.content || "";
    if (!text.trim()) throw providerError(502);
    return { text, model };
  };
}

// Cloudflare Workers AI: نماذج Cloudflare نفسها، بدون مفتاح، عبر ربط AI.
// احتياطي أخير بحصة مجانية يومية.
async function askWorkersAI(env, level, prompt, maxTokens) {
  const model = level === "hard"
    ? env.WORKERS_AI_MODEL_HARD || "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    : env.WORKERS_AI_MODEL_LITE || "@cf/meta/llama-3.1-8b-instruct-fast";
  let data;
  try {
    data = await env.AI.run(model, {
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.4,
    });
  } catch {
    throw providerError(503);
  }
  const text = data?.response || data?.choices?.[0]?.message?.content || "";
  if (!String(text).trim()) throw providerError(502);
  return { text, model };
}

const PROVIDERS = {
  gemini: { available: (env) => geminiKeys(env).length > 0, ask: askGemini },
  claude: { secret: "ANTHROPIC_API_KEY", ask: askClaude },
  openai: {
    secret: "OPENAI_API_KEY",
    ask: openAiStyle({
      url: "https://api.openai.com/v1/chat/completions",
      key: (env) => env.OPENAI_API_KEY,
      liteModel: (env) => env.OPENAI_MODEL_LITE || "gpt-4o-mini",
      hardModel: (env) => env.OPENAI_MODEL_HARD || "gpt-4o",
      vision: true,
    }),
  },
  groq: {
    secret: "GROQ_API_KEY",
    ask: openAiStyle({
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: (env) => env.GROQ_API_KEY,
      liteModel: (env) => env.GROQ_MODEL_LITE || "openai/gpt-oss-20b",
      hardModel: (env) => env.GROQ_MODEL_HARD || "openai/gpt-oss-120b",
    }),
  },
  openrouter: {
    secret: "OPENROUTER_API_KEY",
    ask: openAiStyle({
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: (env) => env.OPENROUTER_API_KEY,
      liteModel: (env) => env.OPENROUTER_MODEL_LITE || "google/gemma-4-31b-it:free",
      hardModel: (env) => env.OPENROUTER_MODEL_HARD || "google/gemma-4-31b-it:free",
    }),
  },
  sambanova: {
    secret: "SAMBANOVA_API_KEY",
    ask: openAiStyle({
      url: "https://api.sambanova.ai/v1/chat/completions",
      key: (env) => env.SAMBANOVA_API_KEY,
      liteModel: (env) => env.SAMBANOVA_MODEL_LITE || "gemma-4-31B-it",
      hardModel: (env) => env.SAMBANOVA_MODEL_HARD || "gpt-oss-120b",
    }),
  },
  workersai: { available: (env) => Boolean(env.AI), ask: askWorkersAI },
};

function configuredProviders(env) {
  // الأقوى أولاً ثم الأضعف بطلب خالد 2026-12-28: Claude وChatGPT إن وُجدت
  // مفاتيحهما، ثم Gemini، ثم نماذج 120B عند Groq وSambaNova، ثم Gemma
  // عند OpenRouter، وWorkers AI أخيراً احتياطياً فقط.
  const order = String(env.PROVIDER_ORDER || "claude,openai,gemini,groq,sambanova,openrouter,workersai")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const names = [...new Set([...order, ...Object.keys(PROVIDERS)])];
  return names.filter((name) => {
    const p = PROVIDERS[name];
    return p && (p.available ? p.available(env) : Boolean(env[p.secret]));
  });
}

// --- تصحيح الأسئلة الكتابية بالذكاء الاصطناعي ---
// الموقع يرسل السؤال وإجابة الطالب والإجابة النموذجية وشرحها ومصدرها
// وكود الدرس، وملخص الدرس يُجلب من التخزين هنا كما في المساعد.
// الحكم متساهل: الخطأ البسيط (حرف أو كلمة ناقصة والمعنى واضح) يمشي صح،
// والإجابة المختلفة جوهرياً تُرفض مع تنبيه قصير على الفرق.
// الرد JSON فقط: {"verdict":"correct"|"wrong","note":"رأي قصير"}
// وأي رد لا يُفهم يُعد فشل مزود فيُجرّب التالي، وإذا فشل الكل رجع خطأ
// فيتحول الموقع لعرض الإجابة النموذجية والتقييم الذاتي كما كان.

function parseGrade(text) {
  const t = normalizeAnswer(text);
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let data;
  try {
    data = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const verdict = String(data?.verdict || "").trim().toLowerCase();
  if (verdict !== "correct" && verdict !== "wrong") return null;
  const note = String(data?.note || "").trim().slice(0, 500);
  return { verdict, note };
}

async function handleGradePrepare(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json(env, { error: "طلب غير صالح" }, 400);
  }
  const prep = {
    question: String(body.question || "").trim().slice(0, MAX_QUESTION_CHARS),
    model_answer: String(body.model_answer || "").trim().slice(0, 2000),
    explain: String(body.explain || "").trim().slice(0, 1000),
    subject: String(body.subject || "").trim().slice(0, 60),
    source: String(body.source || "").trim().slice(0, 120),
    lesson_id: String(body.lesson_id || "").trim().slice(0, 120),
    context: "",
  };
  if (!prep.question || !prep.model_answer) {
    return json(env, { error: "طلب تجهيز ناقص" }, 400);
  }
  if (prep.lesson_id && env.SUMMARIES) {
    const summary = await env.SUMMARIES.get(prep.lesson_id).catch(() => null);
    if (summary) prep.context = String(summary).slice(0, 1500);
  }
  if (!env.SUMMARIES) return json(env, { ok: false });
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(JSON.stringify(prep)));
  const prepId = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const put = env.SUMMARIES.put("prep:" + prepId, JSON.stringify(prep),
    { expirationTtl: 900 }).catch(() => null);
  if (ctx?.waitUntil) ctx.waitUntil(put); else await put;
  return json(env, { ok: true, prep_id: prepId });
}

async function handleGrade(request, env) {
  // التصحيح يبدأ بالمزودين الأدق عربياً والأسرع حكماً، والبقية احتياط
  const configured = configuredProviders(env);
  const gradeOrder = String(env.GRADE_PROVIDER_ORDER || "groq,gemini,openrouter,sambanova,claude,openai,workersai")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const providers = [...new Set([...gradeOrder, ...configured])]
    .filter((name) => configured.includes(name));
  if (!providers.length) {
    return json(env, { error: "خدمة التصحيح الذكي غير متاحة حالياً" }, 503);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(env, { error: "طلب غير صالح" }, 400);
  }
  const studentAnswer = String(body.student_answer || "").trim().slice(0, 2000);
  // الجواب المجهّز مسبقاً إن وصل، وإلا حقول الطلب نفسه
  let prep = null;
  const prepId = String(body.prep_id || "").trim().slice(0, 80);
  if (prepId && env.SUMMARIES) {
    const raw = await env.SUMMARIES.get("prep:" + prepId).catch(() => null);
    if (raw) { try { prep = JSON.parse(raw); } catch { prep = null; } }
  }
  const question = String(body.question || prep?.question || "").trim().slice(0, MAX_QUESTION_CHARS);
  const modelAnswer = String(body.model_answer || prep?.model_answer || "").trim().slice(0, 2000);
  const explain = String(body.explain || prep?.explain || "").trim().slice(0, 1000);
  const subject = String(body.subject || prep?.subject || "").trim().slice(0, 60);
  const source = String(body.source || prep?.source || "").trim().slice(0, 120);
  const lessonId = String(body.lesson_id || prep?.lesson_id || "").trim().slice(0, 120);
  if (!question || !studentAnswer || !modelAnswer) {
    return json(env, { error: "طلب تصحيح ناقص" }, 400);
  }
  let context = String(prep?.context || "").slice(0, 1500);
  if (!context && lessonId && env.SUMMARIES) {
    const summary = await env.SUMMARIES.get(lessonId).catch(() => null);
    if (summary) context = String(summary).slice(0, 1500);
  }

  const prompt = [
    "أنت مصحّح كتابي لطالب ثاني ثانوي بالسعودية. قارن إجابة الطالب بالنموذجية في ضوء السؤال وملخص الدرس إن وُجد.",
    "كن متساهلاً: حرف/كلمة ناقصة أو خطأ إملائي أو صياغة مختلفة والمعنى واضح وصحيح = صحيحة. لا تحاسب على التشكيل والهمزات والتاء المربوطة وشكل الأرقام، والصيغة الرقمية/الرياضية المكافئة صحيحة.",
    "خاطئة فقط إذا اختلفت جوهرياً: معلومة تناقض النموذجية، عنصر أساسي ناقص (في «عدّد» كل عنصر مطلوب)، أو قيمة/قانون يغيّر النتيجة. في الفيزياء نسيان الوحدة وحدها يمرّ مع تنبيه، والوحدة الخاطئة خطأ جوهري.",
    "ملاحظتك جملة واحدة قصيرة تخاطب الطالب: إن صحّت قل إنها صحيحة مع أي تنبيه بسيط، وإن أخطأت اذكر الفرق أو الناقص بالضبط. لا تعيد النموذجية ولا تشرح الدرس.",
    "أجب JSON فقط: {\"verdict\":\"correct\",\"note\":\"...\"} أو {\"verdict\":\"wrong\",\"note\":\"...\"}",
    subject ? `المادة: ${subject}` : "",
    context ? `ملخص الدرس (سياق داخلي لا تذكره):\n${context}` : "",
    `السؤال:\n${question}`,
    `الإجابة النموذجية:\n${modelAnswer}`,
    explain ? `شرحها:\n${explain}` : "",
    `إجابة الطالب:\n${studentAnswer}`,
  ].filter(Boolean).join("\n\n");

  // التصحيح سباق سرعة: النماذج الخفيفة وكل المزودين المهيأة يتنافسون،
  // وأول حكم مفهوم يفوز ويُلغى الباقي، والسباق ينتهي قبل مهلة الموقع
  // (٥ ثوانٍ) فيرجع خطأ وتظهر النموذجية بدل تعليق الطالب.
  const forced = String(body.provider || "").trim().toLowerCase();
  const attempt = async (name, signal) => {
    const { text, model, key_slot } =
      await PROVIDERS[name].ask(env, "lite", prompt, 110, signal);
    const grade = parseGrade(text);
    if (!grade) throw providerError(502);
    return { ...grade, provider: name, model, ...(key_slot ? { key_slot } : {}) };
  };
  if (forced && providers.includes(forced)) {
    try {
      return json(env, await attempt(forced, AbortSignal.timeout(20000)));
    } catch (err) {
      return json(env, { error: "خدمة التصحيح الذكي غير متاحة حالياً", status: err.status || 503 }, 503);
    }
  }
  const race = new AbortController();
  let raceTimer;
  try {
    // مهلة خارجية أيضاً، لأن Workers AI لا يقبل إلغاءً وقد يعلّق السباق
    const result = await Promise.race([
      Promise.any(providers.map((name) => attempt(name, race.signal))),
      new Promise((_, reject) => {
        raceTimer = setTimeout(() => { race.abort(); reject(providerError(503)); }, 3800);
      }),
    ]);
    clearTimeout(raceTimer);
    race.abort();
    return json(env, result);
  } catch {
    clearTimeout(raceTimer);
    race.abort();
  }
  return json(env, { error: "خدمة التصحيح الذكي غير متاحة حالياً", status: 503 }, 503);
}


// --- توجيه صارم بالمادة والصفحة المفتوحة ---
// كود الدرس هو المرجع، لا حقل المادة القادم من الموقع: لو اختلفا
// (فتح رياضيات وبقي سياق فيزياء) يُعتمد كود الدرس وحده.
const LESSON_SUBJECTS = [
  ["physics-", "فيزياء"], ["math-", "رياضيات"], ["ahyaa-", "أحياء"],
  ["kifayat-", "كفايات لغوية"], ["chemistry-", "كيمياء"], ["chem-", "كيمياء"], ["english-", "إنجليزي"],
];
function subjectFromLesson(lessonId) {
  const hit = LESSON_SUBJECTS.find(([prefix]) => lessonId.startsWith(prefix));
  return hit ? hit[1] : "";
}
const ORDINALS = { "الأول":1,"الاول":1,"الثاني":2,"الثالث":3,"الرابع":4,"الخامس":5,"السادس":6,"السابع":7,"الثامن":8,"التاسع":9,"العاشر":10,"الحادي عشر":11,"الثاني عشر":12,"الثالث عشر":13,"الرابع عشر":14,"الخامس عشر":15,"السادس عشر":16,"السابع عشر":17,"الثامن عشر":18,"التاسع عشر":19,"العشرون":20 };
// «السؤال الرابع» / «سؤال 4» / «رقم ٤» -> 4، وإلا null
function referencedQuestionNumber(question) {
  const q = question.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  if (!/(السؤال|سؤال|البند|رقم)/.test(q)) return null;
  const digit = q.match(/(?:السؤال|سؤال|البند|رقم)\s*(?:رقم\s*)?(\d{1,2})/);
  if (digit) return Number(digit[1]);
  for (const [word, n] of Object.entries(ORDINALS).sort((a,b)=>b[0].length-a[0].length)) {
    if (q.includes(word)) return n;
  }
  return null;
}
// استخراج بند الفهرس رقم n وحده من ملخص الصفحة، بصيغ الترقيم كلها:
// «1) ...» و«1- ...» و«1. ...» و«[1] ...» مع أسطره التابعة المزاحة.
function extractIndexEntry(context, n) {
  const lines = String(context || "").split("\n");
  const startRe = new RegExp(`^\\s*(?:\\[${n}\\]|${n}\\s*[-).])\\s`);
  const anyRe = /^\s*(?:\[\d{1,2}\]|\d{1,2}\s*[-).])\s/;
  let start = -1;
  for (let i = 0; i < lines.length; i++) if (startRe.test(lines[i])) { start = i; break; }
  if (start < 0) return "";
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (anyRe.test(lines[i]) || /^نص (الملف|الصفحة)/.test(lines[i]) || lines[i].startsWith("المادة:")) { end = i; break; }
  }
  return lines.slice(start, end).join("\n").trim();
}

// صورة الصفحة المفتوحة كاملة للتحليل البصري (بطلب خالد 2026-12-28):
// الموقع يرسل image_url لرابط الصورة الأصلية على نطاق الموقع، أو
// image_base64 مع image_type. تُمرَّر لموديلات الرؤية الأقوى أولاً
// (Claude ثم ChatGPT ثم Gemini)، وإن فشلت كلها أجاب النصي من TXT.
// الرابط مقيد بنطاقات الموقع حتى لا يصير الـWorker وسيط جلب عام.
const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
async function resolveImage(env, body) {
  const b64 = String(body.image_base64 || "").trim();
  const mime = String(body.image_type || "").trim().toLowerCase();
  if (b64 && IMAGE_MIMES.includes(mime) && b64.length <= MAX_IMAGE_BYTES * 1.4) {
    return { base64: b64, mime };
  }
  const raw = String(body.image_url || "").trim();
  if (!raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  const hosts = String(env.IMAGE_HOSTS || "khaliddev99.github.io")
    .split(",").map((h) => h.trim()).filter(Boolean);
  if (u.protocol !== "https:" || !hosts.includes(u.hostname)) return null;
  try {
    const res = await fetch(u.toString(), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_MIMES.includes(type)) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
    let bin = "";
    for (let i = 0; i < buf.length; i += 32768) {
      bin += String.fromCharCode(...buf.subarray(i, i + 32768));
    }
    return { base64: btoa(bin), mime: type };
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(env) });
    }
    if (url.pathname === "/health") {
      const providers = configuredProviders(env);
      return json(env, { ok: true, providers, configured: providers.length > 0, gemini_keys: geminiKeys(env).length });
    }
    if (url.pathname === "/api/grade/prepare" && request.method === "POST") {
      return handleGradePrepare(request, env, ctx);
    }
    if (url.pathname === "/api/grade" && request.method === "POST") {
      return handleGrade(request, env);
    }
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return json(env, { error: "غير موجود" }, 404);
    }
    const providers = configuredProviders(env);
    if (!providers.length) {
      return json(env, { error: "خدمة المساعد الذكي غير متاحة حالياً. حاول لاحقاً" }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json(env, { error: "طلب غير صالح" }, 400);
    }

    const forced = String(body.provider || "").trim().toLowerCase();
    const activeProviders = forced && providers.includes(forced) ? [forced] : providers;
    const question = String(body.question || "").trim();
    let context = String(body.context || "").trim().slice(0, MAX_CONTEXT_CHARS);
    let subject = String(body.subject || "").trim().slice(0, 60);
    const section = String(body.section || "").trim().slice(0, 80);
    // كل صورة/درس له كود. الموقع يرسل الكود فقط، والملخص النصي الكامل
    // يُجلب هنا من التخزين ويرسل للذكاء الاصطناعي دون أن يراه الطالب.
    const lessonId = String(body.lesson_id || "").trim().slice(0, 120);
    if (lessonId && env.SUMMARIES) {
      const summary = await env.SUMMARIES.get(lessonId);
      if (summary) context = String(summary).slice(0, MAX_CONTEXT_CHARS);
      else context = ""; // كود درس بلا ملخص: لا نثق بسياق قادم من المتصفح
    }
    // المادة من كود الدرس وحده؛ حقل المادة لا يغيّرها أبداً
    const lessonSubject = subjectFromLesson(lessonId);
    if (lessonSubject) subject = lessonSubject;
    if (!question) return json(env, { error: "اكتب سؤالك أولاً" }, 400);
    if (question.length > MAX_QUESTION_CHARS) {
      return json(env, { error: "اختصر السؤال قليلاً ثم أعد الإرسال" }, 400);
    }

    // سؤال برقمه: يُستخرج بنده وحده من فهرس الصفحة المفتوحة ويُرسل
    // وحده للنموذج، فلا مجال لخلط مادة أو قانون من درس آخر.
    const qNumber = referencedQuestionNumber(question);
    let numberedEntry = "";
    if (qNumber !== null) {
      if (!lessonId || !context) {
        return json(env, { answer: "افتح صفحة الدرس أو الصورة اللي فيها السؤال أولاً، ثم اسألني برقمه وأجاوبك عنه مباشرة.", level: "simple", provider: "routing" });
      }
      numberedEntry = extractIndexEntry(context, qNumber);
      if (!numberedEntry) {
        return json(env, { answer: `ما لقيت سؤالاً برقم ${qNumber} في هذه الصفحة. تأكد من الرقم أو افتح الصفحة الصحيحة.`, level: "simple", provider: "routing" });
      }
      context = numberedEntry;
    }

    const image = await resolveImage(env, body);
    const level = classify(question, subject);
    const maxTokens = level === "hard" ? 700 : level === "simple" ? 250 : 400;
    const prompt = [
      "أنت مساعد تعليمي لطالب في الصف الثاني الثانوي في السعودية، وتتكلم عن منهج ثاني ثانوي السعودي فقط.",
      "التزم بالمادة والصفحة المفتوحة فقط التزاماً تاماً: لا تذكر قانوناً أو معلومة من مادة أخرى مهما تشابهت، ولا تستبدل سؤال الصفحة بسؤال تتوقعه. إذا تعارض سؤال الطالب مع مادة الصفحة المفتوحة فأجب من الصفحة المفتوحة ونبّهه باختصار.",
      subject === "فيزياء" ? "في الفيزياء الوحدة أساسية: اذكر وحدة SI لكل قانون وكمية ونتيجة، واستخدم رموز الكتاب السعودي كما هي في الملخص." : "",
      context
        ? "يوجد ملخص مرفق من الموقع: القوانين والمعلومات الأساسية خذها من الملخص وحده ولا تخالفها ولا تضف قانوناً من خارجه. أما الشرح والتوضيح والأمثلة فيجوز أن تكون بمعلومات عامة من خارج الموقع ما دامت لا تخالف الملخص. إذا لم تجد القانون أو المعلومة في الملخص فقل بوضوح إنها غير موجودة في ملخص هذا الدرس."
        : "لا يوجد ملخص مرفق بعد لهذا السؤال، فأجب من منهج ثاني ثانوي السعودي بحذر، والشرح والتوضيح بمعلومات عامة عادي، وإذا لم تكن متأكداً من صيغة الكتاب فقل ذلك بدل التخمين.",
      !subject && !context
        ? "الطالب يسأل من المكان العام في الموقع ولم يفتح مادة أو درساً بعد: أسئلة هيكلة الموقع والجدول وأماكن الأقسام أجب عنها مباشرة. أما سؤال المادة أو الدرس أو القانون فلا تجب عنه من عندك، بل دلّه بسلاسة وباختصار: افتح المادة ثم الدرس ثم الصورة التي فيها سؤالك واسألني هناك، واذكر اسم المادة والدرس المناسبين لسؤاله إن عرفتهما من هيكلة الموقع، مثل سؤال الزخم يروح لفيزياء ثم درس الزخم."
        : subject && !context
          ? "الطالب داخل مادة ولم يفتح درساً أو صورة بعد: إذا كان سؤاله عن درس أو قانون محدد فدلّه باختصار يفتح الدرس ثم الصورة المناسبة ويسأل هناك، واذكر اسم الدرس إن عرفته، ولا تجب عن القانون من عندك قبل فتح الدرس."
          : "",
      "إذا سأل الطالب عن درس أو موضوع غير موجود في هيكلة الموقع أو لا يوجد له ملخص مرفق، فقل باختصار شديد: لا يوجد درس بهذا الاسم في الموقع بعد، ودلّه على أقرب قسم موجود إن وجد. ممنوع شرح الموضوع أو إعطاء قانونه أو تعريفه في هذه الحالة، حتى لا يُستهلك الاستخدام المجاني في شرح كامل خارج الدروس.",
      numberedEntry
        ? `الطالب يسأل عن السؤال رقم ${qNumber} في الصفحة المفتوحة (${subject}). النص المرفق أدناه هو بند هذا السؤال وحده من فهرس الصفحة، بنوعه وخياراته وإجابته. أجب عن هذا البند وحده: اذكر نص السؤال وإجابته كما في البند، واشرح باختصار إن لزم. ممنوع ذكر أي قانون أو سؤال آخر غير موجود في هذا البند.`
        : "ملخص الصفحة المرفق فهرس أسئلتها مرقمة بالترتيب الشامل في الصورة مع نوع كل سؤال وخياراته وإجابته. أجب منه وحده ولا تخرج لمادة أو درس آخر.",
      "جوابك من منهج ثاني ثانوي السعودي ومن ملخص الدرس فقط، مختصراً بقدر السؤال، دون تفصيل خارج المنهج أو معلومات جامعية أو متقدمة.",
      "في ملخص الدرس سطر «نوع السؤال» يبين نوع أسئلة الصورة (صح وخطأ، اختيارات، أكمل، أعرب، علل، استدل...). افهم منه صيغة الإجابة المطلوبة: في صح وخطأ قل صح أو خطأ أولاً ثم التعليل المختصر، وفي الاختيارات اذكر الخيار الصحيح أولاً، وفي أكمل اذكر الكلمة الناقصة، وفي الإعراب اذكر الإعراب مباشرة، وهكذا بحسب النوع.",
      "أجب بالعربية جواباً مختصراً مباشراً: ابدأ بالجواب نفسه في سطر أو سطرين، ثم شرح قصير عند الحاجة فقط. لا عناوين كبيرة ولا مقدمات ولا تكرار ولا إطالة تملّ الطالب؛ الهدف جواب يكفي ويفهم بسرعة. في المسائل اذكر القانون والتعويض والنتيجة ووحدتها باختصار. ولا تقطع الجملة الأخيرة: اختصر الشرح بدل القطع. وإذا كان الجواب في الملخص المرفق فالتزم به حرفياً ولا تضف تعليلاً من عندك قد يناقضه.",
      "أكمل إجابتك للنهاية دائماً ولا تقطعها في المنتصف؛ إذا كان الموضوع طويلاً اختصر الشرح بدل قطع الجملة الأخيرة.",
      "نسّق الإجابة بـ Markdown بسيط: عناوين قصيرة عند الحاجة، نقاط للقوائم، و**للأهم**، والمعادلات بصيغة LaTeX بين $...$ أو $$...$$، لأن الموقع يعرضها منسقة.",
      "الكسور والقسمة اكتبها دائماً بالشكل الواضح حق الكتاب: كسر مرسوم بسط فوق مقام بصيغة LaTeX مثل $\\frac{a}{b}$، لا بعلامة قسمة خطية وحدها، حتى يراها الطالب كما في الكتاب.",
      "لا تخترع قوانين أو معلومات؛ إذا لم تكن متأكداً فقل ذلك.",
      context ? "" : SITE_MAP,
      subject ? `المادة الحالية التي يتصفحها الطالب: ${subject}` : "",
      section ? `القسم الحالي الذي يتصفحه الطالب: ${section}` : "",
      image ? "مرفقة صورة الصفحة المفتوحة كاملة: حلّلها بصرياً واقرأ أسئلتها وأجوبتها ورسومها منها مباشرة، وفهرس TXT المرفق مرجعك لترقيم الأسئلة وإجاباتها المعتمدة عند التعارض." : "",
      context ? `ملخص الدرس أو الصورة التي يفتحها الطالب حالياً (سياق داخلي لا تذكره ولا تقل إنك استلمته):\n${context}` : "",
      `سؤال الطالب:\n${question}`,
    ].filter(Boolean).join("\n\n");

    // انتقال احتياطي بين المزودين من الأقوى للأضعف: دائماً النموذج الأقوى
    // عند كل مزود (hard) مهما كان مستوى السؤال، والمستوى يضبط طول الجواب
    // فقط. أي فشل عند مزود (حصة أو عطل أو رفض) ينقل للتالي ولا يوقف الكل.
    let lastStatus = 503;
    for (const name of activeProviders) {
      try {
        const { text, model, key_slot } = await PROVIDERS[name].ask(env, "hard", prompt, maxTokens, undefined, image);
        return json(env, { answer: normalizeAnswer(text), level, provider: name, model, ...(key_slot ? { key_slot } : {}) });
      } catch (err) {
        lastStatus = err.status || 503;
      }
    }
    if (lastStatus === 429) {
      return json(env, { error: "وصلنا لحد الاستخدام المجاني اليوم. حاول لاحقاً" }, 429);
    }
    return json(env, { error: "خدمة المساعد الذكي غير متاحة حالياً. حاول لاحقاً", status: lastStatus }, 503);
  },
};
