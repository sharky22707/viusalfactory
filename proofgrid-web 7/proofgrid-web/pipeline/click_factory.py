"""CLI-screenshot task factory built on the real pallets/click library.

For every task:
  1. build a random command with the REAL click classes (click.Option, click.Command),
  2. run `--help` through click's own CliRunner to get the true help text,
  3. ORACLE = the answer read from click's parameter objects (introspection),
  4. VALIDATOR = a second, independent derivation parsed from the rendered help TEXT,
     plus an OCR check that the evidence is visible in the final PNG,
  5. render a 1920x1080 terminal screenshot (Pillow).
A task is valid only if oracle == text-parse and the evidence passes OCR.
No AI model is involved anywhere in this file.

Usage:  python pipeline/click_factory.py --click-repo ../repos/click --n 30 --seed 42 --out click_pack
"""
from __future__ import annotations

import argparse, base64, io, json, random, re, subprocess, sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1920, 1080
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
NAMES = ["retries", "timeout", "workers", "port", "level", "region", "output", "format", "mode", "env", "limit",
         "depth", "batch", "delay", "threads", "cache", "name", "tag", "user", "ratio", "window", "quota"]
COMMANDS = ["deploy", "sync", "build", "backup", "export", "migrate", "scan", "render", "fetch", "archive"]
CHOICES = ["fast", "safe", "dry", "full", "lazy", "strict", "debug", "turbo", "quiet", "plain"]
WORDS = ["prod", "stage", "local", "main", "edge", "alpha", "beta", "eu-west", "us-east", "json", "csv", "auto"]
HELPS = ["Number of attempts.", "Seconds to wait.", "Parallel jobs.", "Listening port.", "Detail level.", "Target region.",
         "Where to write.", "Output format.", "Run mode.", "Environment.", "Max items.", "Search depth.", "Batch size.",
         "Pause between runs.", "Worker threads.", "Cache policy.", "Display name.", "Release tag.", "Account.", "Sample ratio."]
VARIANTS = {"easy": (4, 34), "medium": (6, 26), "hard": (8, 20)}  # (options, font px)
CATEGORIES = ["default_value", "required", "choices_count", "choice_member", "option_count", "flag_identify"]

click = None  # set by load_click()


def load_click(repo: str):
    """Import click from the cloned repo (not from site-packages) and report its identity."""
    global click
    src = str(Path(repo).resolve() / "src")
    sys.path.insert(0, src)
    import click as _c
    import click.testing
    if not Path(_c.__file__).resolve().is_relative_to(Path(repo).resolve()):
        raise RuntimeError(f"click was imported from {_c.__file__}, not from the repo {repo}")
    click = _c
    git = lambda *a: subprocess.run(["git", "-C", repo, *a], capture_output=True, text=True).stdout.strip()
    ver = re.search(r'^version\s*=\s*"([^"]+)"', (Path(repo) / "pyproject.toml").read_text(), re.M)
    pj = (Path(repo) / "pyproject.toml").read_text()
    grab = lambda pat: (re.search(pat, pj, re.M) or [None, None])[1]
    return {"repo": "https://github.com/pallets/click", "commit": git("rev-parse", "HEAD"), "tag": git("describe", "--tags", "--exact-match") or None,
            "version": ver.group(1) if ver else None, "license": grab(r'^license = "([^"]+)"'), "requires_python": grab(r'^requires-python = "([^"]+)"'),
            "language": "Python", "test_runner": "pytest"}


# ---------------------------------------------------------------- build a real click command
def make_command(rng: random.Random, n_opts: int):
    names = rng.sample(NAMES, n_opts)
    kinds = ["int", "choice", "flag", "choice_req"] + [rng.choice(["int", "str", "float", "choice"]) for _ in range(n_opts - 4)]
    rng.shuffle(kinds)
    params = []
    for name, kind in zip(names, kinds):
        h = rng.choice(HELPS)
        flag = f"--{name}"
        if kind == "int": p = click.Option([flag], type=int, default=rng.randint(1, 99), show_default=True, help=h)
        elif kind == "float": p = click.Option([flag], type=float, default=round(rng.uniform(0.1, 9.9), 1), show_default=True, help=h)
        elif kind == "str": p = click.Option([flag], type=str, default=rng.choice(WORDS), show_default=True, help=h)
        elif kind == "flag": p = click.Option([flag], is_flag=True, help=h)
        elif kind == "choice": p = click.Option([flag], type=click.Choice(rng.sample(CHOICES, rng.randint(3, 5))), default=None, help=h)
        else: p = click.Option([flag], type=click.Choice(rng.sample(CHOICES, rng.randint(3, 5))), required=True, help=h)
        params.append(p)
    params.append(click.Argument(["target"]))
    cmd = click.Command(rng.choice(COMMANDS), params=params, callback=lambda **k: None, context_settings={"max_content_width": 78})
    return cmd


def help_text(cmd) -> str:
    out = click.testing.CliRunner().invoke(cmd, ["--help"]).output
    return out.rstrip("\n")


# ---------------------------------------------------------------- oracle: click's own objects
def real_options(cmd):
    return [p for p in cmd.params if isinstance(p, click.Option) and p.name != "help"]


def oracle_model(cmd):
    out = {}
    for p in real_options(cmd):
        name = p.opts[0]
        d = p.default  # click 8.5+ uses a sentinel for "no default"; keep real values only
        d = d if isinstance(d, (int, float, str)) and not isinstance(d, bool) else None
        out[name] = {"flag": p.is_flag, "required": bool(p.required), "default": None if p.is_flag else d,
                     "choices": list(p.type.choices) if isinstance(p.type, click.Choice) else None}
    return out


# ---------------------------------------------------------------- validator: parse the rendered TEXT only
def parse_help_text(text: str):
    blocks, cur = [], None
    in_opts = False
    for line in text.splitlines():
        if line.startswith("Options:"): in_opts = True; continue
        if not in_opts: continue
        m = re.match(r"^  (--[\w-]+)(.*)$", line)
        if m:
            cur = {"name": m.group(1), "rest": m.group(2).strip(), "line": line.rstrip()}; blocks.append(cur)
        elif cur and line.strip(): cur["rest"] += "  " + line.strip()  # wrapped help starts a new column
    model = {}
    for b in blocks:
        if b["name"] == "--help": continue
        rest = b["rest"]
        mv = re.match(r"^(\[[\w|]+\]|INTEGER|FLOAT|TEXT)\s{2,}(.*)$", rest) or re.match(r"^(\[[\w|]+\]|INTEGER|FLOAT|TEXT)$", rest)
        metavar = mv.group(1) if mv else None
        d = re.search(r"\[default: ([^\]]+)\]", rest)
        default = None
        if d:
            v = d.group(1)
            try: default = int(v)
            except ValueError:
                try: default = float(v)
                except ValueError: default = v
        model[b["name"]] = {"flag": metavar is None, "required": "[required]" in rest, "default": default,
                            "choices": metavar[1:-1].split("|") if metavar and metavar.startswith("[") else None, "line": b["line"]}
    return model


def text_answer(spec, tmodel):
    t = spec["type"]
    if t == "option_count": return len(tmodel)
    if t == "flag_identify": return [n for n, v in tmodel.items() if v["flag"]][0] if sum(v["flag"] for v in tmodel.values()) == 1 else None
    o = tmodel[spec["opt"]]
    if t == "default_value": return o["default"]
    if t == "required": return "yes" if o["required"] else "no"
    if t == "choices_count": return len(o["choices"])
    if t == "choice_member": return "yes" if spec["value"] in (o["choices"] or []) else "no"


def oracle_answer(spec, omodel):
    t = spec["type"]
    if t == "option_count": return len(omodel)
    if t == "flag_identify": return [n for n, v in omodel.items() if v["flag"]][0]
    o = omodel[spec["opt"]]
    if t == "default_value": return o["default"]
    if t == "required": return "yes" if o["required"] else "no"
    if t == "choices_count": return len(o["choices"])
    if t == "choice_member": return "yes" if spec["value"] in o["choices"] else "no"


# ---------------------------------------------------------------- questions
def make_question(rng, category, omodel):
    names = list(omodel)
    if category == "option_count":
        spec = {"type": "option_count"}; q = "How many options does this command list, not counting --help? Reply with a whole number."
    elif category == "flag_identify":
        spec = {"type": "flag_identify"}; q = "Which option is a flag that takes no value (no type is shown next to it)? Reply with the option name, for example --example."
    elif category == "default_value":
        opt = rng.choice([n for n in names if omodel[n]["default"] is not None])
        spec = {"type": "default_value", "opt": opt}; q = f"What is the default value of {opt}? Reply with the value only."
    elif category == "required":
        pool = [n for n in names if omodel[n]["required"]] if rng.random() < 0.5 else [n for n in names if not omodel[n]["required"]]
        opt = rng.choice(pool); spec = {"type": "required", "opt": opt}; q = f"Is the {opt} option marked as required? Reply yes or no."
    elif category == "choices_count":
        opt = rng.choice([n for n in names if omodel[n]["choices"]]); spec = {"type": "choices_count", "opt": opt}
        q = f"How many different values does {opt} accept? Reply with a whole number."
    else:
        opt = rng.choice([n for n in names if omodel[n]["choices"]]); ch = omodel[opt]["choices"]
        v = rng.choice(ch) if rng.random() < 0.5 else rng.choice([c for c in CHOICES if c not in ch])
        spec = {"type": "choice_member", "opt": opt, "value": v}; q = f'Is "{v}" one of the allowed values of {opt}? Reply yes or no.'
    return spec, q


def evidence_tokens(spec, omodel):
    t = spec["type"]
    if t == "option_count": return [n for n in omodel]
    if t == "flag_identify": return [oracle_answer(spec, omodel)]
    o = omodel[spec["opt"]]
    if t == "default_value": return [spec["opt"], str(o["default"])]
    if t == "required": return [spec["opt"]] + (["required"] if o["required"] else [])
    return [spec["opt"]] + list(o["choices"])


# ---------------------------------------------------------------- render
def render(text: str, cmd_name: str, px: int, dark: bool, blur: float):
    bg, fg, bar, green = ((15, 17, 21), (215, 218, 224), (38, 41, 48), (110, 220, 130)) if dark else ((250, 250, 250), (27, 27, 27), (222, 222, 226), (20, 130, 50))
    img = Image.new("RGB", (W, H), bg); d = ImageDraw.Draw(img); font = ImageFont.truetype(FONT, px)
    d.rectangle([0, 0, W, 56], fill=bar)
    for i, col in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]): d.ellipse([22 + i * 34, 18, 42 + i * 34, 38], fill=col)
    d.text((W // 2 - 90, 16), "terminal", font=ImageFont.truetype(FONT, 22), fill=fg)
    lh = int(px * 1.38); y = 92
    d.text((60, y), f"$ {cmd_name} --help", font=font, fill=green); y += lh * 1.2
    for line in text.splitlines():
        d.text((60, y), line, font=font, fill=fg); y += lh
    if y > H - 20: raise RuntimeError("help text does not fit in the screenshot")
    if blur: img = img.filter(ImageFilter.GaussianBlur(blur))
    return img


def ocr_ok(img, tokens):
    """Sanity check that the evidence is visible in the PNG. Dash glyphs are ignored because OCR often
    reads '--' as a single or long dash; the word itself must still be read correctly."""
    import pytesseract
    from PIL import ImageOps
    norm = lambda x: re.sub(r"[\s\-\u2012-\u2015\u2212]+", "", x)
    gray = img.convert("L")
    for im in (gray, ImageOps.invert(gray)):
        seen = norm(pytesseract.image_to_string(im, config="--psm 6"))
        if all(norm(t) in seen for t in tokens): return True, seen
    return False, seen


def to_png_bytes(img):
    b = io.BytesIO(); img.save(b, "PNG", optimize=True); return b.getvalue()


# ---------------------------------------------------------------- one task
def make_task(i: int, seed: int, use_ocr=True):
    rng = random.Random(seed * 100000 + i)
    variant = ["easy", "medium", "hard"][(i // len(CATEGORIES)) % 3]; category = CATEGORIES[i % len(CATEGORIES)]
    n_opts, px = VARIANTS[variant]
    cmd = make_command(rng, n_opts); text = help_text(cmd); om = oracle_model(cmd)
    spec, question = make_question(rng, category, om)
    ref = oracle_answer(spec, om)
    task = {"instance_id": f"click_{i + 1:03d}", "category": category, "variant": variant, "seed": seed * 100000 + i,
            "question": question, "reference_answer": ref, "answer_type": "int" if isinstance(ref, int) else "string", "_text": text, "_spec": spec, "_om": om}
    return task


def validate_task(task, img=None, use_ocr=True):
    reasons = []
    tmodel = parse_help_text(task["_text"])
    if set(tmodel) != set(task["_om"]): reasons.append("option set in the help text differs from click's parameters")
    else:
        try: ta = text_answer(task["_spec"], tmodel)
        except Exception: ta = None
        if ta != task["reference_answer"]: reasons.append(f"text-parsed answer {ta!r} != click oracle {task['reference_answer']!r}")
    ocr = None
    if use_ocr and img is not None and not reasons:
        ocr, _ = ocr_ok(img, evidence_tokens(task["_spec"], task["_om"]))
        if not ocr: reasons.append("evidence not readable by OCR in the PNG")
    return {"ok": not reasons, "reasons": reasons, "ocr_ok": ocr}


def build_pack(click_repo: str, n: int, seed: int, out: str, use_ocr=True):
    meta = load_click(click_repo); out_dir = Path(out); (out_dir / "images").mkdir(parents=True, exist_ok=True); tasks = []
    for i in range(n):
        t = make_task(i, seed); px = VARIANTS[t["variant"]][1]
        img = render(t["_text"], t["_text"].split()[1], px, dark=(i % 2 == 0), blur=0.0)
        v = validate_task(t, img, use_ocr); png = to_png_bytes(img)
        (out_dir / "images" / f"{t['instance_id']}.png").write_bytes(png)
        tasks.append({**{k: t[k] for k in ("instance_id", "category", "variant", "seed", "question", "reference_answer", "answer_type")},
                      "dataUrl": "data:image/png;base64," + base64.b64encode(png).decode(), "validation": v,
                      "source": {"help_text": t["_text"], "oracle": "click Parameter objects", "validator": "help-text parse + OCR"}})
    pack = {"meta": {**meta, "family": "cli_screenshots", "n": n, "seed": seed, "valid": sum(t["validation"]["ok"] for t in tasks)}, "tasks": tasks}
    (out_dir / "tasks.json").write_text(json.dumps(pack))
    (out_dir / "tasks_index.json").write_text(json.dumps({"meta": pack["meta"], "tasks": [{k: v for k, v in t.items() if k != "dataUrl"} for t in tasks]}, indent=1))
    return pack


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--click-repo", required=True); ap.add_argument("--n", type=int, default=30)
    ap.add_argument("--seed", type=int, default=42); ap.add_argument("--out", default="click_pack"); ap.add_argument("--no-ocr", action="store_true")
    a = ap.parse_args(); p = build_pack(a.click_repo, a.n, a.seed, a.out, not a.no_ocr)
    print(f"click {p['meta']['version']} @ {p['meta']['commit'][:12]}: {p['meta']['valid']}/{a.n} tasks valid -> {a.out}/")
