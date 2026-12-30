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
- داخل إنجليزي ثلاث خانات فقط: «Grammar» و«Real Talk» و«التعبير (Writing)»، وهي فاضية حالياً ما فيها محتوى ولا اختبارات.
- كفايات لغوية: قائمة خمس كفايات بالترتيب: النحوية، الإملائية ومعها تنبيه مهم، القرائية، الرابعة، الخامسة ومعها عناصر التأثير الأربعة واستراتيجيات كشف الكذب والخداع، وكل كفاية تفتح صفحتها بصورها.
- قسم «اختبارات» في آخر الرئيسية يفتح صفحة فيها اختبار فيزياء، اختبار كيمياء، اختبار أحياء، اختبار رياضيات، اختبار كفايات لغوية، وكل اختبار له صفحته الخاصة.
- جدول الاختبارات النهائية: الأربعاء 2026-12-30 كيمياء، الخميس 2026-12-31 فيزياء، الأحد 2027-01-03 رياضيات وكفايات لغوية، الاثنين 2027-01-04 أحياء، الثلاثاء 2027-01-05 إنجليزي، الأربعاء 2027-01-06 إجازة.
- إذا سأل الطالب وين يلقى شيئاً في الموقع، دلّه على الطريق خطوة بخطوة بهذه الهيكلة.`;

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, GET, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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
        raceTimer = setTimeout(() => { race.abort(); reject(providerError(503)); }, 6800);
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
  if (start < 0) {
    // ملخصات بصيغة س/ج بلا فهرس مرقم (الكيمياء): البند رقم n هو
    // سؤال «س:» رقم n بترتيب ظهوره مع جوابه حتى السؤال التالي.
    const parts = String(context || "").split(/\n(?=س:)/);
    const entries = parts.filter((part) => part.trimStart().startsWith("س:"));
    return entries[n - 1] ? entries[n - 1].trim() : "";
  }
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

// ---------- الحسابات الخاصة ومزامنة «اختبار جاهز» ----------
// اسم مستخدم وكلمة مرور فقط، بلا بريد. كلمة المرور لا تُحفظ أبداً:
// يُحفظ hash PBKDF2 بملح عشوائي في D1، والجلسة رمز عشوائي يُحفظ
// hashه فقط. الصورة والوصف والعلامات والملاحظات خاصة بصاحب الحساب.
const AUTH_ITERATIONS = 100000;
const SESSION_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_READY_BYTES = 750000;

function b64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin);
}
function unb64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function passwordHash(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations }, key, 256);
  return new Uint8Array(bits);
}
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
function normalizeUsername(value) {
  const display = String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ");
  return { display, norm: display.toLowerCase() };
}
function validUsername(display) {
  return display.length >= 3 && display.length <= 24 &&
    /^[\p{L}\p{N} _.\-]+$/u.test(display);
}
async function readJson(request, maxBytes = 20000) {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text || "{}");
}
async function rateCheck(env, bucket, limit, windowMs) {
  const now = Date.now();
  const row = await env.ACCOUNTS.prepare(
    "SELECT count, window_start FROM auth_attempts WHERE bucket = ?").bind(bucket).first();
  if (!row || now - row.window_start >= windowMs) return { ok: true, now };
  return { ok: row.count < limit, now };
}
async function rateHit(env, bucket, windowMs) {
  const now = Date.now();
  await env.ACCOUNTS.prepare(
    `INSERT INTO auth_attempts(bucket,count,window_start) VALUES(?,1,?)
     ON CONFLICT(bucket) DO UPDATE SET
       count = CASE WHEN ? - window_start >= ? THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN ? - window_start >= ? THEN ? ELSE window_start END`)
    .bind(bucket, now, now, windowMs, now, windowMs, now).run();
}
function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}
async function createSession(env, userId) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.ACCOUNTS.prepare(
    "INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)")
    .bind(await sha256Hex(token), userId, now + SESSION_MS, now).run();
  return token;
}
async function currentUser(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length > 200) return null;
  const row = await env.ACCOUNTS.prepare(
    `SELECT u.id,u.username,u.bio,u.avatar,s.token_hash,s.expires_at
     FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`)
    .bind(await sha256Hex(token)).first();
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await env.ACCOUNTS.prepare("DELETE FROM sessions WHERE token_hash=?").bind(row.token_hash).run();
    return null;
  }
  return row;
}
function publicUser(row) {
  return { username: row.username, bio: row.bio || "", avatar: row.avatar || "" };
}
function validAvatar(value) {
  if (value === "") return true;
  if (typeof value !== "string" || value.length > 190000) return false;
  const m = value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return false;
  try {
    const head = unb64(m[2].slice(0, 64));
    if (m[1] === "jpeg") return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (m[1] === "png") return head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    return String.fromCharCode(...head.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...head.slice(8, 12)) === "WEBP";
  } catch { return false; }
}
function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}
function cleanReadyData(input) {
  const src = input && typeof input === "object" ? input : {};
  const strokes = {};
  const rawStrokes = src.strokes && typeof src.strokes === "object" ? src.strokes : {};
  for (const [page, list] of Object.entries(rawStrokes)) {
    const p = parseInt(page, 10);
    if (!(p >= 1 && p <= 12) || !Array.isArray(list)) continue;
    strokes[p] = list.slice(0, 500).map((s) => {
      if (!s || typeof s !== "object") return null;
      if (s.tool === "text") {
        return {
          tool: "text", color: String(s.color || "#1d4ed8").slice(0, 16),
          size: Math.min(0.12, Math.max(0.01, Number(s.size) || 0.046)),
          align: "right", text: String(s.text || "").slice(0, 500),
          bx: clamp01(s.bx), by: clamp01(s.by),
          bw: Math.min(1, Math.max(0.03, Number(s.bw) || 0.36)),
          bh: Math.min(1, Math.max(0, Number(s.bh) || 0)),
          manual: !!s.manual,
          maxW: Math.min(1, Math.max(0.03, Number(s.maxW) || 0.34)),
          x: clamp01(s.x), y: clamp01(s.y), rtl: !!s.rtl,
        };
      }
      if (s.tool !== "pen" && s.tool !== "eraser") return null;
      const points = Array.isArray(s.points) ? s.points.slice(0, 2500)
        .filter((pt) => Array.isArray(pt) && pt.length >= 2)
        .map((pt) => [clamp01(pt[0]), clamp01(pt[1])]) : [];
      if (!points.length) return null;
      return {
        tool: s.tool, color: String(s.color || "#1d4ed8").slice(0, 16),
        width: Math.min(0.08, Math.max(0.001, Number(s.width) || 0.0048)), points,
      };
    }).filter(Boolean);
  }
  const cleanPins = (list, withText) => (Array.isArray(list) ? list.slice(0, 300) : [])
    .filter((x) => x && typeof x === "object")
    .map((x) => ({
      id: String(x.id || "").slice(0, 80),
      page: Math.min(12, Math.max(1, parseInt(x.page, 10) || 1)),
      x: clamp01(x.x), y: clamp01(x.y),
      ...(withText ? { text: String(x.text || "").slice(0, 500) } : {}),
      createdAt: Number(x.createdAt) || Date.now(),
      updatedAt: Number(x.updatedAt) || Number(x.createdAt) || Date.now(),
    })).filter((x) => x.id && (!withText || x.text.trim()));
  return {
    version: 1, strokes,
    marks: cleanPins(src.marks, false),
    notes: cleanPins(src.notes, true),
    updatedAt: Date.now(),
  };
}

// مشاركة مجموعة برابط خاص: التوكن عشوائي ويُحفظ مهشّماً فقط،
// والزائر يرى عناصر المجموعة وحدها دون اسم المالك أو صورته أو وصفه.
async function ensureShareTable(env) {
  await env.ACCOUNTS.prepare(
    `CREATE TABLE IF NOT EXISTS list_shares(
       token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL,
       list_id TEXT NOT NULL, created_at INTEGER NOT NULL,
       UNIQUE(user_id,list_id))`).run();
}
function cleanSharedItems(list) {
  const seen = new Set(); const out = [];
  for (const x of (Array.isArray(list) ? list.slice(0, 500) : [])) {
    if (!x || typeof x !== "object") continue;
    const key = String(x.key || "").slice(0, 300);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      kind: ["mistake","saved","markpage"].includes(x.kind) ? x.kind : "saved",
      title: String(x.title || "").slice(0, 600),
      place: String(x.place || "").slice(0, 300),
      subject: String(x.subject || "").slice(0, 80),
      lessonId: /^[a-z0-9][a-z0-9-]{1,79}$/.test(x.lessonId || "") ? x.lessonId : "",
      model: Math.min(9, Math.max(0, parseInt(x.model, 10) || 0)),
      page: Math.min(12, Math.max(0, parseInt(x.page, 10) || 0)),
      answer: String(x.answer || "").slice(0, 600),
      status: "todo",
      at: Number(x.at) || Date.now(),
    });
  }
  return out;
}
async function sharedList(env, token) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token || "")) return null;
  await ensureShareTable(env);
  const row = await env.ACCOUNTS.prepare(
    `SELECT l.name,l.subject,l.items FROM list_shares sh
     JOIN user_lists l ON l.user_id=sh.user_id AND l.id=sh.list_id
     WHERE sh.token_hash=?`).bind(await sha256Hex(token)).first();
  if (!row) return null;
  let items = []; try { items = JSON.parse(row.items); } catch {}
  return { name: row.name, subject: row.subject || "", items: cleanSharedItems(items) };
}

async function handleAuth(request, env, url) {
  if (!env.ACCOUNTS) return json(env, { error: "الحسابات غير متاحة حالياً" }, 503);
  const path = url.pathname;
  try {
    if (path === "/api/auth/register" && request.method === "POST") {
      const body = await readJson(request);
      const ipBucket = "register:" + await sha256Hex(clientIp(request));
      if (!(await rateCheck(env, ipBucket, 12, 60 * 60 * 1000)).ok)
        return json(env, { error: "محاولات كثيرة، حاول بعد شوي" }, 429);
      await rateHit(env, ipBucket, 60 * 60 * 1000);
      const { display, norm } = normalizeUsername(body.username);
      const password = String(body.password || "");
      const confirm = String(body.confirm ?? password);
      if (!validUsername(display))
        return json(env, { error: "اسم المستخدم من ٣ إلى ٢٤ حرفاً أو رقماً" }, 400);
      if (password.length < 6 || password.length > 128)
        return json(env, { error: "كلمة المرور ٦ أحرف على الأقل" }, 400);
      if (password !== confirm)
        return json(env, { error: "كلمتا المرور غير متطابقتين" }, 400);
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await passwordHash(password, salt, AUTH_ITERATIONS);
      const id = crypto.randomUUID();
      try {
        await env.ACCOUNTS.prepare(
          `INSERT INTO users(id,username,username_norm,password_hash,password_salt,iterations,created_at,bio,avatar)
           VALUES(?,?,?,?,?,?,?,?,?)`)
          .bind(id, display, norm, b64(hash), b64(salt), AUTH_ITERATIONS, Date.now(), "", "").run();
      } catch (e) {
        if (String(e && e.message || e).toLowerCase().includes("unique"))
          return json(env, { error: "اسم المستخدم مأخوذ، اختر غيره" }, 409);
        throw e;
      }
      const token = await createSession(env, id);
      return json(env, { token, user: { username: display, bio: "", avatar: "" } }, 201);
    }

    if (path === "/api/auth/login" && request.method === "POST") {
      const body = await readJson(request);
      const { norm } = normalizeUsername(body.username);
      const password = String(body.password || "");
      const ipHash = await sha256Hex(clientIp(request));
      const buckets = [
        ["login-ip:" + ipHash, 40],
        ["login-user:" + ipHash + ":" + await sha256Hex(norm), 10],
      ];
      for (const [bucket, limit] of buckets) {
        if (!(await rateCheck(env, bucket, limit, 15 * 60 * 1000)).ok)
          return json(env, { error: "محاولات كثيرة، حاول بعد شوي" }, 429);
      }
      const row = await env.ACCOUNTS.prepare(
        "SELECT * FROM users WHERE username_norm=?").bind(norm).first();
      const salt = row ? unb64(row.password_salt) : new Uint8Array(16);
      const iterations = row ? row.iterations : AUTH_ITERATIONS;
      const hash = await passwordHash(password.slice(0, 128), salt, iterations);
      const ok = row && password.length <= 128 && equalBytes(hash, unb64(row.password_hash));
      if (!ok) {
        for (const [bucket] of buckets) await rateHit(env, bucket, 15 * 60 * 1000);
        return json(env, { error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, 401);
      }
      const token = await createSession(env, row.id);
      return json(env, { token, user: publicUser(row) });
    }

    const shareMatch = path.match(/^\/api\/share\/([A-Za-z0-9_-]{20,80})$/);
    if (shareMatch && request.method === "GET") {
      const bucket = "share:" + await sha256Hex(clientIp(request));
      if (!(await rateCheck(env, bucket, 120, 60 * 60 * 1000)).ok)
        return json(env, { error: "محاولات كثيرة، حاول بعد شوي" }, 429);
      await rateHit(env, bucket, 60 * 60 * 1000);
      const list = await sharedList(env, shareMatch[1]);
      if (!list) return json(env, { error: "الرابط غير موجود أو أُلغي" }, 404);
      return json(env, { list });
    }

    const user = await currentUser(request, env);
    if (!user) return json(env, { error: "سجّل دخولك أولاً" }, 401);

    const shareCopyMatch = path.match(/^\/api\/share\/([A-Za-z0-9_-]{20,80})\/copy$/);
    if (shareCopyMatch && request.method === "POST") {
      const shared = await sharedList(env, shareCopyMatch[1]);
      if (!shared) return json(env, { error: "الرابط غير موجود أو أُلغي" }, 404);
      await env.ACCOUNTS.prepare(
        `CREATE TABLE IF NOT EXISTS user_lists(
           user_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
           items TEXT NOT NULL, updated_at INTEGER NOT NULL,
           PRIMARY KEY(user_id,id))`).run();
      try { await env.ACCOUNTS.prepare(
        "ALTER TABLE user_lists ADD COLUMN subject TEXT DEFAULT ''").run(); } catch {}
      const count = await env.ACCOUNTS.prepare(
        "SELECT COUNT(*) AS n FROM user_lists WHERE user_id=?").bind(user.id).first();
      if (count && count.n >= 29) return json(env, { error: "وصلت لحد القوائم" }, 400);
      const id = crypto.randomUUID();
      const items = shared.items.map((x) => ({ ...x, status: "todo", at: Date.now() }));
      await env.ACCOUNTS.prepare(
        "INSERT INTO user_lists(user_id,id,name,items,updated_at,subject) VALUES(?,?,?,?,?,?)")
        .bind(user.id, id, shared.name.slice(0, 60), JSON.stringify(items),
          Date.now(), shared.subject.slice(0, 80)).run();
      return json(env, { list: { id, name: shared.name, subject: shared.subject, items } }, 201);
    }

    if (path === "/api/auth/me" && request.method === "GET")
      return json(env, { user: publicUser(user) });

    if (path === "/api/auth/logout" && request.method === "POST") {
      await env.ACCOUNTS.prepare("DELETE FROM sessions WHERE token_hash=?").bind(user.token_hash).run();
      return json(env, { ok: true });
    }

    if (path === "/api/auth/profile" && request.method === "PUT") {
      const body = await readJson(request, 220000);
      const bio = String(body.bio || "").trim().slice(0, 160);
      let avatar = user.avatar || "";
      if (Object.prototype.hasOwnProperty.call(body, "avatar")) {
        if (!validAvatar(body.avatar))
          return json(env, { error: "الصورة غير صالحة أو كبيرة" }, 400);
        avatar = body.avatar;
      }
      await env.ACCOUNTS.prepare("UPDATE users SET bio=?, avatar=? WHERE id=?")
        .bind(bio, avatar, user.id).run();
      return json(env, { user: { username: user.username, bio, avatar } });
    }

    if (path === "/api/auth/account" && request.method === "DELETE") {
      await env.ACCOUNTS.prepare(
        `CREATE TABLE IF NOT EXISTS user_lists(
           user_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
           items TEXT NOT NULL, updated_at INTEGER NOT NULL,
           PRIMARY KEY(user_id,id))`).run();
      await ensureShareTable(env);
      await env.ACCOUNTS.batch([
        env.ACCOUNTS.prepare("DELETE FROM list_shares WHERE user_id=?").bind(user.id),
        env.ACCOUNTS.prepare("DELETE FROM user_lists WHERE user_id=?").bind(user.id),
        env.ACCOUNTS.prepare("DELETE FROM quiz_results WHERE user_id=?").bind(user.id),
        env.ACCOUNTS.prepare("DELETE FROM ready_data WHERE user_id=?").bind(user.id),
        env.ACCOUNTS.prepare("DELETE FROM favorites WHERE user_id=?").bind(user.id),
        env.ACCOUNTS.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id),
        env.ACCOUNTS.prepare("DELETE FROM users WHERE id=?").bind(user.id),
      ]);
      return json(env, { ok: true });
    }

    if (path === "/api/account/favorites" && request.method === "GET") {
      const rows = await env.ACCOUNTS.prepare(
        "SELECT lesson_id,status,created_at FROM favorites WHERE user_id=? ORDER BY created_at DESC")
        .bind(user.id).all();
      const items = (rows.results || []).map((r) => ({
        lessonId: r.lesson_id, status: r.status === "done" ? "done" : "todo",
      }));
      return json(env, { favorites: items.map((i) => i.lessonId), items });
    }
    if (path === "/api/account/favorites" && request.method === "PUT") {
      const body = await readJson(request);
      const lessonId = String(body.lessonId || "").trim();
      if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(lessonId))
        return json(env, { error: "صورة غير موجودة" }, 400);
      const status = body.status === "done" ? "done" : "todo";
      if (body.favorite) {
        const count = await env.ACCOUNTS.prepare(
          "SELECT COUNT(*) AS n FROM favorites WHERE user_id=?").bind(user.id).first();
        if (count && count.n >= 200)
          return json(env, { error: "وصلت لحد الصور المهمة" }, 400);
        await env.ACCOUNTS.prepare(
          `INSERT INTO favorites(user_id,lesson_id,created_at,status) VALUES(?,?,?,?)
           ON CONFLICT(user_id,lesson_id) DO UPDATE SET status=excluded.status`)
          .bind(user.id, lessonId, Date.now(), status).run();
      } else {
        await env.ACCOUNTS.prepare(
          "DELETE FROM favorites WHERE user_id=? AND lesson_id=?").bind(user.id, lessonId).run();
      }
      return json(env, { ok: true, lessonId, favorite: !!body.favorite, status });
    }

    if (path === "/api/account/quiz-results" && request.method === "GET") {
      const rows = await env.ACCOUNTS.prepare(
        "SELECT subject,correct,total,created_at FROM quiz_results WHERE user_id=? ORDER BY created_at DESC LIMIT 20")
        .bind(user.id).all();
      return json(env, { results: rows.results || [] });
    }
    if (path === "/api/account/quiz-results" && request.method === "POST") {
      const body = await readJson(request);
      const subjects = ["كيمياء", "فيزياء", "رياضيات", "أحياء", "الكفايات اللغوية", "إنجليزي"];
      const subject = subjects.includes(body.subject) ? body.subject : "";
      const total = Math.floor(Number(body.total));
      const correct = Math.floor(Number(body.correct));
      if (!subject || !(total >= 1 && total <= 500) || !(correct >= 0 && correct <= total))
        return json(env, { error: "نتيجة غير صالحة" }, 400);
      await env.ACCOUNTS.prepare(
        "INSERT INTO quiz_results(id,user_id,subject,correct,total,created_at) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), user.id, subject, correct, total, Date.now()).run();
      await env.ACCOUNTS.prepare(
        `DELETE FROM quiz_results WHERE user_id=? AND id NOT IN
         (SELECT id FROM quiz_results WHERE user_id=? ORDER BY created_at DESC LIMIT 100)`)
        .bind(user.id, user.id).run();
      return json(env, { ok: true });
    }

    // قوائم الطالب: «المراجعة» ثابتة وقوائم ينشئها باسمها.
    // كل عنصر مفتاحه فريد فلا يتكرر نفس السؤال/المكان في القائمة.
    if (path.startsWith("/api/account/lists")) {
      await env.ACCOUNTS.prepare(
        `CREATE TABLE IF NOT EXISTS user_lists(
           user_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
           items TEXT NOT NULL, updated_at INTEGER NOT NULL,
           PRIMARY KEY(user_id,id))`).run();
      try { await env.ACCOUNTS.prepare(
        "ALTER TABLE user_lists ADD COLUMN subject TEXT DEFAULT ''").run(); } catch {}
      const cleanItems = (list) => {
        const seen = new Set(); const out = [];
        for (const x of (Array.isArray(list) ? list.slice(0, 500) : [])) {
          if (!x || typeof x !== "object") continue;
          const key = String(x.key || "").slice(0, 300);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          out.push({
            key,
            kind: ["mistake","saved","markpage"].includes(x.kind) ? x.kind : "saved",
            title: String(x.title || "").slice(0, 600),
            place: String(x.place || "").slice(0, 300),
            subject: String(x.subject || "").slice(0, 80),
            lessonId: /^[a-z0-9][a-z0-9-]{1,79}$/.test(x.lessonId || "") ? x.lessonId : "",
            model: Math.min(9, Math.max(0, parseInt(x.model, 10) || 0)),
            page: Math.min(12, Math.max(0, parseInt(x.page, 10) || 0)),
            answer: String(x.answer || "").slice(0, 600),
            status: x.status === "done" ? "done" : "todo",
            at: Number(x.at) || Date.now(),
          });
        }
        return out;
      };
      const readLists = async () => {
        const rows = await env.ACCOUNTS.prepare(
          "SELECT id,name,items,updated_at,subject FROM user_lists WHERE user_id=? ORDER BY updated_at DESC")
          .bind(user.id).all();
        const lists = (rows.results || []).map((r) => {
          let items = []; try { items = JSON.parse(r.items); } catch {}
          return { id: r.id, name: r.name, subject: r.subject || '', items: cleanItems(items), updatedAt: r.updated_at };
        });
        if (!lists.some((l) => l.id === "notes"))
          lists.unshift({ id: "notes", name: "ملاحظات", items: [], updatedAt: 0 });
        if (!lists.some((l) => l.id === "review"))
          lists.unshift({ id: "review", name: "المراجعة", items: [], updatedAt: 0 });
        const rank = (l) => l.id === "review" ? 0 : l.id === "notes" ? 1 : 2;
        lists.sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt);
        return lists;
      };
      if (path === "/api/account/lists" && request.method === "GET")
        return json(env, { lists: await readLists() });
      if (path === "/api/account/lists" && request.method === "POST") {
        const body = await readJson(request);
        const name = String(body.name || "").trim().slice(0, 60);
        if (!name) return json(env, { error: "اكتب اسم القائمة" }, 400);
        const lists = await readLists();
        if (lists.length >= 31) return json(env, { error: "وصلت لحد القوائم" }, 400);
        const id = crypto.randomUUID();
        const subject = String(body.subject || "").trim().slice(0, 80);
        await env.ACCOUNTS.prepare(
          "INSERT INTO user_lists(user_id,id,name,items,updated_at,subject) VALUES(?,?,?,?,?,?)")
          .bind(user.id, id, name, "[]", Date.now(), subject).run();
        return json(env, { list: { id, name, subject, items: [] } }, 201);
      }
      const shareOwnerMatch = path.match(/^\/api\/account\/lists\/([A-Za-z0-9-]{1,64})\/share$/);
      if (shareOwnerMatch && (request.method === "POST" || request.method === "DELETE")) {
        await ensureShareTable(env);
        const listId = shareOwnerMatch[1];
        if (request.method === "DELETE") {
          await env.ACCOUNTS.prepare(
            "DELETE FROM list_shares WHERE user_id=? AND list_id=?")
            .bind(user.id, listId).run();
          return json(env, { ok: true, shared: false });
        }
        const lists = await readLists();
        const existing = lists.find((l) => l.id === listId);
        if (!existing) return json(env, { error: "القائمة غير موجودة" }, 404);
        if (!existing.items.length)
          return json(env, { error: "المجموعة فاضية، احفظ فيها شيء أولاً" }, 400);
        // رابط جديد يلغي أي رابط سابق لنفس المجموعة.
        const shareToken = b64url(crypto.getRandomValues(new Uint8Array(32)));
        await env.ACCOUNTS.prepare(
          `INSERT INTO list_shares(token_hash,user_id,list_id,created_at) VALUES(?,?,?,?)
           ON CONFLICT(user_id,list_id) DO UPDATE SET
             token_hash=excluded.token_hash, created_at=excluded.created_at`)
          .bind(await sha256Hex(shareToken), user.id, listId, Date.now()).run();
        return json(env, { ok: true, shared: true, token: shareToken });
      }
      const listMatch = path.match(/^\/api\/account\/lists\/([A-Za-z0-9-]{1,64})$/);
      if (listMatch && request.method === "PUT") {
        const id = listMatch[1];
        const body = await readJson(request, 400000);
        const lists = await readLists();
        const existing = lists.find((l) => l.id === id);
        if (!existing) return json(env, { error: "القائمة غير موجودة" }, 404);
        const name = id === "review" ? "المراجعة" : id === "notes" ? "ملاحظات"
          : (String(body.name || existing.name).trim().slice(0, 60) || existing.name);
        const items = cleanItems(body.items !== undefined ? body.items : existing.items);
        const subject = existing.subject || String(body.subject || "").trim().slice(0, 80);
        await env.ACCOUNTS.prepare(
          `INSERT INTO user_lists(user_id,id,name,items,updated_at,subject) VALUES(?,?,?,?,?,?)
           ON CONFLICT(user_id,id) DO UPDATE SET name=excluded.name,
             items=excluded.items, updated_at=excluded.updated_at, subject=excluded.subject`)
          .bind(user.id, id, name, JSON.stringify(items), Date.now(), subject).run();
        return json(env, { list: { id, name, subject, items } });
      }
      if (listMatch && request.method === "DELETE") {
        if (listMatch[1] === "review" || listMatch[1] === "notes")
          return json(env, { error: "هذه القائمة ما تنحذف" }, 400);
        await ensureShareTable(env);
        await env.ACCOUNTS.batch([
          env.ACCOUNTS.prepare("DELETE FROM list_shares WHERE user_id=? AND list_id=?")
            .bind(user.id, listMatch[1]),
          env.ACCOUNTS.prepare("DELETE FROM user_lists WHERE user_id=? AND id=?")
            .bind(user.id, listMatch[1]),
        ]);
        return json(env, { ok: true });
      }
      return json(env, { error: "غير موجود" }, 404);
    }

    if (path === "/api/account/ready" && request.method === "GET") {
      const rows = await env.ACCOUNTS.prepare(
        "SELECT model,data,updated_at FROM ready_data WHERE user_id=? ORDER BY model")
        .bind(user.id).all();
      const models = {};
      for (const row of rows.results || []) {
        try { models[row.model] = JSON.parse(row.data); } catch {}
      }
      return json(env, { models });
    }

    const readyMatch = path.match(/^\/api\/account\/ready\/(\d{1,2})$/);
    if (readyMatch && request.method === "GET") {
      const model = parseInt(readyMatch[1], 10);
      if (model < 1 || model > 9) return json(env, { error: "نموذج غير موجود" }, 404);
      const row = await env.ACCOUNTS.prepare(
        "SELECT data FROM ready_data WHERE user_id=? AND model=?").bind(user.id, model).first();
      let data = null;
      try { data = row ? JSON.parse(row.data) : null; } catch {}
      return json(env, { model, data });
    }
    if (readyMatch && request.method === "PUT") {
      const model = parseInt(readyMatch[1], 10);
      if (model < 1 || model > 9) return json(env, { error: "نموذج غير موجود" }, 404);
      const body = await readJson(request, MAX_READY_BYTES + 5000);
      const data = cleanReadyData(body.data || body);
      const text = JSON.stringify(data);
      if (text.length > MAX_READY_BYTES)
        return json(env, { error: "حفظ هذا النموذج صار كبيراً، امسح بعض الكتابة" }, 413);
      await env.ACCOUNTS.prepare(
        `INSERT INTO ready_data(user_id,model,data,updated_at) VALUES(?,?,?,?)
         ON CONFLICT(user_id,model) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`)
        .bind(user.id, model, text, data.updatedAt).run();
      return json(env, { ok: true, updatedAt: data.updatedAt });
    }

    return json(env, { error: "غير موجود" }, 404);
  } catch (e) {
    if (e && e.message === "too_large")
      return json(env, { error: "البيانات كبيرة" }, 413);
    return json(env, { error: "ما ضبطت العملية، حاول مرة ثانية" }, 500);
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
    if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/api/account/") || url.pathname.startsWith("/api/share/")) {
      return handleAuth(request, env, url);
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
        // سقف زمني لكل مزود حتى لا يعلّق سؤال الصورة دقيقة كاملة:
        // إن تأخر الأقوى انتقلنا للتالي وأجاب من TXT بدل تعليق الطالب.
        const { text, model, key_slot } = await Promise.race([
          PROVIDERS[name].ask(env, "hard", prompt, maxTokens, AbortSignal.timeout(35000), image),
          new Promise((_, reject) => setTimeout(() => reject(providerError(503)), 36000)),
        ]);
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
