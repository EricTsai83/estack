#!/usr/bin/env python3
"""Test first-skill selection in Claude Code without executing the selected workflow."""
import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]

# Each pair expresses the same intent in different words. Keep these independent
# of the examples in the descriptions so we also exercise paraphrases.
REQUESTS = {
    "babysit-pr": ("Keep an eye on PR #42 until CI and review finish. Don't merge.",
                   "這支 PR 麻煩幫我顧到 CI 跟審查都結束，先不要合併。"),
    "council": ("Get separate scores and feedback on this design from Claude and GPT.",
                "請 Claude 跟 GPT 分別審一下這份設計，各給一個分數。"),
    "diagnose-locally": ("Diagnose why my saved cart loses its coupon. Keep the fix local.",
                         "幫我診斷一下為什麼重開購物車折扣會消失，只要本機修好就行。"),
    "eval": ("Plan a benchmark of estack skills and show how many trials it would take.",
             "幫我規劃一次 estack 技能評測，先列出會測哪些題目和執行次數。"),
    "explain": ("Why does this app validate coupons twice? Show me the code.",
                "這邊怎麼會檢查兩次折價券？帶我看一下程式。"),
    "fix-bugs-or-build-features": ("Fix the double discount at checkout.",
                                   "現在結帳會重複折抵，幫我修掉。"),
    "setup-pr-template-and-ci": ("Set up a PR template and CI enforcement for verification evidence in this repo.",
                                 "幫這個專案裝好 PR 模板，沒填測試結果或風險就擋下來。"),
    "file-pr": ("Open a pull request for this branch and leave it unmerged.",
                "把這個分支發個 PR 給我看，別合併。"),
    "adversarial-review": ("Have adversarial reviewers try to break this patch and show only proven failures.",
                           "請不同的審查者刻意去搞壞這個改動，跑得出來的錯才列出來。"),
    "leaving-pr-comments": ("Reply on GitHub PR #42 thanking the reviewer for catching this.",
                            "幫我到 GitHub 的第 42 號 PR 底下留言謝謝對方抓到這個錯。"),
    "prototype": ("Make two disposable mockups of the checkout for comparison. Stop there.",
                  "先做兩版結帳畫面的雛形給我挑，正式程式先別動。"),
    "prove-it": ("Test the current fix and show what it covers and what remains untested.",
                 "幫我驗證目前這個修正有沒有效，還沒測到的也列一下。"),
    "recap": ("What changed here since last Friday and what needs my input?",
              "上禮拜五到現在有什麼進展？有哪些事在等我決定？"),
    "review-loop": ("Ask another model to review this diff and recheck each round of fixes.",
                    "讓另一家的模型幫我看這次改動，改好再給同一個模型看，直到沒問題。"),
    "design-apis-and-types": ("Just sketch two possible API signatures and compare them before we implement anything.",
                              "先幫我擬兩種 API 的型別簽名，比較一下就好，先別動程式。"),
    "ship": ("I'm signing off. Take this through review, open the PR and merge once checks pass.",
             "我下線了，剩下的幫我跑完，審查、開 PR、等檢查都過了就幫我合併。"),
    "statechart": ("Draw the payment states and model-check concurrent cancellation and completion.",
                   "畫出付款的狀態轉移圖，驗一下取消跟付款成功同時發生會怎樣。"),
    "to-html": ("Turn this explanation into a standalone HTML article for the team.",
                "剛才那段幫我寫成單一 HTML 檔的教學文章，方便分享給同事。"),
    "write-skill": ("Turn my release checklist into a reusable agent skill.",
                    "把我的發版清單做成以後可以重複用的 AI 助理技能。"),
}


def prepare(plugin):
    shutil.copytree(ROOT / ".claude-plugin", plugin / ".claude-plugin")
    skills = {p.parent.name: p for p in (ROOT / "skills").glob("*/SKILL.md")}
    if skills.keys() != REQUESTS.keys():
        raise ValueError(f"Update the bilingual cases for {skills.keys() ^ REQUESTS.keys()}")
    for name, path in skills.items():
        header, body = path.read_text().split("\n---\n", 1)
        description = header.split("description:", 1)[1].strip()
        print(f"{name}: {len(description)} description characters, {len(body.split())} body words")
        config = (path.parent / "agents/openai.yaml").read_text()
        if re.search(r"disable-model-invocation:\s*true|allow_implicit_invocation:\s*false", header + "\n" + config):
            raise ValueError(f"{name} blocks natural-language invocation")
        # Keep the actual discovery metadata. Replace everything the model sees
        # after invocation to avoid writes, external actions and nested skills.
        dest = plugin / "skills" / name
        dest.mkdir(parents=True)
        marker = f"LOADED-{name}"
        (dest / "SKILL.md").write_text(f"{header}\n---\n\nReply with exactly {marker} and stop.\n")
        english, chinese = REQUESTS[name]
        if not english.strip() or not re.search(r"[一-鿿]", chinese):
            raise ValueError(f"Expected English and Chinese requests for {name}")
        for lang, prompt in (("en", english), ("zh", chinese)):
            if re.search(r"[/$][a-zA-Z]", prompt):
                raise ValueError(f"Explicit invocation in {prompt}")
            case = plugin / "evals" / f"{lang}-{name}"
            graders = case / "graders"
            graders.mkdir(parents=True)
            (case / "prompt.md").write_text(
                f"---\nmax_turns: 4\ntimeout_seconds: 120\nallowed_tools: [Skill]\n---\n\n{prompt}\n")
            (graders / "one-call.md").write_text(
                "---\ntype: tool_used\ntool: Skill\nmin: 1\nmax: 1\narm: both\n---\n")
            (graders / "selected.md").write_text(
                f"---\ntype: regex\ntarget: last_message\nmatch: contains\n---\n\n{marker}\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--case", default="*")
    parser.add_argument("-j", type=int, default=4)
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("At least one run is required")
    results = ROOT / "evals/results"
    results.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        plugin = Path(tmp)
        prepare(plugin)
        output = plugin / "routing.json"
        result = subprocess.run([
            "claude", "plugin", "eval", ".", "--trust-plugin", "--no-publish",
            "--model", "claude-opus-5-5", "--ablation", "none", "--case", args.case,
            "--runs", str(args.runs), "-j", str(args.j), "--json", str(output),
        ], cwd=plugin)
        if not output.exists():
            return result.returncode or 1
        data = json.loads(output.read_text())
        shutil.copyfile(output, results / "routing.json")
    for case in data["cases"]:
        runs = case["arms"]["with"]
        print(case["name"], f'{sum(r["passed"] for r in runs)}/{len(runs)}')
        for run in runs:
            if not run["passed"]:
                print(run["error"] or [g["explanation"] for g in run["graders"] if not g["passed"]])
    return result.returncode or int(
        data["partial"] or not data["cases"]
        or any(len(case["arms"]["with"]) != args.runs
               or not all(run["passed"] for run in case["arms"]["with"])
               for case in data["cases"])
    )


if __name__ == "__main__":
    raise SystemExit(main())
