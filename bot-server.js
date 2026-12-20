// Optional server for the PABLO ask bot (only needed on your own site).
// Keeps your Anthropic API key on the server, never in the page.
//
// Run:  ANTHROPIC_API_KEY=your-key ALLOW_ORIGIN=https://your-site.com node bot-server.js
// Then set  window.PABLO_BOT = { endpoint: "https://your-server.com/ask" }  in index.html.
// Needs Node 18 or newer.

const http = require("http");

const KEY = process.env.ANTHROPIC_API_KEY;
const ORIGIN = process.env.ALLOW_ORIGIN || "*"; // set this to your site's address
const PORT = process.env.PORT || 8787;
const MODEL = process.env.MODEL || "claude-sonnet-5-5";

const SYSTEM =
  "You are the assistant on the page of PABLO, an electronics business. " +
  "Answer the visitor's question using only the page facts you are given. " +
  "If a fact is marked (not provided) or is missing, say the owner has not added it yet. " +
  "Never invent products, prices, contact details, addresses or opening hours. " +
  "Reply in the language the visitor wrote in (Arabic or English). Keep it short, plain text, no markdown.";

const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10; // 10 questions per minute per visitor
}

http
  .createServer((req, res) => {
    const cors = {
      "Access-Control-Allow-Origin": ORIGIN,
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    if (req.method !== "POST") { res.writeHead(405, cors); return res.end(); }
    if (!KEY) { res.writeHead(500, cors); return res.end(); }
    if (limited(req.socket.remoteAddress)) { res.writeHead(429, cors); return res.end(); }

    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 20000) req.destroy();
    });
    req.on("end", async () => {
      try {
        const data = JSON.parse(body);
        const question = String(data.question || "").slice(0, 300);
        const facts = String(data.facts || "").slice(0, 6000);
        if (!question) { res.writeHead(400, cors); return res.end(); }

        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": KEY,
            "anthropic-version": "2023-06-01"
          },
          body: JSON.stringify({
            model: MODEL,
            max_tokens: 400,
            system: SYSTEM,
            messages: [{ role: "user", content: "PAGE FACTS:\n" + facts + "\n\nVISITOR QUESTION:\n" + question }]
          })
        });
        const out = await r.json();
        const text = (out.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
        res.writeHead(200, { ...cors, "Content-Type": "application/json" });
        res.end(JSON.stringify({ text }));
      } catch (e) {
        res.writeHead(500, cors);
        res.end();
      }
    });
  })
  .listen(PORT, () => console.log("PABLO bot server on port " + PORT));
