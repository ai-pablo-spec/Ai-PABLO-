/* PABLO ask bot. Kept apart from the page, so the page works without it.
   Visitors can ask anything; Claude answers with full ability, and knows the page facts about PABLO.
   Two ways to answer:
   1) Inside claude.ai it uses the built-in Claude connection.
   2) On your own site it calls your Worker at PABLO_BOT.endpoint (see worker.js).
   With neither, it answers only PABLO basics from the page's own text (keyword matching). */
(async function () {
  var cfg = window.PABLO_BOT || {};
  var form = document.getElementById("ask");
  var input = document.getElementById("q");
  var log = document.getElementById("log");
  var fallback = document.getElementById("static-prompt");
  if (!form || !input || !log) return;

  var sample = null;
  try { sample = await (window.claude && window.claude.use ? window.claude.use("sample") : null); } catch (e) { sample = null; }
  var endpoint = typeof cfg.endpoint === "string" ? cfg.endpoint.trim() : "";
  if (fallback) fallback.hidden = true;
  form.hidden = false;

  function pageFacts() {
    var out = [];
    document.querySelectorAll("main section").forEach(function (s) {
      out.push("[" + s.querySelector("h2").textContent.trim() + "]");
      s.querySelectorAll("dt").forEach(function (dt) {
        var dd = dt.nextElementSibling;
        out.push(dt.textContent.trim() + ": " + ((dd && dd.textContent.trim()) || "(not provided)"));
      });
      s.querySelectorAll("li").forEach(function (li) { out.push("- " + (li.textContent.trim() || "(not provided)")); });
      s.querySelectorAll(".q").forEach(function (q) {
        var a = q.nextElementSibling;
        out.push("Q: " + q.textContent.trim());
        out.push("A: " + ((a && a.textContent.trim()) || "(not provided)"));
      });
      s.querySelectorAll("p:not(.q):not(.a)").forEach(function (p) { out.push(p.textContent.trim()); });
    });
    return out.join("\n");
  }

  var history = [];

  function buildPrompt(question, facts) {
    var convo = history.map(function (m) { return (m.role === "user" ? "VISITOR: " : "YOU: ") + m.text; }).join("\n");
    return [
      "You are Claude, the assistant on the website of PABLO, an electronics business.",
      "Visitors can ask you anything, not only about PABLO. Answer every question fully and helpfully, with your full ability.",
      "Use the page facts below whenever the question is about PABLO. If a PABLO fact is marked (not provided) or is missing, say the owner has not added it yet. Never invent PABLO products, prices, contact details, addresses or opening hours.",
      "Reply in the language the visitor wrote in (Arabic or English). Plain text only, no markdown symbols.",
      "",
      "PAGE FACTS:",
      facts,
      "",
      convo ? "CONVERSATION SO FAR:\n" + convo + "\n" : "",
      "VISITOR QUESTION:",
      question
    ].join("\n");
  }

  // Basic mode: no AI, works with no setup. Looks the answer up in the page's own text.
  function localAnswer(q) {
    var t = q.toLowerCase();
    var ar = /[\u0600-\u06FF]/.test(q);
    function has(words) { return words.some(function (w) { return t.indexOf(w) !== -1; }); }
    function dd(key) {
      var r = "";
      document.querySelectorAll("dt").forEach(function (dt) {
        if (dt.textContent.trim() === key) r = ((dt.nextElementSibling && dt.nextElementSibling.textContent) || "").trim();
      });
      return r;
    }
    if (has(["address", "where", "location", "عنوان", "فين", "مكان", "موقع"])) {
      return dd("address") || dd("location") || (ar ? "العنوان لسه ما اتضافش." : "The address hasn't been added yet.");
    }
    if (has(["contact", "email", "phone", "call", "whatsapp", "instagram", "facebook", "tiktok", "تواصل", "رقم", "موبايل", "تليفون", "ايميل", "إيميل", "واتس", "انستجرام", "فيسبوك", "تيك"])) {
      var lines = [];
      ["email", "phone", "whatsapp", "instagram", "facebook", "tiktok"].forEach(function (k) {
        var v = dd(k);
        if (v) lines.push(k + ": " + v);
      });
      return lines.length ? lines.join("\n") : (ar ? "بيانات التواصل لسه ما اتضافتش." : "Contact details haven't been added yet.");
    }
    if (has(["product", "sell", "price", "منتج", "بيع", "سعر", "اجهزة", "أجهزة"])) {
      var items = [];
      document.querySelectorAll("#products li").forEach(function (li) {
        var v = li.textContent.trim();
        if (v) items.push("- " + v);
      });
      return items.length ? items.join("\n") : (ar ? "المنتجات لسه ما اتضافتش." : "The product list hasn't been added yet.");
    }
    if (has(["what", "who", "about", "pablo", "ايه", "إيه", "مين", "عن"])) {
      var p = document.querySelector("#about p");
      return ar ? "PABLO نشاط إلكترونيات." : (p ? p.textContent.trim() : "PABLO is an electronics business.");
    }
    return ar ? "اسأل عن: PABLO إيه، المنتجات، التواصل، أو العنوان." : "Ask about: what PABLO is, products, contact, or address.";
  }

  // ---- Botpress bridge: the embedded chat stays mounted but hidden; this line is the only input. ----
  function walkRoots(root, fn) {
    fn(root);
    if (root.shadowRoot) walkRoots(root.shadowRoot, fn);
    var els = root.querySelectorAll ? root.querySelectorAll("*") : [];
    for (var i = 0; i < els.length; i++) if (els[i].shadowRoot) walkRoots(els[i].shadowRoot, fn);
  }
  function bpFind(selector) {
    var host = document.getElementById("edge-chat");
    var found = null;
    if (!host) return null;
    walkRoots(host, function (r) { if (!found && r.querySelector) found = r.querySelector(selector); });
    return found;
  }
  function bpInput() { return bpFind("textarea, input[type=text], input:not([type]), [contenteditable=true]"); }
  function bpTexts() {
    var host = document.getElementById("edge-chat");
    var counts = {}, order = [];
    if (!host) return { counts: counts, order: order };
    walkRoots(host, function (r) {
      var w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      var n;
      while ((n = w.nextNode())) {
        var t = n.nodeValue.replace(/\s+/g, " ").trim();
        if (!t) continue;
        if (n.parentElement && /^(script|style)$/i.test(n.parentElement.tagName)) continue;
        counts[t] = (counts[t] || 0) + 1;
        order.push(t);
      }
    });
    return { counts: counts, order: order };
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function bpReady(ms) {
    var end = Date.now() + ms;
    while (Date.now() < end) { var i = bpInput(); if (i) return i; await wait(250); }
    return null;
  }
  function bpSend(inp, text) {
    inp.focus();
    if (inp.isContentEditable) {
      document.execCommand("selectAll", false, null);
      document.execCommand("insertText", false, text);
    } else {
      var proto = inp.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(inp, text);
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
    ["keydown", "keypress", "keyup"].forEach(function (type) {
      inp.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, composed: true }));
    });
    return wait(350).then(function () {
      var left = inp.isContentEditable ? inp.textContent : inp.value;
      if (left && left.trim()) {
        var btn = bpFind("button[type=submit], button[aria-label*=send i], button[aria-label*=إرسال], button[class*=send i]");
        if (btn) btn.click();
      }
    });
  }
  async function bpAsk(question, onText) {
    var inp = await bpReady(8000);
    if (!inp) { var e0 = new Error("no botpress"); e0.code = "no_bp"; throw e0; }
    var base = bpTexts().counts;
    var host = document.getElementById("edge-chat");
    var last = Date.now();
    var obs = new MutationObserver(function () { last = Date.now(); });
    walkRoots(host, function (r) { obs.observe(r, { childList: true, subtree: true, characterData: true }); });
    await bpSend(inp, question);
    var seen = {}, started = Date.now(), reply = "";
    while (Date.now() - started < 45000) {
      await wait(400);
      var cur = bpTexts(), used = {}, fresh = [];
      cur.order.forEach(function (t) {
        used[t] = (used[t] || 0) + 1;
        if (used[t] <= (base[t] || 0)) return;
        if (t === question.trim() || /^\d{1,2}:\d{2}(\s?[AaPp][Mm])?$/.test(t)) return;
        // Widget status text is not a reply (Reconnecting…, Typing…, Connecting…).
        if (t.length < 40 && (/(…|\.\.\.)\s*$/.test(t) || /^(re)?connect|^loading|^typing|^sending|^offline|^online|^error|^failed|^retry|^try again/i.test(t))) return;
        fresh.push(t);
      });
      var joined = fresh.join("\n");
      if (joined && joined !== reply) { reply = joined; onText(reply); }
      if (reply && Date.now() - last > 2500) break;
    }
    obs.disconnect();
    if (!reply) { var e1 = new Error("no reply"); e1.code = "no_reply"; throw e1; }
    return reply;
  }

  async function answer(question, onText) {
    var facts = pageFacts();
    if (endpoint) {
      try {
        var wr = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: question, facts: facts, history: history })
        });
        if (wr.status === 429) { var e429 = new Error("http 429"); e429.code = "rate_limited"; throw e429; }
        if (wr.ok) {
          var wd = await wr.json();
          if (wd && wd.text) return String(wd.text);
        }
      } catch (e) { if (e && e.code === "rate_limited") throw e; }
    }
    try { return await bpAsk(question, onText); } catch (e) { if (e && e.code !== "no_bp" && e.code !== "no_reply") throw e; }
    if (sample) {
      var res = await sample(buildPrompt(question, facts), {
        cache: false,
        onText: function (t) { onText(t.text); }
      });
      return res.text;
    }
    if (!endpoint) return localAnswer(question);
    var r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: question, facts: facts, history: history })
    });
    if (!r.ok) {
      var e = new Error("http " + r.status);
      e.code = r.status === 429 ? "rate_limited" : "failed";
      throw e;
    }
    var data = await r.json();
    return String(data.text || "");
  }

  var busy = false;
  form.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var question = input.value.trim();
    if (!question || busy) return;
    busy = true;
    input.value = "";
    input.readOnly = true;

    var ql = document.createElement("p");
    ql.className = "ql";
    ql.textContent = question;
    var ans = document.createElement("p");
    ans.className = "ans";
    ans.textContent = "...";
    log.append(ql, ans);
    form.scrollIntoView({ block: "end" });

    try {
      var ai = !!(sample || endpoint || bpInput());
      var text = await answer(question, function (t) { ans.textContent = t; });
      ans.textContent = text || "No answer came back. Try again.";
      if (ai && text) {
        history.push({ role: "user", text: question }, { role: "assistant", text: text });
        if (history.length > 20) history = history.slice(-20);
      }
    } catch (err) {
      var code = err && err.code;
      var arq = /[\u0600-\u06FF]/.test(question);
      if (code === "not_granted") {
        sample = null;
        ans.textContent = endpoint ? (arq ? "جرّب تسأل تاني." : "Please ask again.") : localAnswer(question);
      } else if (code === "rate_limited") {
        ans.textContent = arq ? "في أسئلة كتير دلوقتي. جرّب تاني بعد دقيقة." : "Too many questions right now. Try again in a minute.";
      } else if (endpoint) {
        ans.textContent = arq ? "الذكاء الاصطناعي مش متاح دلوقتي. جرّب تاني بعد شوية." : "The AI is unavailable right now. Please try again shortly.";
      } else {
        ans.textContent = localAnswer(question);
      }
    } finally {
      busy = false;
      input.readOnly = false;
      if (!form.hidden) input.focus();
      form.scrollIntoView({ block: "end" });
    }
  });
})();
