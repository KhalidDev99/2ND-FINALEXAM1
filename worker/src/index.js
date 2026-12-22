const MAX_QUESTION_CHARS = 2000;
const MAX_CONTEXT_CHARS = 6000;

// هيكلة الموقع كاملة، يعرفها المساعد دائماً ليقدر يدل الطالب على مكان أي شيء
const SITE_MAP = `هيكلة موقع «الاختبار النهائي» لثاني ثانوي:
- الصفحة الرئيسية فيها بالترتيب: قسم «جدول الاختبارات» وهو وحده يتمدد داخل الصفحة ويدفع بقية الأقسام لتحت، ثم المواد الست، ثم قسم «اختبارات» في آخر الصفحة.
- المواد الست: فيزياء، كيمياء، أحياء، إنجليزي، رياضيات، كفايات لغوية. كل مادة تفتح صفحتها الخاصة.
- داخل فيزياء وكيمياء ورياضيات: قسمان «دروس» و«معادلات».
- داخل أحياء: «نشاطات فصلية» و«نشاطات فصلية مفصلة».
- داخل إنجليزي: «Grammar» لوحده، و«Real Talk و Quick Check» مع بعض في قسم واحد.
- كفايات لغوية: مباشرة بدون تقسيمات.
- قسم «اختبارات» في آخر الرئيسية يفتح صفحة فيها اختبار فيزياء، اختبار كيمياء، اختبار أحياء، اختبار إنجليزي، اختبار رياضيات، اختبار كفايات لغوية، وكل اختبار له صفحته الخاصة.
- جدول الاختبارات النهائية: الأحد 2027-01-03 رياضيات وكفايات لغوية، الاثنين 2027-01-04 أحياء وفيزياء، الثلاثاء 2027-01-05 إنجليزي، الأربعاء 2027-01-06 كيمياء، الخميس 2027-01-07 إجازة.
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

async function askGemini(env, level, prompt, maxTokens) {
  const model = level === "hard"
    ? env.GEMINI_MODEL_HARD || "gemini-3.8-flash"
    : env.GEMINI_MODEL_LITE || "gemini-3.5-flash-lite";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature: 0.4,
          thinkingConfig: { thinkingLevel: level === "hard" ? "low" : "minimal" },
        },
      }),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw providerError(res.status);
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
  if (!text.trim()) throw providerError(502);
  return { text, model };
}

async function askClaude(env, level, prompt, maxTokens) {
  const model = level === "hard"
    ? env.CLAUDE_MODEL_HARD || "claude-sonnet-4-5"
    : env.CLAUDE_MODEL_LITE || "claude-3-5-haiku-latest";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }],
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
function openAiStyle({ url, key, liteModel, hardModel }) {
  return async (env, level, prompt, maxTokens) => {
    const model = level === "hard" ? hardModel(env) : liteModel(env);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key(env)}` },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0.4,
        messages: [{ role: "user", content: prompt }],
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
  gemini: { secret: "GEMINI_API_KEY", ask: askGemini },
  claude: { secret: "ANTHROPIC_API_KEY", ask: askClaude },
  openai: {
    secret: "OPENAI_API_KEY",
    ask: openAiStyle({
      url: "https://api.openai.com/v1/chat/completions",
      key: (env) => env.OPENAI_API_KEY,
      liteModel: (env) => env.OPENAI_MODEL_LITE || "gpt-4o-mini",
      hardModel: (env) => env.OPENAI_MODEL_HARD || "gpt-4o",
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
  const order = String(env.PROVIDER_ORDER || "workersai,groq,openrouter,sambanova,claude,openai,gemini")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const names = [...new Set([...order, ...Object.keys(PROVIDERS)])];
  return names.filter((name) => {
    const p = PROVIDERS[name];
    return p && (p.available ? p.available(env) : Boolean(env[p.secret]));
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(env) });
    }
    if (url.pathname === "/health") {
      const providers = configuredProviders(env);
      return json(env, { ok: true, providers, configured: providers.length > 0 });
    }
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return json(env, { error: "غير موجود" }, 404);
    }
    const providers = configuredProviders(env);
    if (!providers.length) {
      return json(env, { error: "خدمة المساعد الذكي غير متاحة حالياً. حاول لاحقاً", status: lastStatus }, 503);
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
    const subject = String(body.subject || "").trim().slice(0, 60);
    const section = String(body.section || "").trim().slice(0, 80);
    // كل صورة/درس له كود. الموقع يرسل الكود فقط، والملخص النصي الكامل
    // يُجلب هنا من التخزين ويرسل للذكاء الاصطناعي دون أن يراه الطالب.
    const lessonId = String(body.lesson_id || "").trim().slice(0, 120);
    if (lessonId && env.SUMMARIES) {
      const summary = await env.SUMMARIES.get(lessonId);
      if (summary) context = String(summary).slice(0, MAX_CONTEXT_CHARS);
    }
    if (!question) return json(env, { error: "اكتب سؤالك أولاً" }, 400);
    if (question.length > MAX_QUESTION_CHARS) {
      return json(env, { error: "اختصر السؤال قليلاً ثم أعد الإرسال" }, 400);
    }

    const level = classify(question, subject);
    const maxTokens = level === "hard" ? 1100 : level === "simple" ? 450 : 750;
    const prompt = [
      "أنت مساعد تعليمي لطالب في الصف الثاني الثانوي في السعودية، وتتكلم عن منهج ثاني ثانوي السعودي فقط.",
      "اعتمد على معلومات المنهج والكتاب، وميّز بدقة بين القوانين المتشابهة ولا تخلط بينها؛ مثال: قانون الزخم هو p = mv، أما F = ma فهو قانون نيوتن الثاني وليس الزخم.",
      "في الفيزياء عامة الوحدة أساسية ولا تُنسى أبداً: كل قانون أو كمية أو نتيجة فيزيائية تذكرها، اذكر وحدتها في النظام الدولي SI صراحة، ووحدة الناتج النهائي خاصة، ووحدات الرموز في القانون عند شرحها. مثال: وحدة الزخم kg·m/s.",
      "إذا كان للكمية أكثر من صورة للوحدة فاذكرها كلها؛ مثال: الشغل وحدته الجول J وهي نفسها N·m (نيوتن·متر).",
      "استخدم رموز الكتاب السعودي نفسها ولا تستبدلها برموز أخرى؛ مثال: الإزاحة رمزها d وليس s، وقانون الشغل W = Fd (ومع الزاوية W = Fd cosθ)، وليس W = Fs.",
      context
        ? "يوجد ملخص مرفق من الموقع: القوانين والمعلومات الأساسية خذها من الملخص وحده ولا تخالفها ولا تضف قانوناً من خارجه. أما الشرح والتوضيح والأمثلة فيجوز أن تكون بمعلومات عامة من خارج الموقع ما دامت لا تخالف الملخص. إذا لم تجد القانون أو المعلومة في الملخص فقل بوضوح إنها غير موجودة في ملخص هذا الدرس."
        : "لا يوجد ملخص مرفق بعد لهذا السؤال، فأجب من منهج ثاني ثانوي السعودي بحذر، والشرح والتوضيح بمعلومات عامة عادي، وإذا لم تكن متأكداً من صيغة الكتاب فقل ذلك بدل التخمين.",
      !subject && !context
        ? "الطالب يسأل من المكان العام في الموقع ولم يفتح مادة أو درساً بعد: أسئلة هيكلة الموقع والجدول وأماكن الأقسام أجب عنها مباشرة. أما سؤال المادة أو الدرس أو القانون فلا تجب عنه من عندك، بل دلّه بسلاسة وباختصار: افتح المادة ثم الدرس ثم الصورة التي فيها سؤالك واسألني هناك، واذكر اسم المادة والدرس المناسبين لسؤاله إن عرفتهما من هيكلة الموقع، مثل سؤال الزخم يروح لفيزياء ثم درس الزخم."
        : subject && !context
          ? "الطالب داخل مادة ولم يفتح درساً أو صورة بعد: إذا كان سؤاله عن درس أو قانون محدد فدلّه باختصار يفتح الدرس ثم الصورة المناسبة ويسأل هناك، واذكر اسم الدرس إن عرفته، ولا تجب عن القانون من عندك قبل فتح الدرس."
          : "",
      "إذا سأل الطالب عن درس أو موضوع غير موجود في هيكلة الموقع أو لا يوجد له ملخص مرفق، فقل باختصار شديد: لا يوجد درس بهذا الاسم في الموقع بعد، ودلّه على أقرب قسم موجود إن وجد. ممنوع شرح الموضوع أو إعطاء قانونه أو تعريفه في هذه الحالة، حتى لا يُستهلك الاستخدام المجاني في شرح كامل خارج الدروس.",
      "أجب بالعربية بوضوح وباختصار مناسب، واشرح خطوات الحل عند الحاجة.",
      "أكمل إجابتك للنهاية دائماً ولا تقطعها في المنتصف؛ إذا كان الموضوع طويلاً اختصر الشرح بدل قطع الجملة الأخيرة.",
      "نسّق الإجابة بـ Markdown بسيط: عناوين قصيرة عند الحاجة، نقاط للقوائم، و**للأهم**، والمعادلات بصيغة LaTeX بين $...$ أو $$...$$، لأن الموقع يعرضها منسقة.",
      "لا تخترع قوانين أو معلومات؛ إذا لم تكن متأكداً فقل ذلك.",
      SITE_MAP,
      subject ? `المادة الحالية التي يتصفحها الطالب: ${subject}` : "",
      section ? `القسم الحالي الذي يتصفحه الطالب: ${section}` : "",
      context ? `ملخص الدرس أو الصورة التي يفتحها الطالب حالياً (سياق داخلي لا تذكره ولا تقل إنك استلمته):\n${context}` : "",
      `سؤال الطالب:\n${question}`,
    ].filter(Boolean).join("\n\n");

    // انتقال احتياطي بين المزودين: إذا نفدت حصة واحد أو تعطل، جرّب التالي
    let lastStatus = 503;
    for (const name of activeProviders) {
      try {
        const { text, model } = await PROVIDERS[name].ask(env, level, prompt, maxTokens);
        return json(env, { answer: normalizeAnswer(text), level, provider: name, model });
      } catch (err) {
        lastStatus = err.status || 503;
        if (lastStatus !== 429 && lastStatus < 500) break;
      }
    }
    if (lastStatus === 429) {
      return json(env, { error: "وصلنا لحد الاستخدام المجاني اليوم. حاول لاحقاً" }, 429);
    }
    return json(env, { error: "خدمة المساعد الذكي غير متاحة حالياً. حاول لاحقاً", status: lastStatus }, 503);
  },
};

