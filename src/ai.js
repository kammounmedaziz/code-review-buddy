import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
});

export async function generateCommitMessage(diff) {
  try {
    const prompt = `
You are an AI assistant that writes clean, professional Git commit messages.

Rules:
- Summarize the change in max 1 sentence.
- Do NOT include extra explanation.
- Do NOT use markdown.
- No quotes, no code blocks.
- Start with a verb (Fix, Add, Improve, Refactor, Update, Remove, etc).

Here is the diff:
${diff}
`;

    const completion = await client.chat.completions.create({
      model: process.env.AI_MODEL || "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 80,
      temperature: 0.3,
    });

    let message = completion.choices[0].message.content.trim();

    // Clean unwanted formatting
    message = message.replace(/^"|"$/g, ""); // remove quotes if added
    message = message.replace(/`/g, "");     // remove code ticks

    return message;
  } catch (error) {
    console.error("AI commit message error:", error.message);
    process.exit(1);
  }
}
