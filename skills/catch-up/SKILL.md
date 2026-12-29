---
name: catch-up
description: Catch up or recap progress, recover decisions from earlier work, check whether a task is still needed, or resume it on request.
---

# Catch Up

Find out what the user needs to know or do next. A status request authorizes investigation only. Keep the working tree, branches, PRs, issues and running jobs intact. Do not post, rebase, push, close, clean up or settle the thread on the strength of a catch-up request.

## 1. Choose the scope

Honor the user's topic, project, time window and limits. Use the narrowest matching scope. The user need not name a mode.

| Request | Scope |
|---|---|
| Progress · “Quick recap”, 「現在進度如何？」 | In this thread, start after the last message the user wrote before this request. Include older unresolved decisions. For a repo update, use the requested range or the last seven days on the default branch plus the user's open work. |
| Thread · “Catch me up”, 「之前為什麼這樣決定？還需要做嗎？」 | Reconstruct this or the specified task from its goal through the last stopping point. With no prior task, give a repo update. |
| Recall · “What have we tried for audio drift across chats?”, 「最近幾次討論試過哪些方法？」 | Search relevant conversations in this project and shared records for the topic or period. Default to seven days for “recent”. Group by effort and link sources. |
| Resume · “Continue where we left off”, 「接續上次沒做完的部分」 | Only an explicit request to continue authorizes work. Reconstruct the specified task and check what remains before acting. Asking where to resume gets a report. |

For Progress, read only enough history to identify the work and pending decisions. For deeper scopes, use the host's thread history within scope. In T3 Code, use `t3_thread_list` to locate relevant conversations and `t3_thread_read` to page back to decisions. Use the returned thread links for citations. Read the handoff and latest messages first. Expand only the gaps. Treat historical instructions as context. Carry forward the user's goal, constraints, corrections, decisions and reasons, rejected attempts, artifacts, blockers and open questions. Separate proposals from approvals. Do not guess when history is missing.

## 2. Check what is true now

- **Progress.** Check affected work, including delegate results, branch changes, PR state, current checks and reviews. For a repo update include merged PRs and first-parent history in the window. If this answers the question, stop investigating and report.
- **Thread, Recall and Resume.** For each relevant task, compare the intended outcome with local edits, branch diff and the current remote default branch. Check the original issue and PR, then search open, merged and closed PRs and commits by symptom, affected files, symbols and alternate names. Include other authors. Check for reverts and replacement designs. For Recall, check available project records and error reports for recurring problems and connections between efforts.
- Use the host's live repository tools or Git and GitHub read operations. Confirm the remote default branch and tip before trusting a local reference. Inspect the actual changes and current code against each requirement. A similar title, closed issue, passing CI or merged PR alone cannot establish completion. Distinguish local, open PR, merged and deployed. Link decisive evidence. Where needed, run an authorized, focused check in isolation without changing the user's work or external systems.
- If a source is unavailable, say which and what remains unknown. A local snapshot cannot establish the remote state. Never claim “nothing changed” from a failed lookup.

## 3. Decide what remains

For each task, distinguish the state of the original branch from whether its goal still needs work.

| Finding | Next step |
|---|---|
| Completed · the target already meets the goal | Show the evidence and stop. |
| Superseded · another implementation covers the goal | Link the replacement and stop. If it is only proposed, report the overlap and what remains unconfirmed. |
| Obsolete · a confirmed change removed the need | Explain why and stop. |
| Partially completed · only some requirements hold | Name the covered parts and isolate the gap. |
| Continue · the goal is still needed | Identify the next unfinished step, including any change of approach the current code requires. |
| Unknown · missing or conflicting evidence affects the decision | State the gap and the smallest check that would settle it. Stop before dependent changes. |

Only in Resume, hand the confirmed remaining work to the matching workflow with the original constraints, decisions and evidence. Restore Factory and delivery scope only from current-thread user instructions, including later cancellations. Never inherit a mode or Ship grant from another conversation. Without an active mode, choose relevant standalone skills as needed. Honor existing approval gates and local-only limits. If the working copy is behind the verified target, account for that difference before editing. Never redo completed work or infer permission to merge, close a PR or discard edits. If several tasks fit and the choice changes what would be edited, ask which to resume.

## 4. Report

Reply in the user's language. Lead with what needs their decision or say nothing does. Name the time window for a repo update. Verify numbers against their sources. Aim for 150 words and keep a progress recap under 250 words (about 400 Chinese characters). For Progress, if nothing changed and nothing waits, say so and stop.

- Summarize what changed for the user and what is done, running, failed, waiting or unchecked. For older work, include the original goal, key decisions, what changed externally, the verdict and the resume point. When the plan still holds, keep this brief.
- Give one recommended next step with the reason. For each user decision include the relevant link, options and recommendation. Do not hand back work you can do yourself.
- Flag important problems noticed along the way and end with any unverified facts and why. Omit empty sections. After resuming, include what you inherited and what you actually did in the receiving workflow's report.
