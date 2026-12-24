// worker.js
// The bot on the site asks this worker, and the worker asks Gemini.
// The key stays here as a Cloudflare secret: env.GEMINI_API_KEY
// Nothing in the page or in config.js ever sees it.

// The site, plus localhost for testing
const ALLOWED = [
  'https://ai-pablo-spec.github.io',
  'https://pablo-ai.pages.dev',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

// If Google renames the model, change this one line
const MODEL = 'gemini-helium';
const API_URL =
  'https://generativelanguage.googleapis.com'
  + '/v1beta/models/' + MODEL + ':generateContent';

// What the model is told about itself
const RATE_MSG = 'الحد المجاني خلص، جرب بعد شوية';

const SYSTEM = [
  'You are the assistant on the website of PABLO,',
  'an electronics business.',
  'Answer every question fully and helpfully.',
  'Use the page facts for anything about PABLO.',
  'If a PABLO fact is missing, say the owner has',
  'not added it yet. Never invent products, prices,',
  'contact details, addresses or opening hours.',
  'Reply in the language the visitor used.',
  'Plain text only, no markdown.',
].join(' ');

// Best-effort limit per visitor. It lives in memory, so it resets
// when Cloudflare restarts the Worker.
const PER_MINUTE = 10;
const hits = new Map();
function tooMany(ip) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(ip) || []).filter(function (t) { return now - t < 60000; });
  if (recent.length >= PER_MINUTE) return true;
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

function cors(origin) {
  const allow = ALLOWED.includes(origin)
    ? origin
    : ALLOWED[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: Object.assign(
      { 'Content-Type': 'application/json; charset=utf-8' },
      cors(origin)
    ),
  });
}

// The chat so far, then the new question
function buildContents(history, question) {
  const turns = [];
  const list = Array.isArray(history) ? history.slice(-10) : [];
  for (const m of list) {
    if (!m || typeof m.text !== 'string') continue;
    if (!m.text.trim()) continue;
    turns.push({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text.slice(0, 4000) }],
    });
  }
  // Gemini wants the chat to start with the visitor
  while (turns.length && turns[0].role !== 'user') {
    turns.shift();
  }
  turns.push({ role: 'user', parts: [{ text: question }] });
  return turns;
}

// Pull the reply text out of Gemini's answer
function readText(data) {
  const cand = (data.candidates || [])[0] || {};
  const content = cand.content || {};
  const parts = content.parts || [];
  return parts
    .filter(function (p) { return p.text && !p.thought; })
    .map(function (p) { return p.text; })
    .join('')
    .trim();
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    // The browser asks this before the real request
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: cors(origin),
      });
    }

    // Open the worker address in a browser to check it is alive
    if (request.method === 'GET') {
      return new Response('Worker شغال', {
        status: 200,
        headers: Object.assign(
          { 'Content-Type': 'text/plain; charset=utf-8' },
          cors(origin)
        ),
      });
    }

    if (request.method !== 'POST') {
      return json({ error: 'POST only' }, 405, origin);
    }

    // CORS alone does not stop requests: refuse other origins here
    if (!ALLOWED.includes(origin)) {
      return json({ error: 'مش مسموح' }, 403, origin);
    }

    if (!env || !env.GEMINI_API_KEY) {
      return json({
        error: 'مفتاح جوجل مش متظبط هنا',
      }, 500, origin);
    }

    if (tooMany(request.headers.get('CF-Connecting-IP') || 'unknown')) {
      return json({ error: 'أسئلة كتير، استنى دقيقة' }, 429, origin);
    }

    let body = null;
    try {
      body = await request.json();
    } catch (err) {
      return json({ error: 'الطلب مش JSON' }, 400, origin);
    }

    const question = body && typeof body.question === 'string'
      ? body.question.trim().slice(0, 2000)
      : '';
    if (!question) {
      return json({ error: 'مفيش سؤال' }, 400, origin);
    }

    const facts = typeof body.facts === 'string'
      ? body.facts.slice(0, 6000)
      : '';
    const contents = buildContents(body.history, question);
    const system = facts
      ? SYSTEM + '\n\nPAGE FACTS:\n' + facts
      : SYSTEM;

    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: contents,
        }),
      });

      // Free tier is used up for now
      if (res.status === 429) {
        return json({ error: RATE_MSG }, 429, origin);
      }

      const data = await res.json();

      if (!res.ok) {
        const msg = (data.error && data.error.message)
          || ('خطأ من جوجل: ' + res.status);
        return json({ error: msg }, 502, origin);
      }

      const text = readText(data);
      if (!text) {
        return json({ error: 'الرد رجع فاضي' }, 502, origin);
      }

      return json({ text: text }, 200, origin);
    } catch (err) {
      return json({
        error: 'مش قادر أوصل لجوجل',
      }, 502, origin);
    }
  },
};
