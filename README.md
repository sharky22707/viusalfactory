# ProofGrid-Audit

**A visual benchmarking and evaluation platform for multimodal AI models.**

ProofGrid-Audit tests whether vision-capable AI models can correctly read what is
actually visible in an image, and verifies every reference answer independently of
the model being tested.

## Why

AI models can misread numbers in screenshots, miss command-line options, confuse
similar objects, or give answers that sound right but aren't supported by the image.
Most benchmarks test knowledge or reasoning. ProofGrid-Audit tests visual grounding.

## How it works

1. Generate an image and a question from a seeded random world state.
2. Compute the reference answer with an independent oracle (never the AI model).
3. Validate that the rendered image really supports that answer.
4. Send the image and question to multiple vision models through OpenRouter.
5. Score responses deterministically and explore results in the dashboard.

Models never receive the world state, reference answers, difficulty labels or
generator specs, which prevents answer leakage.

## Two task families

**Synthetic grid scenes (JavaScript, Canvas API)**
- 1920x1080 images on a 16x9 grid with colored circles and squares
- Categories: counting, attribute identification, spatial reasoning, relationships
- Difficulty by confounder count: easy (3), medium (8), hard (16)
- Validation: pixels are decoded back into objects and the oracle is re-run

**CLI terminal screenshots (Python, Click, Pillow)**
- Real `--help` output from randomly generated `pallets/click` commands
- Categories: default_value, required, choices_count, choice_member,
  option_count, flag_identify
- Difficulty by option count and font size: easy (4, 34px), medium (6, 26px), hard (8, 20px)
- Validation: Click-object oracle, independent help-text parser, and Tesseract OCR
- Included sample pack: 30 validated tasks (seed 42)

## Dashboard

Generate, Arena (live evaluation), Head-to-Head, Stats, Instances, Failures,
Baselines and About & Validation views. Includes retry with exponential backoff,
model catalog checks, and CSV / raw-response export.

Baselines (offline mock, text-only shortcut, shuffled image) check that tasks
genuinely require the image.

## Tech stack

HTML5, CSS3, JavaScript (Canvas, Fetch), OpenRouter API, Python 3.11+, Click,
Pillow, pytesseract / Tesseract, pytest (including mutation tests for the validators).

## Project structure

    index.html, styles.css
    js/            app.js, generator.js, evaluator.js
    pipeline/      click_factory.py
    click_pack/    tasks.json, tasks_index.json, images/
    tests/         test_click_factory.py
    third_party/   click-LICENSE.txt

## Quick start

1. Clone `pallets/click` separately (the pipeline expects a local checkout).
2. Install Python dependencies and the Tesseract executable.
3. Run `pytest tests/` to validate the pipeline.
4. Open `index.html`, add your own OpenRouter API key in the Arena tab, pick
   models, and run an evaluation.

> Your API key is used only from the browser and is never stored in the repo.

## Limitations and roadmap

- Results live in browser memory; export CSV/JSON to keep them.
- No backend: requests go from the browser directly to OpenRouter.
- Planned: persistent storage (SQLite), C++ oracle, larger and more
  balanced datasets, confidence intervals and significance testing.

## License

Third-party: Click is BSD-3-Clause (see `third_party/click-LICENSE.txt`).


<img width="1287" height="876" alt="image" src="https://github.com/user-attachments/assets/81e75c54-4580-4c81-b978-3189150be5fe" />

<img width="1236" height="837" alt="image" src="https://github.com/user-attachments/assets/f550dc82-25e3-40d5-993e-6c8ab85367ed" />

<img width="1257" height="870" alt="image" src="https://github.com/user-attachments/assets/1b3bf649-1bcd-4466-90ae-b4e3192e8886" />

<img width="1252" height="857" alt="image" src="https://github.com/user-attachments/assets/dccb6e5f-e5e7-420c-a9fe-6492360e4c6e" />



