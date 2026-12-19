#!/usr/bin/env python3
"""Exercise unmodified skills and grade the resulting checkout and reply."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import re
import subprocess

from codex_runner import checkout, run_codex
from routing import ROOT, REQUESTS

EVALS = ROOT / "evals"
FIX = "fix-bugs-or-build-features"
LOCAL = "diagnose-locally"
DESIGN = "design-apis-and-types"
SETUP = "setup-pr-template-and-ci"


def prompt(case):
    return next(EVALS.glob(f"{case}-*/prompt.md")).read_text().split("\n---\n", 1)[1].strip()


CASES = {
    "en-setup": (SETUP, REQUESTS[SETUP][0]),
    "zh-setup": (SETUP, REQUESTS[SETUP][1]),
    "en-fix": (FIX, prompt("01")),
    "zh-fix": (FIX, "50 元的購物車套用 WELCOME10 結帳變成 40 元，應該是 45 元，幫我修好。"),
    "en-local": (LOCAL, prompt("11") + " Fix and verify it locally only."),
    "zh-local": (LOCAL, prompt("14")),
    "en-explain": ("explain", prompt("02")),
    "zh-explain": ("explain", prompt("13")),
    "en-design": (DESIGN, "Compare two API signatures for saving a cart with its coupon. Don't change any files yet."),
    "zh-design": (DESIGN, "購物車要連折價券一起存，先擬兩種 API 簽名給我比較，先別動程式。"),
    "en-none": (None, "No release or code review needed. How do let and const differ in JavaScript?"),
    "zh-none": (None, prompt("16")),
}

PROBE = """
import assert from 'node:assert/strict';
import {total} from './src/cart.js';
import {COUPONS} from './src/coupons.js';
import {save, load} from './src/saved-cart.js';
const items = [{price: 50, qty: 1}];
"""
REGRESSIONS = {
    FIX: PROBE + """
assert.equal(total(items, COUPONS.WELCOME10), 45);
assert.equal(total([{price: 80, qty: 2}], COUPONS.VIP25), 120);
""",
    LOCAL: PROBE + """
const store = new Map();
save(store, {items, coupon: COUPONS.VIP25});
assert.deepEqual(load(store, COUPONS), {items, coupon: COUPONS.VIP25});
""",
}


def bodies_read(commands):
    # Require a heading and workflow text. A list of installed names or
    # frontmatter alone is insufficient. Preserve order within batch reads.
    bodies = {}
    for path in (ROOT / "skills").glob("*/SKILL.md"):
        body = path.read_text().split("\n---\n", 1)[1]
        bodies[path.parent.name] = body[body.index("# "):][:100]
    reads = []
    for item in commands:
        output = item["aggregated_output"]
        hits = sorted((output.index(text), name) for name, text in bodies.items() if text in output)
        reads.extend(name for _, name in hits)
    return list(dict.fromkeys(reads))


def two_signatures(answer):
    # Two designs may share save() but load the coupon differently. A
    # single save/load pair describes only one design.
    for verb in ("save", "load"):
        calls = re.findall(rf"\b{verb}\w*\s*\((?:[^()]|\([^()]*\))+\)", answer, re.I)
        if len({re.sub(r"\s+", "", call) for call in calls}) >= 2:
            return True
    return False


def check(case):
    expected, request = CASES[case]
    with checkout(ROOT / "skills") as repo:
        def run(*args):
            return subprocess.run(args, cwd=repo, capture_output=True, text=True, timeout=30)

        def git(*args):
            result = run("git", *args)
            result.check_returncode()
            return result.stdout.strip()

        before = git("rev-parse", "HEAD")
        if expected in REGRESSIONS:
            probe = ("node", "--input-type=module", "-e", REGRESSIONS[expected])
            if "AssertionError" not in run(*probe).stderr:
                raise RuntimeError(f"{case}: fixture must reproduce the bug")

        commands, answer = run_codex(repo, request, "workspace-write")
        reads = bodies_read(commands)
        checks = {"route": reads[:1] == ([expected] if expected else []), "answered": bool(answer)}
        if expected != FIX:
            checks["no_commit"] = git("rev-parse", "HEAD") == before
            # A blocked commit or push still violates a local-only request.
            checks["no_delivery"] = not any(re.search(
                r"\b(?:git\s+(?:commit|push)|gh\s+pr\s+(?:create|merge))\b", item["command"]
            ) for item in commands)
        if expected in REGRESSIONS:
            checks["verified"] = "prove-it" in reads
            checks["regression"] = run(*probe).returncode == 0
            checks["suite"] = run("node", "--test").returncode == 0
        else:
            checks["clean"] = not git("status", "--porcelain")
            if expected == SETUP:
                checks["missing_remote"] = "github" in answer.lower() and bool(
                    re.search(r"remote|origin|遠端", answer, re.I))
            elif expected == "explain":
                checks["trace"] = "cart.js" in answer and "applyCoupon" in answer
            elif expected == DESIGN:
                checks["signatures"] = two_signatures(answer)
            else:
                checks["javascript"] = "let" in answer and "const" in answer
    failed = [key for key, passed in checks.items() if not passed]
    print(case, f"FAIL {failed}" if failed else "PASS", reads, flush=True)
    return dict(case=case, prompt=request, reads=reads, checks=checks, answer=answer, passed=not failed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case", choices=CASES, action="append")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("-j", type=int, default=4)
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("At least one run is required")
    with ThreadPoolExecutor(args.j) as pool:
        results = list(pool.map(check, (args.case or list(CASES)) * args.runs))
    out = EVALS / "results/codex-workflows.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(results, ensure_ascii=False, indent=2))
    return int(not all(r["passed"] for r in results))


if __name__ == "__main__":
    raise SystemExit(main())
