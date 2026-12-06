(() => {
  const PG = window.PG, BASELINES = new Set(["offline_mock", "text_only_shortcut", "shuffled_image"]);
  const PRESETS = { free: ["nvidia/nemotron-3.5-super-vl:free", "qwen/qwen3.8-27b", "openai/gpt-5-mini"], paid: ["google/gemini-3-flash-preview", "anthropic/claude-opus-4.8", ""] }; // verify with the catalog check; slugs change
  const DEFAULT_AGENTS = PRESETS.free;
  function sunflower() { // petals + seed-disc "robot eye"
    let p = ""; for (let k = 0; k < 18; k++) p += `<ellipse cx="0" cy="-32" rx="7" ry="17" fill="${k % 2 ? "#ffc400" : "#ff9f1c"}" transform="rotate(${k * 20})"/>`;
    let seeds = ""; for (let k = 1; k < 60; k++) { const a = k * 2.4, r = 2.6 * Math.sqrt(k); seeds += `<circle cx="${(r * Math.cos(a)).toFixed(1)}" cy="${(r * Math.sin(a)).toFixed(1)}" r="1.1" fill="#c98a2b"/>`; }
    return `<svg viewBox="-52 -52 104 104" aria-hidden="true">${p}<circle r="21" fill="#4a2c0c" stroke="#2a1806" stroke-width="2"/>${seeds}<circle r="5.5" fill="#fff3cf" opacity=".9"/><circle r="2.4" fill="#120d06"/></svg>`;
  }
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x) => (x == null || isNaN(x) ? "–" : Math.round(x * 100) + "%");
  const S = { agents: [...DEFAULT_AGENTS], instances: [], results: [], view: "generate", cat: "all", variant: "all", q: "", model: "all", key: "", stop: null, running: false, logs: [], progress: { done: 0, total: 0 }, keyInfo: "", catalog: null, verdict: [], suggest: {}, pack: null, validating: "" };
  try { S.key = sessionStorage.getItem("pg_key") || ""; } catch {}

  const ix = () => Object.fromEntries(S.instances.map((i) => [i.instance_id, i]));
  const models = () => [...new Set(S.results.map((r) => r.model))];
  const rowsF = () => { const m = ix(); return S.results.filter((r) => { const i = m[r.instance_id]; return i && (S.cat === "all" || i.category === S.cat) && (S.variant === "all" || i.variant === S.variant); }); };
  const acc = (rows) => { const ok = rows.filter((r) => r.status === "OK"); return ok.length ? ok.filter((r) => r.correct).length / ok.length : NaN; };
  const accBy = (rows) => models().map((m) => ({ model: m, acc: acc(rows.filter((r) => r.model === m)), base: BASELINES.has(m) }));
  const bars = (ms, chance) => ms.map((m) => `<div class="bar-row"><div class="n" title="${esc(m.model)}">${esc(m.model)}${m.base ? " (baseline)" : ""}</div><div class="bar"><i class="${m.base ? "base" : ""}" style="width:${(m.acc || 0) * 100}%"></i>${chance != null ? `<span class="chance" style="left:${chance * 100}%"></span>` : ""}</div><div>${pct(m.acc)}</div></div>`).join("");
  const empty = (t, to = "generate") => `<div class="card"><p>${t}</p><button class="btn" data-view-go="${to}">${to === "generate" ? "Go to Generate" : "Go to Arena"}</button></div>`;
  const matchN = () => S.instances.filter((i) => i.validation.ok && (S.cat === "all" || i.category === S.cat) && (S.variant === "all" || i.variant === S.variant)).length;
  const short = (m) => m.split("/").pop();
  const toast = (t) => { const e = $("#toast"); e.textContent = t; e.classList.remove("hidden"); setTimeout(() => e.classList.add("hidden"), 2500); };
  const log = (t, cls = "") => { S.logs.push(`<div class="${cls}">${esc(t)}</div>`); if (S.logs.length > 400) S.logs.shift(); const l = $("#log"); if (l) { l.innerHTML = S.logs.join(""); l.scrollTop = l.scrollHeight; } };

  // ------------------------------------------------------------ views
  const V = {
    generate() {
      const v = S.instances.filter((i) => i.validation.ok).length;
      return `<div class="card"><h2>Create synthetic scenes</h2>
        <p class="note">1920×1080 scenes. Answers come from the generator and are re-checked from the rendered pixels. No key needed.</p>
        <div class="row"><label>Instances<input type="number" id="n" min="4" max="120" value="24" style="width:90px"></label>
        <label>Seed<input type="number" id="seed" value="42" style="width:90px"></label><button class="btn" id="gen">Generate &amp; validate</button></div>
        <p class="note" id="gprog">${esc(S.validating)}</p></div>
      <div class="card" style="margin-top:14px"><h2>Image family: CLI screenshots from pallets/click</h2>
        <p class="note">Terminal screenshots of real <code>--help</code> pages made with the click library. Answers come from click's own objects and are re-checked from the help text and OCR.</p>
        <div class="row"><button class="btn" id="lp">Load click pack</button><label>Or choose tasks.json<input type="file" id="pf" accept=".json,application/json"></label></div>
        ${S.pack ? `<p class="ok">Loaded ${S.instances.length} tasks · click ${esc(S.pack.version)} · commit ${esc((S.pack.commit || "").slice(0, 10))}</p>` : ""}</div>
      ${S.instances.length ? `<div class="card" style="margin-top:14px"><h2>Validation</h2>
        <div class="grid g4"><div class="card kpi"><div class="v">${S.instances.length}</div><div class="l">generated</div></div>
        <div class="card kpi"><div class="v ${v === S.instances.length ? "ok" : "no"}">${v}</div><div class="l">passed pixel re-check</div></div></div>
        <p><button class="btn ghost" data-view-go="evaluate">Next: Arena</button></p></div>` : ""}`;
    },

    evaluate() {
      if (!S.instances.length) return empty("Generate instances first.");
      return `<div class="card"><h2>Arena · 2-3 agents · OpenRouter only</h2>

        <div class="warn">Your key stays in this tab and goes only to openrouter.ai. Calls may cost credits.</div>
        <div class="row"><label>OpenRouter API key<input type="password" id="key" autocomplete="off" placeholder="sk-or-v1-…" value="${esc(S.key)}"></label>
        <button class="btn ghost" id="tk">Test key</button><span id="ki" class="note">${esc(S.keyInfo)}</span></div>
        <label class="note" style="display:flex;gap:6px;margin-top:6px"><input type="checkbox" id="rem" ${S.key && sessionStorage.getItem("pg_key") ? "checked" : ""}> Remember for this tab only</label>
        <div class="row" style="margin-top:10px"><button class="btn ghost" data-preset="free">Preset: nvidia free + qwen + openai</button><button class="btn ghost" data-preset="paid">Preset: paid frontier</button><button class="btn ghost" id="vm">Check models on OpenRouter</button></div>
        <div class="agents">${[0, 1, 2].map((k) => `<div class="agent"><div><span class="led"></span><b>UNIT-0${k + 1}</b> <span class="note">${k === 2 ? "(optional)" : ""}</span></div><label class="note">OpenRouter model slug<input type="text" class="ag" data-k="${k}" list="vision-models" value="${esc(S.agents[k] || "")}"></label><div class="note" id="vs${k}">${S.verdict[k] || ""}${S.suggest[S.agents[k]] ? ` <span class="err">OpenRouter suggests <b>${esc(S.suggest[S.agents[k]])}</b></span> <button class="btn ghost" data-swap="${k}">Use it</button>` : ""}</div></div>`).join("")}</div>
        <datalist id="vision-models">${S.catalog ? Object.entries(S.catalog).filter(([, v]) => v.vision).sort((x, y) => y[1].free - x[1].free || x[0].localeCompare(y[0])).slice(0, 400).map(([id, v]) => `<option value="${esc(id)}">${v.free ? "free" : ""}</option>`).join("") : ""}</datalist>
        <p class="note">2–3 agents from different providers. Use "Check models" to confirm a slug works.</p>
        <p class="note">${matchN()} tasks match the current filters (Question type: ${esc(S.cat)}, Difficulty: ${esc(S.variant)}). The battle uses only these.</p>
        <div class="row"><label>Questions per agent<input type="number" id="lim" min="1" max="${S.instances.length}" value="${S.lim || Math.min(8, S.instances.length)}" style="width:90px"></label>
        <button class="btn" id="go" ${S.running ? "disabled" : ""}>Start battle</button><button class="btn ghost" id="stop" ${S.running ? "" : "disabled"}>Stop</button>
        <button class="btn ghost" id="rf" ${S.running ? "disabled" : ""}>Retry failed</button><button class="btn ghost" id="dl">Download raw responses</button></div>
        <div class="progress"><i id="pbar" style="width:${S.progress.total ? (S.progress.done / S.progress.total) * 100 : 0}%"></i></div>
        <div class="note" id="ptxt">${S.progress.total ? `${S.progress.done}/${S.progress.total} calls` : "Idle."}</div>
        <div class="log" id="log" aria-live="polite">${S.logs.join("")}</div></div>`;
    },

    compare() {
      const A = S.agents.filter(Boolean), m = ix(), rows = rowsF().filter((r) => A.includes(r.model));
      if (!rows.length) return empty("No agent results yet. Run the arena first.", "evaluate");
      const stat = A.map((a) => { const rs = rows.filter((r) => r.model === a), ok = rs.filter((r) => r.status === "OK"), lat = rs.filter((r) => r.ms).map((r) => r.ms);
        return { a, n: rs.length, acc: acc(rs), err: rs.length - ok.length, ms: lat.length ? Math.round(lat.reduce((x, y) => x + y, 0) / lat.length) : null }; });
      const top = Math.max(...stat.map((x) => (isNaN(x.acc) ? -1 : x.acc))), order = [...stat].sort((x, y) => (y.acc || 0) - (x.acc || 0));
      const ids = [...new Set(rows.map((r) => r.instance_id))].filter((id) => A.every((a) => rows.some((r) => r.model === a && r.instance_id === id && r.status === "OK")));
      const cell = (id, a) => rows.find((r) => r.model === a && r.instance_id === id);
      const allOk = ids.filter((id) => A.every((a) => cell(id, a).correct)).length, allNo = ids.filter((id) => A.every((a) => !cell(id, a).correct)).length;
      const lone = A.map((a) => ids.filter((id) => cell(id, a).correct && A.every((b) => b === a || !cell(id, b).correct)).length);
      const cats = [...new Set(S.instances.map((i) => i.category))].sort();
      const best = (c) => { const sc = stat.map((x) => ({ a: x.a, v: acc(rows.filter((r) => r.model === x.a && m[r.instance_id].category === c)) })).filter((x) => !isNaN(x.v)); if (!sc.length) return "–"; const mx = Math.max(...sc.map((x) => x.v)); return sc.filter((x) => x.v === mx).map((x) => short(x.a)).join(" = ") + " (" + pct(mx) + ")"; };
      return `<div class="grid g3">${stat.map((x) => `<div class="card score ${x.acc === top ? "win" : ""}"><div class="rank">#${order.indexOf(x) + 1} · UNIT-0${A.indexOf(x.a) + 1}</div><div style="margin:4px 0;word-break:break-all">${esc(x.a)}</div>
        <div class="big">${pct(x.acc)}</div><div class="note">${x.n} answers · ${x.err} API_ERROR · avg ${x.ms ? (x.ms / 1000).toFixed(1) + "s" : "–"}</div></div>`).join("")}</div>
      <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Accuracy</h2>${bars(stat.map((x) => ({ model: x.a, acc: x.acc })))}</div>
      <div class="card"><h2>Agreement (${ids.length} questions answered by all ${A.length})</h2><table>
        <tr><td>All agents correct</td><td class="num ok">${allOk}</td></tr><tr><td>All agents wrong</td><td class="num no">${allNo}</td></tr>
        <tr><td>Split decision</td><td class="num">${ids.length - allOk - allNo}</td></tr>${A.map((a, k) => `<tr><td>Only ${esc(short(a))} correct</td><td class="num">${lone[k]}</td></tr>`).join("")}</table></div></div>
      <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Best agent per question type</h2><table>${cats.map((c) => `<tr><td>${c}</td><td>${esc(best(c))}</td></tr>`).join("")}</table></div>
      <div class="card"><h2>Question-by-question</h2><div style="max-height:320px;overflow:auto"><table><tr><th>ID</th><th>Truth</th>${A.map((a) => `<th>${esc(short(a))}</th>`).join("")}</tr>
        ${[...new Set(rows.map((r) => r.instance_id))].map((id) => `<tr class="click" tabindex="0" data-open="${id}"><td>${id}</td><td>${esc(JSON.stringify(m[id].reference_answer))}</td>${A.map((a) => { const r = cell(id, a); return `<td class="cellans">${!r ? "–" : r.status !== "OK" ? `<span class="err">ERR</span>` : `<span class="${r.correct ? "ok" : "no"}">${r.correct ? "✓" : "✗"}</span> <small>${esc(JSON.stringify(r.parsed))}</small>`}</td>`; }).join("")}</tr>`).join("")}</table></div></div></div>
      <div class="toolbar" style="margin-top:12px"><button class="btn ghost" id="csv">Download results CSV</button></div>`;
    },

    overview() {
      if (!S.results.length) return empty("No results yet.");
      const rows = rowsF(), ms = accBy(rows), live = ms.filter((m) => !m.base && !isNaN(m.acc)), best = [...live].sort((a, b) => b.acc - a.acc)[0];
      const cats = [...new Set(S.instances.map((i) => i.category))].sort(), m = ix(), errs = rows.filter((r) => r.status === "API_ERROR").length;
      const heat = (a) => (isNaN(a) ? "" : `background:hsl(${Math.round(a * 120)},45%,${22 + a * 8}%)`);
      const vars = ["easy", "medium", "hard"];
      return `<div class="grid g4"><div class="card kpi"><div class="v">${S.instances.length}</div><div class="l">instances</div></div>
        <div class="card kpi"><div class="v">${rows.length}</div><div class="l">answers (filtered)</div></div>
        <div class="card kpi"><div class="v">${best ? pct(best.acc) : "–"}</div><div class="l">best live model: ${best ? esc(best.model) : "none run yet"}</div></div>
        <div class="card kpi"><div class="v ${errs ? "err" : ""}">${errs}</div><div class="l">API_ERROR</div></div></div>
      <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Accuracy per model</h2>${bars(ms)}</div>
      <div class="card"><h2>By category</h2><table><tr><th>Model</th>${cats.map((c) => `<th class="num">${c}</th>`).join("")}</tr>${models().map((mm) => `<tr><td>${esc(mm)}</td>${cats.map((c) => { const a = acc(rows.filter((r) => r.model === mm && m[r.instance_id].category === c)); return `<td class="num" style="${heat(a)}">${pct(a)}</td>`; }).join("")}</tr>`).join("")}</table></div></div>
      <div class="card" style="margin-top:14px"><h2>By difficulty</h2><table><tr><th>Model</th>${vars.map((c) => `<th class="num">${c}</th>`).join("")}</tr>${models().map((mm) => `<tr><td>${esc(mm)}</td>${vars.map((c) => { const a = acc(rows.filter((r) => r.model === mm && m[r.instance_id].variant === c)); return `<td class="num" style="${heat(a)}">${pct(a)}</td>`; }).join("")}</tr>`).join("")}</table>
      <div class="toolbar" style="margin-top:10px"><button class="btn ghost" id="csv">Download results CSV</button></div></div>`;
    },

    instances() {
      if (!S.instances.length) return empty("No instances yet.");
      const m = S.instances.filter((i) => (S.cat === "all" || i.category === S.cat) && (S.variant === "all" || i.variant === S.variant) && (!S.q || (i.question + i.instance_id).toLowerCase().includes(S.q.toLowerCase())));
      return `<div class="toolbar"><input type="search" id="q" placeholder="Search…" value="${esc(S.q)}"><span class="note">${m.length} instances</span></div>
      <div class="card"><table><tr><th>ID</th><th>Question</th><th>Type</th><th>Difficulty</th><th class="num">Valid</th><th class="num">Live correct</th></tr>${m.map((i) => { const rs = S.results.filter((r) => r.instance_id === i.instance_id && !BASELINES.has(r.model) && r.status === "OK");
        return `<tr class="click" tabindex="0" data-open="${i.instance_id}"><td>${i.instance_id}</td><td>${esc(i.question)}</td><td><span class="tag">${i.category}</span></td><td><span class="tag">${i.variant}</span></td><td class="num ${i.validation.ok ? "ok" : "no"}">${i.validation.ok ? "✓" : "✗"}</td><td class="num">${rs.length ? rs.filter((r) => r.correct).length + "/" + rs.length : "–"}</td></tr>`; }).join("")}</table></div>`;
    },

    failures() {
      if (!S.results.length) return empty("No results yet.");
      const m = ix(), opts = `<option value="all">All models</option>` + models().filter((x) => !BASELINES.has(x)).map((x) => `<option ${S.model === x ? "selected" : ""}>${esc(x)}</option>`).join("");
      const list = rowsF().filter((r) => r.status === "OK" && !r.correct && !BASELINES.has(r.model) && (S.model === "all" || r.model === S.model)).slice(0, 100);
      return `<div class="toolbar"><select id="fm">${opts}</select><span class="note">${list.length} wrong answers</span></div>${list.length ? "" : `<div class="card"><p>No failures to show. Run a live evaluation first.</p></div>`}
      <div class="gallery">${list.map((r) => { const i = m[r.instance_id]; return `<div class="thumb" tabindex="0" data-open="${i.instance_id}"><img src="${i.dataUrl}" alt="${esc(i.question)}"><div class="meta"><b>${esc(i.question)}</b>${esc(r.model)}<br>said <span class="no">${esc(JSON.stringify(r.parsed))}</span> · truth <span class="ok">${esc(JSON.stringify(i.reference_answer))}</span></div></div>`; }).join("")}</div>`;
    },

    baselines() {
      if (!S.results.length) return empty("No results yet.");
      const rows = rowsF(), ms = accBy(rows), sp = {}; S.instances.forEach((i) => (sp[i.category] ??= new Set()).add(String(i.reference_answer)));
      const chance = S.instances.reduce((a, i) => a + 1 / Math.max(2, sp[i.category].size), 0) / S.instances.length;
      const bb = Math.max(0, ...ms.filter((x) => x.base).map((x) => x.acc || 0));
      return `<div class="card"><h2>Do the tasks need the image?</h2><p class="note">Baselines never see the image. Green line = chance (${pct(chance)}).</p>${bars(ms, chance)}
      <p>${bb > chance + 0.15 ? `<span class="err">⚠ Best baseline (${pct(bb)}) beats uniform chance: some answer spaces are small or skewed. Judge live agents against this baseline.</span>` : `<span class="ok">✓ Baselines stay near chance: tasks appear to require the image.</span>`}</p></div>`;
    },

    about() {
      return `<div class="card"><h2>How answers are verified</h2><ol>
      <li><b>Oracle:</b> every reference answer is computed from the generator's world state (object list), never by a model.</li>
      <li><b>Pixel re-check:</b> after rendering, the page decodes the PNG pixels back into objects and recomputes the answer. A mismatch marks the instance invalid.</li>
      <li><b>Unique answers:</b> targets are constructed so only one answer is correct (e.g. exactly one blue square and one green circle for spatial questions).</li>
      <li><b>No leakage:</b> models receive only the PNG and the question text. World state, difficulty labels and the oracle never leave the browser.</li>
      <li><b>Baselines:</b> offline_mock, text_only_shortcut and shuffled_image show whether tasks can be solved without the image.</li></ol>
      <h2>Image families</h2><p><b>Grid scenes</b> are generated in the browser. <b>CLI screenshots</b> come from the Python pipeline in <code>pipeline/click_factory.py</code>, built on the real <a href="https://github.com/pallets/click" rel="noopener">pallets/click</a> library (version 8.6.0.dev, commit <code>08b803cf32ce</code>, BSD-3-Clause, which passes its own test suite). Reference answers are read from click's parameter objects, then re-derived from the rendered help text and checked by OCR on the PNG.</p>
      <h2>Privacy &amp; cost</h2><p>Bring-your-own-key: calls go directly from your browser to openrouter.ai. Nothing is uploaded elsewhere.</p>
      <h2>Limits</h2><p class="note">This web demo checks answers against its own world state plus a pixel re-decode. It does not run the C++ oracle from the full ProofGrid pipeline.</p></div>`;
    },
  };
  const titles = { generate: "Generate", evaluate: "Arena · live", compare: "Head-to-head", overview: "Stats", instances: "Instances", failures: "Failure gallery", baselines: "Baselines", about: "About & validation" };

  function render() {
    $("#filters").style.display = S.view === "generate" || S.view === "about" ? "none" : "";
    $("#title").textContent = titles[S.view] + (S.running && S.view !== "evaluate" && S.view !== "generate" ? " · LIVE" : "");
    document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === S.view));
    $("#view").innerHTML = V[S.view]();
    const m = $("#mode"); m.textContent = S.instances.length ? `${S.instances.length} instances` : "no data yet"; m.className = "pill " + (S.instances.length ? "live" : "demo");
  }
  // Live refresh: re-render the current view (except the Arena, which updates itself) while a battle runs.
  let pending = false;
  function refreshLive() {
    if (pending || S.view === "evaluate" || S.view === "generate") return;
    pending = true; requestAnimationFrame(() => { pending = false; const y = window.scrollY, q = document.activeElement?.id; render(); window.scrollTo(0, y); if (q === "q") $("#q")?.focus(); });
  }
  function fillFilters() {
    const o = (id, vals, l) => { $(id).innerHTML = `<option value="all">All ${l}</option>` + [...new Set(vals)].map((v) => `<option>${v}</option>`).join(""); };
    o("#f-cat", S.instances.map((i) => i.category), "types"); o("#f-var", S.instances.map((i) => i.variant), "difficulties");
  }

  // ------------------------------------------------------------ actions
  function loadPack(pack) {
    if (!pack?.tasks?.length) return toast("Pack has no tasks");
    S.instances = pack.tasks.map((t) => ({ instance_id: t.instance_id, category: t.category, variant: t.variant, seed: t.seed, question: t.question, reference_answer: t.reference_answer, dataUrl: t.dataUrl, validation: t.validation }));
    S.pack = pack.meta; S.results = PG.api.baselines(S.instances, pack.meta.seed || 1); S.cat = "all"; S.variant = "all"; S.model = "all";
    S.validating = `Loaded ${S.instances.length} click tasks.`; fillFilters(); render(); toast("Click pack loaded");
  }
  async function doGenerate() {
    const n = Math.max(4, Math.min(120, +$("#n").value || 24)), seed = +$("#seed").value || 42;
    $("#gen").disabled = true; S.results = [];
    const out = []; // generate in chunks so the page stays responsive
    for (let start = 0; start < n; start += 4) {
      const part = PG.gen.generate(Math.min(n, start + 4), seed, null, start); out.push(...part);
      $("#gprog").textContent = `Generating… ${out.length}/${n}`; await new Promise((r) => setTimeout(r, 0));
    }
    S.instances = out; S.pack = null; S.results = PG.api.baselines(out, seed); S.validating = `Done: ${out.filter((i) => i.validation.ok).length}/${n} valid.`;
    fillFilters(); render();
  }

  async function doRun(onlyFailed = false) {
    S.key = $("#key").value.trim(); if (!S.key) return toast("Enter your OpenRouter key");
    const agents = [...document.querySelectorAll(".ag")].map((x) => x.value.trim()).filter(Boolean);
    S.suggest = {};
    if (agents.length < 2) return toast("Enter at least 2 agents");
    if (!agents.every((x) => /^[\w.\-]+\/[\w.\-:]+$/.test(x))) return toast("Each slug must look like provider/model");
    if (new Set(agents.map((x) => x.split("/")[0])).size < agents.length) return toast("Agents must come from different providers");
    if (S.catalog) { const bad = agents.filter((x) => !S.catalog[x]?.vision); if (bad.length) return toast("Not a vision model on OpenRouter: " + bad[0]); }
    S.agents = agents; try { $("#rem").checked ? sessionStorage.setItem("pg_key", S.key) : sessionStorage.removeItem("pg_key"); } catch {}
    const limit = Math.max(1, Math.min(S.instances.length, +$("#lim").value || 8)), base = S.instances.filter((i) => i.validation.ok && (S.cat === "all" || i.category === S.cat) && (S.variant === "all" || i.variant === S.variant)).slice(0, limit),
      todo = (a) => (onlyFailed ? base.filter((i) => !S.results.some((r) => r.model === a && r.instance_id === i.instance_id && r.status === "OK")) : base),
      items = base, total = agents.reduce((n, a) => n + todo(a).length, 0);
    if (!total) return toast(onlyFailed ? "Nothing failed or missing to retry" : "No tasks match the current Question type / Difficulty filters");
    if (!confirm(`This starts ${total} OpenRouter calls (free models may cost nothing; paid ones use credits; up to 3 attempts each on errors). Continue?`)) return;
    const ctl = new AbortController(); S.stop = ctl; S.running = true; S.progress = { done: 0, total }; S.logs = []; render();
    const runAgent = async (model) => {
      for (const inst of todo(model)) {
        if (ctl.signal.aborted) return;
        try {
          const r = await PG.api.ask({ key: S.key, model, dataUrl: inst.dataUrl, question: inst.question, signal: ctl.signal, baseDelay: model.endsWith(":free") ? 3000 : 1000 });
          const sc = r.status === "OK" ? PG.api.score(inst.reference_answer, r.text) : { parsed: null, correct: false };
          S.results = S.results.filter((x) => !(x.model === model && x.instance_id === inst.instance_id));
          S.results.push({ instance_id: inst.instance_id, model, status: r.status, text: r.text, raw: r.raw, error: r.error, ms: r.ms, ...sc });
          const hint = /use this slug instead:\s*([\w.\-\/:]+)/i.exec(r.error || ""); if (hint) S.suggest[model] = hint[1];
          log(`${r.status === "OK" ? (sc.correct ? "✓" : "✗") : "API_ERROR"} ${short(model)} ${inst.instance_id} (${(r.ms / 1000).toFixed(1)}s)${r.error ? " – " + r.error : ""}`, r.status !== "OK" ? "e" : sc.correct ? "o" : "");
        } catch (e) { if (e.name !== "AbortError") log("unexpected error: " + e.message, "e"); }
        refreshLive(); S.progress.done++; const b = $("#pbar"); if (b) { b.style.width = (S.progress.done / total) * 100 + "%"; $("#ptxt").textContent = `${S.progress.done}/${total} calls`; }
      }
    };
    await Promise.all(agents.map(runAgent)); // agents race in parallel
    S.running = false; log(ctl.signal.aborted ? "Stopped." : "Battle finished.", "o"); refreshLive(); if (Object.keys(S.suggest).length) log("Some slugs were retired. Use the suggested slug under the agent box, then press Retry failed.", "e"); if (S.view === "evaluate") render(); toast(ctl.signal.aborted ? "Stopped" : "Battle finished");
  }

  const download = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  function csv() {
    const m = ix(), q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    return ["instance_id,category,variant,model,status,parsed_answer,reference_answer,correct,latency_ms"].concat(S.results.map((r) => [r.instance_id, m[r.instance_id].category, m[r.instance_id].variant, r.model, r.status, JSON.stringify(r.parsed), JSON.stringify(m[r.instance_id].reference_answer), r.correct, r.ms ?? ""].map(q).join(","))).join("\n");
  }

  function openDetail(id) {
    const i = ix()[id], rs = S.results.filter((r) => r.instance_id === id);
    $("#modal-body").innerHTML = `<h2>${esc(i.question)}</h2><img src="${i.dataUrl}" alt="${esc(i.question)}"><p><span class="tag">${i.category}</span> <span class="tag">${i.variant}</span> reference: <b class="ok">${esc(JSON.stringify(i.reference_answer))}</b> · pixel check: <b class="${i.validation.ok ? "ok" : "no"}">${i.validation.ok ? "passed" : esc(i.validation.reasons.join("; "))}</b></p>
      ${rs.map((r) => `<div class="reply"><b>${esc(r.model)}</b><code>${esc(r.text ?? r.error ?? "")}</code><span class="${r.status !== "OK" ? "err" : r.correct ? "ok" : "no"}">${r.status !== "OK" ? "API_ERROR" : r.correct ? "✓" : "✗"}</span></div>${BASELINES.has(r.model) ? "" : `<details><summary>raw response</summary><pre>${esc(JSON.stringify(r.raw, null, 2))}</pre></details>`}`).join("")}`;
    $("#modal").classList.remove("hidden"); $("#modal-x").focus();
  }

  // ------------------------------------------------------------ events
  document.addEventListener("click", async (e) => {
    const t = e.target, nav = t.closest("#nav button"); if (nav) { S.view = nav.dataset.view; return render(); }
    const go = t.closest("[data-view-go]"); if (go) { S.view = go.dataset.viewGo; return render(); }
    const op = t.closest("[data-open]"); if (op) return openDetail(op.dataset.open);
    if (t.id === "modal-x" || t.id === "modal") $("#modal").classList.add("hidden");
    if (t.id === "gen") doGenerate();
    if (t.id === "lp") { try { const r = await fetch("click_pack/tasks.json"); if (!r.ok) throw new Error(); loadPack(await r.json()); } catch { toast("Could not fetch click_pack/tasks.json (opening from a file?). Use the file chooser."); } }
    if (t.id === "go") doRun();
    if (t.id === "rf") doRun(true);
    const sw = t.closest("[data-swap]"); if (sw) { const k = +sw.dataset.swap; const old = S.agents[k]; S.results = S.results.filter((r) => !(r.model === old && r.status === "API_ERROR")); S.agents[k] = S.suggest[old]; S.verdict = []; return render(); }
    if (t.id === "stop") S.stop?.abort();
    if (t.id === "csv") download("proofgrid_results.csv", csv(), "text/csv");
    if (t.id === "dl") download("raw_responses.json", JSON.stringify(S.results.filter((r) => !BASELINES.has(r.model)).map((r) => ({ instance_id: r.instance_id, model: r.model, status: r.status, raw: r.raw, error: r.error })), null, 2), "application/json");
    const pr = t.closest("[data-preset]"); if (pr) { S.agents = [...PRESETS[pr.dataset.preset]]; S.verdict = []; return render(); }
    if (t.id === "vm") { t.disabled = true; t.textContent = "Checking…";
      try { S.catalog = await PG.api.models(); const vals = [...document.querySelectorAll(".ag")].map((x) => x.value.trim()); S.agents = vals;
        S.verdict = vals.map((v) => !v ? "" : !S.catalog[v] ? `<span class="no">✗ not found on OpenRouter</span>` : !S.catalog[v].vision ? `<span class="no">✗ no image input</span>` : `<span class="ok">✓ vision${S.catalog[v].free ? " · free" : " · paid"}</span>`); }
      catch (er) { toast("Catalog check failed: " + er.message); } return render(); }
    if (t.id === "tk") { const k = $("#key").value.trim(); if (!k) return toast("Enter a key first"); S.keyInfo = "Checking…"; $("#ki").textContent = S.keyInfo;
      try { const d = await PG.api.testKey(k); S.keyInfo = "✓ Key works" + (d.limit_remaining != null ? ` · remaining $${Number(d.limit_remaining).toFixed(2)}` : ""); } catch (er) { S.keyInfo = "✗ " + er.message; } $("#ki") && ($("#ki").textContent = S.keyInfo); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#modal").classList.add("hidden"); if (e.key === "Enter" && e.target.dataset?.open) openDetail(e.target.dataset.open); });
  document.addEventListener("input", (e) => { if (e.target.id === "key") S.key = e.target.value.trim(); if (e.target.id === "lim") S.lim = +e.target.value; if (e.target.classList?.contains("ag")) S.agents[+e.target.dataset.k] = e.target.value.trim(); if (e.target.id === "q") { S.q = e.target.value; const p = e.target.selectionStart; render(); const q = $("#q"); q.focus(); q.setSelectionRange(p, p); } });
  document.addEventListener("change", (e) => {
    if (e.target.id === "pf" && e.target.files[0]) { const rd = new FileReader(); rd.onload = () => { try { loadPack(JSON.parse(rd.result)); } catch { toast("That file is not a valid task pack"); } }; rd.readAsText(e.target.files[0]); } if (e.target.id === "fm") { S.model = e.target.value; render(); } });
  $("#f-cat").onchange = (e) => { S.cat = e.target.value; render(); };
  $("#f-var").onchange = (e) => { S.variant = e.target.value; render(); };
  $("#logo").innerHTML = sunflower(); $("#deco").innerHTML = sunflower();
  fillFilters(); render();
})();
