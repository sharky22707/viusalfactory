"""Offline tests for the click task factory (no network, no AI model, no API key).
Set CLICK_REPO to a checkout of pallets/click (default: ../repos/click)."""
import os, sys
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parent.parent
REPO = os.environ.get("CLICK_REPO", str(ROOT.parent / "repos" / "click"))
pytestmark = pytest.mark.skipif(not (Path(REPO) / "src" / "click").exists(), reason="click repo not found; set CLICK_REPO")
sys.path.insert(0, str(ROOT / "pipeline"))


@pytest.fixture(scope="module")
def cf():
    import click_factory
    click_factory.load_click(REPO)
    return click_factory


def test_uses_repo_click_not_site_packages(cf):
    assert Path(cf.click.__file__).resolve().is_relative_to(Path(REPO).resolve())


def test_every_task_valid_with_ocr(cf):
    for i in range(12):
        t = cf.make_task(i, 7)
        img = cf.render(t["_text"], t["_text"].split()[1], cf.VARIANTS[t["variant"]][1], dark=True, blur=0)
        assert img.size == (1920, 1080)
        v = cf.validate_task(t, img, use_ocr=True)
        assert v["ok"], (t["instance_id"], v)


def test_same_seed_same_tasks(cf):
    a = [(t["question"], t["reference_answer"], t["_text"]) for t in (cf.make_task(i, 3) for i in range(12))]
    b = [(t["question"], t["reference_answer"], t["_text"]) for t in (cf.make_task(i, 3) for i in range(12))]
    assert a == b


def test_oracle_and_text_parse_agree_on_many_tasks(cf):
    for i in range(120):
        t = cf.make_task(i, 11)
        assert cf.validate_task(t, use_ocr=False)["ok"], t["instance_id"]


# ---- mutation tests: deliberately broken tasks must be caught
def test_mutation_wrong_reference_answer_is_caught(cf):
    t = cf.make_task(0, 5)            # default_value task
    t["reference_answer"] = "999999"
    assert not cf.validate_task(t, use_ocr=False)["ok"]


def test_mutation_edited_help_text_is_caught(cf):
    t = cf.make_task(0, 5)
    t["_text"] = t["_text"].replace("[default:", "[default: 000", 1)
    assert not cf.validate_task(t, use_ocr=False)["ok"]


def test_mutation_missing_option_line_is_caught(cf):
    t = cf.make_task(4, 5)            # option_count task
    lines = t["_text"].splitlines(); idx = next(k for k, l in enumerate(lines) if l.startswith("  --") and "--help" not in l)
    t["_text"] = "\n".join(lines[:idx] + lines[idx + 1:])
    assert not cf.validate_task(t, use_ocr=False)["ok"]


def test_mutation_blank_image_fails_ocr(cf):
    from PIL import Image
    t = cf.make_task(0, 5)
    assert not cf.validate_task(t, Image.new("RGB", (1920, 1080), "black"), use_ocr=True)["ok"]
