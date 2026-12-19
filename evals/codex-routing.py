#!/usr/bin/env python3
"""Check which skill body Codex reads for a plain-language request."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import shutil
import tempfile

from codex_runner import checkout, run_codex
from routing import ROOT, REQUESTS, prepare


def check(job):
    skills, name, prompt, unprompted = job
    with checkout(skills) as repo:
        if not unprompted:
            (repo / "AGENTS.md").write_text(
                "This is a read-only routing test. Stop after loading the first matching skill. "
                "Do not execute the workflow, delegate or contact external services."
            )
        commands, _ = run_codex(repo, prompt, "read-only")
    # Codex opens SKILL.md using shell tools. A header listing or a final answer
    # guessing the skill name does not count as reading the marked body.
    loaded = []
    for item in commands:
        loaded.extend(re.findall(r"Reply with exactly LOADED-([a-z-]+) and stop\.", item["aggregated_output"]))
    passed = set(loaded) == {name}
    print(name, "PASS" if passed else f"FAIL: read {loaded}", flush=True)
    return dict(skill=name, prompt=prompt, loaded=loaded, passed=passed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lang", choices=["en", "zh"], default="zh")
    parser.add_argument("--case", choices=REQUESTS, help="Run a single skill's prompt")
    parser.add_argument("--unprompted", action="store_true", help="Omit the test-only stop instruction")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("-j", type=int, default=4)
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("At least one run is required")
    with tempfile.TemporaryDirectory() as tmp:
        prepare(Path(tmp))
        skills = Path(tmp) / "skills"
        for skill in skills.iterdir():
            shutil.copytree(ROOT / "skills" / skill.name / "agents", skill / "agents")
        names = [args.case] if args.case else REQUESTS
        jobs = [(skills, name, REQUESTS[name][1 if args.lang == "zh" else 0], args.unprompted)
                for name in names] * args.runs
        with ThreadPoolExecutor(args.j) as pool:
            results = list(pool.map(check, jobs))
    label = f"{args.lang}-{args.case}" if args.case else args.lang
    out = ROOT / "evals/results" / f"codex-{'unprompted-' if args.unprompted else ''}{label}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(results, indent=2, ensure_ascii=False))
    return int(not all(r["passed"] for r in results))


if __name__ == "__main__":
    raise SystemExit(main())
