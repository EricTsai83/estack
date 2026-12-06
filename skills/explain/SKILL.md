---
name: explain
description: Explain how part of this codebase works, or why it is built that way, from the code and its history, so the user understands it. Use when the user asks how something works, why it is this way, what a change or file does, or says they do not follow it.
---

# Explain

The goal is that the user understands it, not that anything changes. Change no files. Reading, searching, and running a read-only command or a test to show the behavior are fine.

## 1. Pin the question

Read from the conversation why the user is asking (about to change it, reviewing it, debugging it, new to it) and what they already know. Put the depth where the question is and skip what they plainly know. When the question could mean two things, say in one line which one you are answering and go on; the user can redirect.

Done when you can name the one to three things the user should walk away understanding.

## 2. How it works: read the code

Trace the path the question is about: where it starts, the code that runs, where the state lives and who changes it, and what it returns or writes. When that means reading across many files, explore with a read-only subagent and keep only its findings in this thread.

Done when you can walk one concrete case through it, citing each step as `path:line`.

## 3. Why it is this way: read the record

Run this when the question is "why", or when the code has a part that would surprise a reader. The code shows what was built; the record shows why.

- `git log -S '<identifier>'`, `git log --follow <file>`, and `git blame` on the lines in question find the commits that introduced and changed them.
- The pull requests behind those commits (`gh pr view <n> --comments`) hold the discussion.
- The project's design docs, ADRs, and dated decisions hold the reasons that outlived a single PR.

Cite what the authors wrote. Mark your own reasoning as inferred. Say what the record does not answer.

Done when every reason you give has a source or an "inferred" mark.

## 4. Explain it

- **Name it first.** Say what the thing is in general terms, with its common name when it has one ("this is a write-ahead log"), then tie it to this code ("here, the recorder uses it to …").
- **Each part by the problem it solves,** then how it works. Walk one concrete case ("when the user presses Save, …") instead of listing functions and constants.
- **Smallest complete answer first:** a few sentences, then stop and name the one or two threads worth going deeper on. Add layers when the user asks.
- **Build pictures up.** Draw a text diagram in a code block when a picture lands faster than words. For three or more moving parts, draw a short series where each diagram redraws the last and adds one part, so the user watches the system assemble.
- **One name per concept,** kept from start to end. Plain spoken sentences, without framing labels such as "key insight" or "TL;DR".

When the user asks to keep an explanation as an article, call the Skill tool with `to-html`. What is worth keeping is the user's call, so do not offer it.

**Reply:** the explanation itself, never a report of what you did.
