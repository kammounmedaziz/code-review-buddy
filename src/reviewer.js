import axios from "axios";

// Only OpenRouter is supported for now
const PROVIDERS = {
  openrouter: reviewWithOpenRouter
};

export async function reviewDiffWithAI(diff, options = {}) {
  const provider = (process.env.MODEL_PROVIDER || "openrouter").toLowerCase();
  const fn = PROVIDERS[provider];
  if (!fn) throw new Error(`Unsupported MODEL_PROVIDER: ${provider}`);
  return fn(diff, options);
}

/* ---------- OpenRouter Implementation ---------- */
async function reviewWithOpenRouter(diff, { model } = {}) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY not set in env");

  const systemPrompt = `You are a senior software engineer and code reviewer. Return ONLY JSON in this schema:
{
  "issues": [
    {
      "type": "bug|security|performance|style|secret|other",
      "file": "path/to/file",
      "line": 123,
      "title": "Short title",
      "explanation": "Explain why this is an issue",
      "suggestion": "Fix or mitigation"
    }
  ],
  "suggested_commit": "short conventional commit message",
  "score": 0
}`;

  const userPrompt = `Here is the staged git diff. Analyze and return JSON strictly following the schema.
DIFF_START
${diff}
DIFF_END`;

  const payload = {
    model: model || process.env.AI_MODEL || "gpt-4o-mini",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.0,
    max_tokens: parseInt(process.env.MAX_TOKENS || "1200")
  };

  const res = await axios.post(
    "https://openrouter.ai/api/v1/chat/completions",
    payload,
    {
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      timeout: 120000
    }
  );

  const text = res.data.choices?.[0]?.message?.content || "{}";
  try {
    return JSON.parse(text);
  } catch (err) {
    return { raw: text, parse_error: err.message };
  }
}
