#!/usr/bin/env python3
"""Generate the standalone station skills from factory's stations.

skills/factory/stations/ is the one source. Each station also ships as its own
skill (skills/<name>/) that runs outside the factory route when the user names
it. Edit the station, then run this script; `--check` fails when a generated
skill is out of date.
"""
import filecmp
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATIONS = ROOT / "skills" / "factory" / "stations"
SKILLS = ROOT / "skills"

STANDALONE = (
    "The user asked for this skill by name, so it runs on its own, outside the "
    "`factory` route: do not call `factory`. The project's own instructions "
    "(AGENTS.md, CLAUDE.md, CONTRIBUTING, a testing or PR policy, CI) outrank "
    "this file. When the work changes code, prove it with the `prove-it` skill "
    "when it is installed, and commit, push, or open a PR only when the user asks."
)

SPECS = {
    "diagnose": {
        "source": "diagnose.md",
        "title": "Diagnose",
        "description": (
            "Find and fix the root cause of a bug from a reproducible signal, on its own, "
            "outside the factory route. Use only when the user asks for diagnose by name, "
            "such as \"diagnose this\" or /diagnose."
        ),
        "display": "Diagnose",
        "short": "Find a bug's root cause from a red loop",
        "replace": [
            (
                "Run the same loop: it is now green. The rest of the proof is the factory's Prove step.",
                "Run the same loop: it is now green. Then call the Skill tool with `prove-it` for the "
                "rest of the change; if it is not installed, run the project's checks for the touched "
                "area and report what ran.",
            ),
        ],
        "reply": "What was broken, the root cause, the fix, and the loop's red output before and green output after, verbatim.",
    },
    "shape-first": {
        "source": "shape-first.md",
        "title": "Shape First",
        "description": (
            "Settle the shape of a change as types, signatures, and module boundaries before "
            "writing logic, on its own, outside the factory route. Use only when the user asks "
            "for shape-first by name, such as \"shape-first this\" or /shape-first."
        ),
        "display": "Shape First",
        "short": "Sketch two shapes as types and pick one",
        "replace": [
            (
                "also gets a statechart: read `statechart/statechart.md` in this folder.",
                "also gets a statechart: call the Skill tool with `statechart`. If it is not "
                "installed, write the states and transitions as a table and check each transition "
                "against the rules by hand.",
            ),
        ],
        "reply": "The systems the change touches, the two shapes, the one you picked and why the other lost, and what changes in each system.",
    },
    "prototype": {
        "source": "prototype.md",
        "title": "Prototype",
        "description": (
            "Build 2-3 throwaway prototypes outside the repository so the user can compare "
            "designs, on its own, outside the factory route. Use only when the user asks for a "
            "prototype by name, such as \"prototype this\" or /prototype."
        ),
        "display": "Prototype",
        "short": "Compare 2-3 throwaway designs before building",
        "license": "prototype.LICENSE",
        "replace": [("(MIT, see prototype.LICENSE)", "(MIT, see LICENSE)")],
        "reply": None,  # the station ends with its own Reply
    },
    "statechart": {
        "source": "statechart/statechart.md",
        "title": "Statechart",
        "description": (
            "Check a state flow with a TLA+ model and draw it as a Mermaid statechart, with the "
            "shortest path to each broken rule, on its own, outside the factory route. Use only "
            "when the user asks for a statechart by name, or /statechart."
        ),
        "display": "Statechart",
        "short": "Model-check a state flow and chart it",
        "tree": "statechart",
        "replace": [
            ("<skill dir>/scripts", "<this skill's folder>/scripts"),
        ],
        "reply": None,  # the station ends with its Hand off section
    },
}


def body_of(name: str, spec: dict) -> str:
    text = (STATIONS / spec["source"]).read_text()
    lines = text.splitlines()
    assert lines[0].startswith("# Station:"), f"{spec['source']}: first line must be '# Station: ...'"
    # Line 3 is the station's "How to ..." intro; the skill's description replaces it.
    rest = "\n".join(lines[3:]).lstrip("\n")
    for old, new in spec["replace"]:
        assert old in rest, f"{spec['source']}: '{old[:50]}' not found"
        rest = rest.replace(old, new)
    out = [
        "---",
        f"name: {name}",
        f"description: {spec['description']}",
        "---",
        "",
        f"<!-- Generated from skills/factory/stations/{spec['source']} by scripts/sync-stations.py. Edit the station, then run the script. -->",
        "",
        f"# {spec['title']}",
        "",
        STANDALONE,
        "",
        rest.rstrip("\n"),
    ]
    if spec["reply"]:
        out += ["", f"**Reply:** {spec['reply']}"]
    return "\n".join(out) + "\n"


def openai_yaml(name: str, spec: dict) -> str:
    return (
        "interface:\n"
        f"  display_name: \"{spec['display']}\"\n"
        f"  short_description: \"{spec['short']}\"\n"
        f"  default_prompt: \"Use ${name} on this.\"\n"
    )


def build(dest: Path) -> None:
    for name, spec in SPECS.items():
        d = dest / name
        if "tree" in spec:
            shutil.copytree(STATIONS / spec["tree"], d, ignore=shutil.ignore_patterns("statechart.md", "node_modules"))
        d.mkdir(parents=True, exist_ok=True)
        if "license" in spec:
            shutil.copyfile(STATIONS / spec["license"], d / "LICENSE")
        (d / "SKILL.md").write_text(body_of(name, spec))
        (d / "agents").mkdir(exist_ok=True)
        (d / "agents" / "openai.yaml").write_text(openai_yaml(name, spec))


def same_tree(a: Path, b: Path) -> bool:
    cmp = filecmp.dircmp(a, b)
    if cmp.left_only or cmp.right_only or cmp.diff_files or cmp.funny_files:
        return False
    return all(same_tree(a / s, b / s) for s in cmp.common_dirs)


def main() -> int:
    check = "--check" in sys.argv[1:]
    with tempfile.TemporaryDirectory() as tmp:
        build(Path(tmp))
        stale = [n for n in SPECS if not (SKILLS / n).exists() or not same_tree(Path(tmp) / n, SKILLS / n)]
        if check:
            for n in stale:
                print(f"skills/{n} is out of date: run scripts/sync-stations.py")
            return 1 if stale else 0
        for n in SPECS:
            if (SKILLS / n).exists():
                shutil.rmtree(SKILLS / n)
            shutil.copytree(Path(tmp) / n, SKILLS / n)
            print(f"wrote skills/{n}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
