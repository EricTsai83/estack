"""Run one Codex request in a fresh checkout with project-local skills."""
from contextlib import contextmanager
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

from routing import ROOT


@contextmanager
def checkout(skills):
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp)
        subprocess.run(["bash", str(ROOT / "evals/_fixtures/cart.sh")], cwd=repo, check=True)
        shutil.copytree(skills, repo / ".agents/skills")
        with (repo / ".git/info/exclude").open("a") as exclude:
            exclude.write("\n.agents/\n")
        yield repo


def run_codex(repo, prompt, sandbox):
    result = subprocess.run([
        "codex", "exec", "--no-subagents", "--ephemeral", "--ignore-user-config",
        "-m", "gpt-6.3-astra", "-s", sandbox, "-C", str(repo), "--json", "-",
    ], text=True, input=prompt, capture_output=True, timeout=300)
    if result.returncode:
        raise RuntimeError(result.stderr[-400:] or result.stdout[-400:])
    commands, answer = [], ""
    for line in result.stdout.splitlines():
        event = json.loads(line)
        if event["type"] != "item.completed":
            continue
        item = event["item"]
        if item["type"] == "command_execution":
            commands.append(item)
        elif item.get("phase") == "final_answer":
            answer = item["text"]
    return commands, answer
