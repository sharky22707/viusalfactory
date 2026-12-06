# ProofGrid-Audit Web (pure HTML/CSS/JS)
Static site: generate synthetic 1920x1080 scenes, validate them by re-decoding pixels, then battle 3 different AI agents (OpenRouter only) and compare them head-to-head.

## Run locally
Open `index.html` in a browser, or `python -m http.server 8000` and visit http://localhost:8000

## Put it online (free, no server)
- **GitHub Pages:** push this folder to a repo, Settings > Pages > Deploy from branch (root).
- **Netlify:** drag the folder onto app.netlify.com/drop.
- **Vercel:** `vercel --prod` in this folder.

## API key
Bring-your-own-key. Each visitor pastes their own OpenRouter key; it goes only from their browser to openrouter.ai.
Never commit a key. Use a key with a spending limit. (grep -r "sk-or-" . must return nothing.)
A public demo that spends YOUR credits needs a server-side proxy (e.g. a Cloudflare Worker holding the key with rate limits).

## Image family 2: CLI screenshots from pallets/click
`pipeline/click_factory.py` builds random commands with the REAL click library, renders their `--help` output as 1920x1080 terminal screenshots, and writes `click_pack/` (PNGs + `tasks.json`).
- Repo: https://github.com/pallets/click, version **8.6.0.dev** (main), commit `08b803cf32ceb2ae6a772c62d5da42757a897d44`, BSD-3-Clause, Python >=3.11 (builds and passes its own pytest suite: 2628 passed). License copy: `third_party/click-LICENSE.txt`.
- Oracle: answers are read from click's `Option` objects. Validator: answers re-derived from the rendered help TEXT, plus an OCR check on the PNG. A task is valid only if all agree.
- Setup: `git clone https://github.com/pallets/click ../repos/click && git -C ../repos/click checkout 08b803cf32ceb2ae6a772c62d5da42757a897d44`, `pip install pillow pytesseract pytest` (needs the `tesseract` binary).
- Generate: `python pipeline/click_factory.py --click-repo ../repos/click --n 30 --seed 42 --out click_pack`
- Test (incl. mutation tests): `pytest tests/test_click_factory.py`
- In the web app: Generate tab > "Load click pack" (needs a static host or `python -m http.server`; from file:// use the file chooser).

## Filters
**Question type** (counting, attribute, required, ...) and **Difficulty** (easy, medium, hard) filter every results screen and decide which tasks the Arena battle uses. They are hidden on Generate and About.
