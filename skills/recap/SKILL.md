---
name: recap
description: Catch the user up in under a minute on where work stands, what changed, and what waits on them. Use when the user returns to a thread or task after time away, or asks what happened, where things stand, or what changed in the repository since a commit, date, or release.
---

# Recap

Bring the user back up to speed so they can decide their next step from the reply alone. Change nothing: check state, edit no files, push nothing.

Read state; do not investigate. Running the project's code or tests, or tracing a bug, is new work, not a recap: name a problem you notice in one line under "Waiting on you" and offer to look into it.

## 1. Pick the window

- Back in this thread: everything since the last message the user wrote. Notifications and subagent results are not their messages.
- A named range ("since Monday", "since v1.2", "since my last PR"): that range.
- Otherwise: the last seven days of the default branch, plus the user's open branches and PRs.

Say the window in the reply's first line when it is not this thread.

## 2. Gather from live state

- **This thread:** your own work, each delegate's result, and every PR, CI run, or agent the thread touched. Check each one's state now (`gh pr view`, `gh pr checks`); what an earlier message said may be stale.
- **The repository:** `git log --first-parent` on the default branch for the window, the PRs merged in it (`gh pr list --state merged --search "merged:>=<date>"`), and the user's open PRs. Group commits into the changes they make for users.

Check every number you will show against its source.

Done when each item has one state: done, running, failed, waiting on the user, or not checked.

## 3. Write the recap

1. **One sentence** naming what waits on the user, or saying nothing does.
2. **What happened:** one bullet per thing the user asked for, or per change in the window, in words a person would say out loud ("search was slow from a missing index; fixed and merged"), each with its state. Under about 100 words in all. Use the names the user knows for PRs and branches; leave out hashes, paths, commands, and counts unless the user needs one to act.
3. **A small text diagram** only when it shows how things connect faster than words: a PR stack with each PR's state, a before and after.
4. **Waiting on you:** each call only the user can make (a product choice, an approval, an irreversible step, access you lack), with its link, your pick, what it changes for users, the evidence behind the pick, and its risk. Work you can do yourself is not a call; name it in one line instead.

The whole reply stays under 250 words, a minute's read; each call under "Waiting on you" takes one or two lines. Say each thing once: a problem goes under "Waiting on you", and its bullet under "What happened" only gives its state.

Never mark something done that still waits on the user, and never fill a gap with a guess: write "unknown".
