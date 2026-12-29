---
name: estack-guide
description: Use when the user asks how to use estack or which estack skill to pick. Teaches and gives a request to paste, without starting the work.
---

# Estack Guide

The user should leave knowing what to type next. Teach only: edit no files, run no checks, and invoke no other skill. When they ask for the work itself, stop guiding and start the skill that fits.

For example requests, take names from the README, file names or recent commits. Leave the source code unread, and do not look for or report bugs. That is the work of the skill you recommend.

## 1. See what is installed

Read the `name` and `description` of every `../*/SKILL.md` beside this skill. Those files are the only source for what exists and what it does. Never recommend a skill from memory.

- The folder can hold skills from other projects. When the project has a `skills-lock.json`, keep the ones whose source is `EricTsai83/estack`.
- A skill that fits but is missing: say so and give `npx skills add EricTsai83/estack --skill <name> --copy`.
- When recommending Factory, check for architect, diagnose-locally, prototype and statechart alongside it. List any missing dependencies with the installation instructions.
- This skill is the only one there: work from the [README](https://github.com/EricTsai83/estack#pick-a-skill), or give that link when you cannot open it.

## 2. Answer the question they have

**They have a goal.** Pick one skill. Open its `SKILL.md` to confirm where it stops and what it needs, then reply with:

1. The skill, and the one reason it fits this goal.
2. A request to paste, in their language and about their case. Include the limit they care about, such as "keep it local" or "don't merge".
3. Where it stops, and which decisions stay with them.
4. A tool it needs, such as the GitHub CLI or T3 Code, only when it needs one.

Name a second skill only when one fact about their situation would change the pick, and say what that fact is.

**They have no goal yet.** Give a tour of at most six skills in three groups: change code, review and deliver, understand the work. Give each skill one line on when to use it, with a request to paste. Close by asking what they want to do first.

**They ask how one skill works or how two differ.** Read those files. Answer with one concrete example and the point where the two part ways.

Say once that plain requests work and slash commands are optional.

**In Codex**, when the project's `AGENTS.md` never mentions `factory`, add that Codex often skips it without the [routing rules](https://github.com/EricTsai83/estack/blob/main/AGENTS.md) and offer to add them. Skip this in other tools.

## 3. Keep close choices apart

| Choice | What decides it |
|---|---|
| `factory` or `diagnose-locally` | An explicit local diagnosis starts directly. A bug fix starts in Factory, which also supports local-only delivery. |
| `factory` or `prototype` / `architect` | Whether they want it built, or only want designs or types to compare |
| `review-loop`, `council` or `interrogate` | One reviewer until it is clean, several scores, or attempts to break it |
| `file-pr`, `babysit-pr` or `ship` | Open the PR, watch an open one, or handle everything while they are away |
| `explain` or `catch-up` | How the code works, or where earlier work stands and whether to resume |

**Reply:** the recommendation or tour itself in the user's language, short enough to read in a minute. End there and wait.
