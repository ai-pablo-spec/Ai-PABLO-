// Cloudflare Worker for the PABLO ask bot (free plan is enough).
// Keeps your Anthropic API key out of the page.
// In Cloudflare: Settings > Variables and Secrets, add
//   ANTHROPIC_API_KEY  (as a Secret)
//   ALLOW_ORIGIN       https://ai-pablo-spec.github.io
// Optional:
//   MODEL              model name (default: claude-opus-5-5, the strongest general one)

const SYSTEM =
  "You are Claude, the assistant on the website of PABLO, an electronics business. " +
  "Visitors can ask you anything, not only about PABLO. Answer every question fully and helpfully, " +
  "with your full ability: explain, write, code, calculate, translate, compare, advise. " +
  "Reply in the language the visitor writes in (Arabic, including Egyptian dialect, or English). " +
  "You are given PAGE FACTS about PABLO below. Use them whenever the question is about PABLO. " +
  "If a PABLO fact is marked (not provided) or is missing, say the owner has not added it yet, " +
  "and never invent PABLO products, prices, contact details, addresses or opening hours. " +
  "For everything else, answer from your own knowledge. " +
  "The page shows raw text, so write plain text only: no markdown symbols such as #, ** or backticks. " +
  "Use as much length as the question needs.";

const MAX_HISTORY = 10;      // past messages kept per request
const MAX_QUESTION = 2000;   // characters per visitor message
const MAX_FACTS = 6000;

export default {
  async fetch(request, env) {
    const allow = env.ALLOW_ORIGIN || "*";
    const cors = {
      "Access-Control-Allow-Origin": allow,
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    };
    const reply = (status, body) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: body === undefined ? cors : { ...cors, "Content-Type": "application/json" }
      });

    if (request.method === "OPTIONS") return reply(204);
    if (request.method !== "POST") return reply(405);
    if (env.ALLOW_ORIGIN && request.headers.get("Origin") !== env.ALLOW_ORIGIN) return reply(403);
    if (!env.ANTHROPIC_API_KEY) return reply(500);

    let data;
    try { data = await request.json(); } catch (e) { return reply(400); }
    const question = String(data.question || "").slice(0, MAX_QUESTION);
    const facts = String(data.facts || "").slice(0, MAX_FACTS);
    if (!question) return reply(400);

    // Rebuild the conversation: alternating user/assistant turns, starting with a user turn.
    const turns = [];
    const past = Array.isArray(data.history) ? data.history.slice(-MAX_HISTORY) : [];
    for (const m of past) {
      const role = m && m.role === "assistant" ? "assistant" : m && m.role === "user" ? "user" : null;
      const content = m ? String(m.text || "").slice(0, MAX_QUESTION * 2) : "";
      if (!role || !content) continue;
      if (turns.length && turns[turns.length - 1].role === role) turns.pop();
      turns.push({ role, content });
    }
    while (turns.length && turns[0].role !== "user") turns.shift();
    if (turns.length && turns[turns.length - 1].role === "user") turns.pop();
    turns.push({ role: "user", content: question });

    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: env.MODEL || "claude-opus-5-5",
          max_tokens: 2000,
          system: SYSTEM + "\n\nPAGE FACTS:\n" + facts,
          messages: turns
        })
      });
      if (!r.ok) return reply(r.status === 429 ? 429 : 502);
      const out = await r.json();
      const text = (out.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      return reply(200, { text });
    } catch (e) {
      return reply(500);
    }
  }
};
