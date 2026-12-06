/* OpenRouter client (browser). Sends ONLY the PNG + question text.
   Raw, unmodified API responses are kept for export before scoring. */
(function () {
  const PG = (window.PG = window.PG || {});
  const BASE = "https://openrouter.ai/api/v1";
  const TRANSIENT = new Set([408, 409, 429, 500, 502, 503, 504]);
  const SYSTEM = 'You are answering a question about the attached image. Use only what is visible. Reply with a single JSON object and nothing else, in the form {"answer": <value>}. No explanations, no markdown.';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function testKey(key) {
    const r = await fetch(BASE + "/auth/key", { headers: { Authorization: "Bearer " + key } });
    if (!r.ok) throw new Error(r.status === 401 ? "Key rejected (401)" : "HTTP " + r.status);
    return (await r.json()).data || {};
  }

  // Public catalog (no key needed): which slugs exist and accept image input?
  async function models() {
    const r = await fetch(BASE + "/models"); if (!r.ok) throw new Error("HTTP " + r.status);
    const list = (await r.json()).data || [], out = {};
    for (const m of list) out[m.id] = { vision: (m.architecture?.input_modalities || []).includes("image"), free: Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0 };
    return out;
  }

  // Up to 3 attempts, backoff 1s then 2s, on 429/transient/network errors.
  async function ask(args) {
    const t0 = performance.now(), r = await askInner(args);
    r.ms = Math.round(performance.now() - t0); return r;
  }
  async function askInner({ key, model, dataUrl, question, signal, baseDelay = 1000 }) {
    const body = { model, temperature: 0, max_tokens: 1500, messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: [{ type: "text", text: question }, { type: "image_url", image_url: { url: dataUrl } }] }] };
    // Reasoning models spend tokens thinking; keep it short so the JSON answer is not cut off.
    if (/^openai\/(gpt-5|o\d)/.test(model)) body.reasoning = { effort: "low" };
    let lastErr = "unknown";
    for (let attempt = 1; attempt <= 3; attempt++) {
      let transient = false;
      try {
        const res = await fetch(BASE + "/chat/completions", { method: "POST", signal, headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const raw = await res.json().catch(() => null);
        if (res.ok && raw && !raw.error && raw.choices?.[0]) return { status: "OK", raw, text: raw.choices[0].message?.content ?? "", attempts: attempt };
        const code = res.ok ? raw?.error?.code : res.status;
        lastErr = `HTTP ${res.status}${raw?.error?.message ? ": " + raw.error.message : ""}`;
        transient = TRANSIENT.has(Number(code));
        if (!transient) return { status: "API_ERROR", raw, text: null, error: lastErr, attempts: attempt };
      } catch (e) {
        if (e.name === "AbortError") throw e;
        lastErr = "network error"; transient = true;
      }
      if (attempt < 3) await sleep(baseDelay * 2 ** (attempt - 1) + Math.random() * 250);
    }
    return { status: "API_ERROR", raw: null, text: null, error: lastErr, attempts: 3 };
  }

  const norm = (v) => { if (typeof v === "boolean") return String(v); const s = String(v).trim().toLowerCase(); const n = Number(s); if (s !== "" && !isNaN(n)) return String(n); return s.replace(/^[`"'\s-]+|[`"'\s]+$/g, ""); };
  function parse(text) {
    if (!text) return { ok: false };
    const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    try { const j = JSON.parse(t); return "answer" in j ? { ok: true, value: j.answer } : { ok: false }; } catch { return { ok: false }; }
  }
  const score = (reference, text) => { const p = parse(text); return { parsed: p.ok ? p.value : null, correct: p.ok && norm(p.value) === norm(reference) }; };

  // Baselines: no network, no key, never see the real image. They only use the answer statistics of each question type.
  function baselines(instances, seed) {
    const out = [], byCat = {}; instances.forEach((i) => (byCat[i.category] ??= []).push(i));
    const space = {}, prior = {};
    for (const [cat, list] of Object.entries(byCat)) {
      const cnt = new Map(); list.forEach((i) => cnt.set(String(i.reference_answer), (cnt.get(String(i.reference_answer)) || 0) + 1));
      space[cat] = list.map((i) => i.reference_answer).filter((v, k, a) => a.findIndex((x) => String(x) === String(v)) === k);
      prior[cat] = list.find((i) => String(i.reference_answer) === [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0]).reference_answer;
    }
    let s = seed || 1; const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (const i of instances) {
      const others = byCat[i.category].filter((o) => o !== i), sh = others.length ? others[Math.floor(r() * others.length)].reference_answer : prior[i.category];
      const rnd = space[i.category][Math.floor(r() * space[i.category].length)];
      for (const [model, ans] of [["offline_mock", rnd], ["text_only_shortcut", prior[i.category]], ["shuffled_image", sh]]) {
        const text = JSON.stringify({ answer: ans }), sc = score(i.reference_answer, text);
        out.push({ instance_id: i.instance_id, model, status: "OK", text, raw: { offline: true }, ...sc });
      }
    }
    return out;
  }
  PG.api = { ask, testKey, models, score, baselines };
})();
