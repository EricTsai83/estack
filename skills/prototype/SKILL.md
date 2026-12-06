---
name: prototype
description: Build 2-3 throwaway prototypes outside the repository so the user can compare designs, on its own, outside the factory route. Use only when the user asks for a prototype by name, such as "prototype this" or /prototype.
---

<!-- Generated from skills/factory/stations/prototype.md by scripts/sync-stations.py. Edit the station, then run the script. -->

# Prototype

The user asked for this skill by name, so it runs on its own, outside the `factory` route: do not call `factory`. The project's own instructions (AGENTS.md, CLAUDE.md, CONTRIBUTING, a testing or PR policy, CI) outrank this file. When the work changes code, prove it with the `prove-it` skill when it is installed, and commit, push, or open a PR only when the user asks.

**You own the design decision, not the code. The prototype is a throwaway instrument. The real build follows the decision.**

Here the usual "smallest change" and verification bar invert. Speed over polish, code quality does not matter, no planning. The rigor is in picking the right design cheaply. Propose variations the user didn't ask for, throw an approach away and try another. In a scope trade-off, choose the user's experience over implementation convenience: fewer features, each finished.

1. Scope the decision the prototype exists to make: which layout, which interaction, which density, or for an empirical fork which behavior, timing, or approach. No decision means no prototype.
2. Gather references when the design space is open. Search for prior art, summarize a moodboard of themes, palettes, and layouts, let the user pick directions before building. Skip when the direction is set.
3. Build throwaway in an isolated scratch dir, separate from production source and outside the repository. For a visual decision, vanilla HTML/CSS/JS or the lightest stack that renders the idea, CDN deps, a dev server with hot reload. For a behavioral or timing decision, the smallest script that exercises the question. No production framework, no tests, no abstractions.
4. When comparing alternatives, build them behind one switcher (buttons or a keypress), each variant labeled: two or three competing prototypes compared side by side, before committing to one.
5. Verify on the matching surface. For a visual decision, screenshot each variant and drive the interaction. For a behavioral or timing decision, observe the thing you are deciding by logging the timing, printing the output, or watching the render. The observation is the test here, not an assertion.
6. Present alternatives, tradeoffs, and a recommendation. The output is the decision plus the throwaway artifact, not shippable code. Record the chosen direction in the work's issue, or in your reply when it has none, so the shape is settled before code.

**Reply:** the variants explored, the evidence (screenshots for a visual decision, the observed output or timing for a behavioral one), tradeoffs, your recommendation, and the scratch path. Say plainly that the prototype is throwaway.

<!-- From poteto-mode's prototype playbook in pstack by Lauren Tan (MIT, see LICENSE). -->
