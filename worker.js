// Cloudflare Worker for the PABLO ask bot (free plan is enough).
// Keeps your Anthropic API key out of the page.
// In Cloudflare: Settings > Variables and Secrets, add
//   ANTHROPIC_API_KEY  (as a Secret)
//   ALLOW_ORIGIN       https://ai-pablo-spec.github.io

const SYSTEM =
  "You are the assistant on the page of PABLO, an electronics business. " +
  "Answer the visitor's question using only the page facts you are given. " +
  "If a fact is marked (not provided) or is missing, say the owner has not added it yet. " +
  "Never invent products, prices, contact details, addresses or opening hours. " +
  "Reply in the language the visitor wrote in (Arabic or English). Keep it short, plain text, no markdown.";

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
    const question = String(data.question || "").slice(0, 300);
    const facts = String(data.facts || "").slice(0, 6000);
    if (!question) return reply(400);

    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: env.MODEL || "claude-sonnet-5-5",
          max_tokens: 400,
          system: SYSTEM,
          messages: [{ role: "user", content: "PAGE FACTS:\n" + facts + "\n\nVISITOR QUESTION:\n" + question }]
        })
      });
      const out = await r.json();
      const text = (out.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      return reply(200, { text });
    } catch (e) {
      return reply(500);
    }
  }
};
