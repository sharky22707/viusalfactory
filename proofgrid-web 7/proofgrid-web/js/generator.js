/* Synthetic scene generator + independent validator (pure browser JS).
   Reference answers come from the generator's world state (oracle), and are
   re-checked by DECODING THE RENDERED PIXELS, so a rendering bug is caught. */
(function () {
  const PG = (window.PG = window.PG || {});
  const W = 1920, H = 1080, COLS = 16, ROWS = 9, CELL = 120;
  const PALETTE = { red: [229, 72, 77], blue: [59, 130, 246], green: [48, 164, 108], yellow: [245, 217, 10] };
  const GRAYS = [[139, 152, 168], [91, 102, 118]];
  const SHAPES = ["circle", "square"];
  const COLOR_NAMES = Object.keys(PALETTE);
  const CONFOUNDERS = { easy: 3, medium: 8, hard: 16 };

  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

  function freeCells(r, taken, n) {
    const all = []; for (let i = 0; i < COLS * ROWS; i++) if (!taken.has(i)) all.push(i);
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    return all.slice(0, n);
  }
  const cellOf = (i) => ({ col: i % COLS, row: Math.floor(i / COLS) });

  function addConfounders(r, objs, taken, n, forbid) {
    const allowed = [];
    for (const c of COLOR_NAMES) for (const s of SHAPES) if (!forbid.has(c + "|" + s)) allowed.push([c, s]);
    for (const i of freeCells(r, taken, n)) {
      taken.add(i); const { col, row } = cellOf(i);
      if (r() < 0.45) objs.push({ col, row, color: "gray", shade: Math.floor(r() * 2), shape: pick(r, SHAPES) });
      else { const [c, s] = pick(r, allowed); objs.push({ col, row, color: c, shape: s }); }
    }
  }

  function makeWorld(seed, category, variant) {
    const r = rng(seed), objs = [], taken = new Set(), conf = CONFOUNDERS[variant];
    const place = (color, shape, forceIdx) => { const i = forceIdx ?? freeCells(r, taken, 1)[0]; taken.add(i); const { col, row } = cellOf(i); const o = { col, row, color, shape }; objs.push(o); return o; };
    let spec;
    if (category === "counting") {
      const color = pick(r, COLOR_NAMES), shape = pick(r, SHAPES), n = 1 + Math.floor(r() * 8);
      for (let k = 0; k < n; k++) place(color, shape);
      addConfounders(r, objs, taken, conf, new Set([color + "|" + shape]));
      spec = { type: "count", color, shape };
    } else if (category === "attribute") {
      const color = pick(r, COLOR_NAMES), shape = pick(r, SHAPES), t = place(color, shape);
      addConfounders(r, objs, taken, conf, new Set());
      spec = { type: "attr", col: t.col, row: t.row };
    } else if (category === "spatial") {
      let a, b; do { a = place("blue", "square"); b = place("green", "circle"); if (a.col === b.col) { objs.length = 0; taken.clear(); } } while (a.col === b.col);
      addConfounders(r, objs, taken, conf, new Set(["blue|square", "green|circle"]));
      spec = { type: "left" };
    } else { // relation: red circle vs yellow square, ~50% touching
      const wantAdj = r() < 0.5, ai = freeCells(r, taken, 1)[0]; taken.add(ai); const a = cellOf(ai);
      const cand = []; for (let i = 0; i < COLS * ROWS; i++) if (!taken.has(i)) { const c = cellOf(i), d = Math.max(Math.abs(c.col - a.col), Math.abs(c.row - a.row)); if ((d === 1) === wantAdj && (wantAdj || d >= 2)) cand.push(i); }
      const bi = pick(r, cand); taken.add(bi); const b = cellOf(bi);
      objs.push({ ...a, color: "red", shape: "circle" }, { ...b, color: "yellow", shape: "square" });
      addConfounders(r, objs, taken, conf, new Set(["red|circle", "yellow|square"]));
      spec = { type: "adj" };
    }
    return { objs, spec };
  }

  // The oracle: answers from the world state only (never from a model).
  function oracle(objs, spec) {
    const find = (c, s) => objs.find((o) => o.color === c && o.shape === s);
    if (spec.type === "count") return objs.filter((o) => o.color === spec.color && o.shape === spec.shape).length;
    if (spec.type === "attr") return objs.find((o) => o.col === spec.col && o.row === spec.row).color;
    if (spec.type === "left") return find("blue", "square").col < find("green", "circle").col ? "yes" : "no";
    const a = find("red", "circle"), b = find("yellow", "square");
    return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row)) === 1 ? "yes" : "no";
  }

  function questionText(spec) {
    if (spec.type === "count") return `How many ${spec.color} ${spec.shape}s are in the image? Reply with a whole number.`;
    if (spec.type === "attr") return "What color is the shape inside the white-outlined cell? Reply with one of: red, blue, green, yellow.";
    if (spec.type === "left") return "Is the blue square in a column to the left of the green circle? Reply yes or no.";
    return "Are the red circle and the yellow square in touching cells (side by side or diagonal)? Reply yes or no.";
  }

  function render(canvas, world) {
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    c.fillStyle = "#1a140c"; c.fillRect(0, 0, W, H);
    c.strokeStyle = "#3a2c18"; c.lineWidth = 2;
    for (let x = 0; x <= W; x += CELL) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 0; y <= H; y += CELL) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    for (const o of world.objs) {
      const cx = o.col * CELL + CELL / 2, cy = o.row * CELL + CELL / 2, h = 0.35 * CELL;
      c.fillStyle = rgb(o.color === "gray" ? GRAYS[o.shade] : PALETTE[o.color]);
      if (o.shape === "circle") { c.beginPath(); c.arc(cx, cy, h, 0, Math.PI * 2); c.fill(); } else c.fillRect(cx - h, cy - h, h * 2, h * 2);
    }
    if (world.spec.type === "attr") { c.strokeStyle = "#fff"; c.lineWidth = 8; c.strokeRect(world.spec.col * CELL + 6, world.spec.row * CELL + 6, CELL - 12, CELL - 12); }
  }

  // Independent check: rebuild the objects ONLY from rendered pixels.
  function decode(canvas) {
    const c = canvas.getContext("2d", { willReadFrequently: true }), objs = [], px = (x, y) => c.getImageData(x, y, 1, 1).data;
    const near = (p, col) => Math.abs(p[0] - col[0]) + Math.abs(p[1] - col[1]) + Math.abs(p[2] - col[2]) < 40;
    const name = (p) => { for (const k of COLOR_NAMES) if (near(p, PALETTE[k])) return k; return GRAYS.some((g) => near(p, g)) ? "gray" : null; };
    let ring = null;
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
      const x0 = col * CELL, y0 = row * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
      const p = px(x0 + 9, y0 + 9); if (p[0] > 240 && p[1] > 240 && p[2] > 240) ring = { col, row };
      const color = name(px(cx, cy)); if (!color) continue;
      const corner = name(px(cx + Math.round(0.28 * CELL), cy + Math.round(0.28 * CELL)));
      objs.push({ col, row, color, shape: corner ? "square" : "circle" });
    }
    return { objs, ring };
  }

  function validate(canvas, inst) {
    const d = decode(canvas), spec = inst.spec, reasons = [];
    let ans;
    try {
      if (spec.type === "attr") { if (!d.ring || d.ring.col !== spec.col || d.ring.row !== spec.row) reasons.push("highlight ring not found"); const o = d.objs.find((o) => d.ring && o.col === d.ring.col && o.row === d.ring.row); ans = o && o.color; }
      else ans = oracle(d.objs, spec);
    } catch { reasons.push("could not decode scene"); }
    if (ans !== inst.reference_answer) reasons.push(`pixel-decoded answer ${JSON.stringify(ans)} != oracle ${JSON.stringify(inst.reference_answer)}`);
    const orig = inst.objs.length; if (d.objs.length !== orig) reasons.push(`decoded ${d.objs.length} objects, expected ${orig}`);
    return { ok: reasons.length === 0, reasons };
  }

  function generate(n, seed, onProgress, from = 0) {
    const cats = ["counting", "attribute", "spatial", "relation"], variants = ["easy", "medium", "hard"];
    const canvas = document.createElement("canvas"), out = [];
    for (let i = from; i < n; i++) {
      const category = cats[i % 4], variant = variants[Math.floor(i / 4) % 3], s = seed * 1000 + i;
      const world = makeWorld(s, category, variant);
      const inst = { instance_id: `pg_${String(i + 1).padStart(3, "0")}`, category, variant, seed: s, spec: world.spec, objs: world.objs, question: questionText(world.spec), reference_answer: oracle(world.objs, world.spec) };
      render(canvas, world);
      inst.validation = validate(canvas, inst); inst.dataUrl = canvas.toDataURL("image/png"); out.push(inst);
      if (onProgress) onProgress(i + 1, n);
    }
    return out;
  }
  PG.gen = { generate, oracle, W, H, COLOR_NAMES };
})();
