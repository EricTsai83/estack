type Kind = "universal" | "tool" | "t3";

// Classify the core task. Optional handoffs can have their own requirements.
const skills = new Map<string, [Kind, string]>([
  ["factory", ["universal", "Works locally. Opening a PR requires the GitHub CLI."]],
  ["explain", ["universal", "Reads source files directly. Looking up PR discussions uses the GitHub CLI."]],
  ["estack-guide", ["universal", "Reads the installed skills. Falls back to the README on GitHub."]],
  ["recap", ["universal", "Works with thread and Git history. Live PR and CI status use the GitHub CLI."]],
  ["diagnose-locally", ["universal", "Uses the project’s own tools to reproduce and verify the bug."]],
  ["architect", ["universal", "Compares designs using types and function signatures."]],
  ["prototype", ["universal", "Runs locally. Visual prototypes need browser interaction and screenshots."]],
  ["prove-it", ["universal", "Uses Git and the project’s existing checks."]],
  ["write-skill", ["universal", "Works in a text editor. The guidance includes T3 Code conventions."]],
  ["eval", ["tool", "Uses the current AI tool and model for trials and grading. Live trials require isolation. Node or Bun renders local reports."]],
  ["setup-pr", ["tool", "Requires a GitHub repository, GitHub Actions and Node.js."]],
  ["file-pr", ["tool", "Requires an authenticated GitHub CLI (gh) to open a PR."]],
  ["leaving-pr-comments", ["tool", "Requires a GitHub client with permission to post comments."]],
  ["statechart", ["tool", "Requires Node.js, Bun or Deno. The first run uses npm to download tla-ts."]],
  ["to-html", ["tool", "Requires Bun for syntax highlighting and HTML validation."]],
  ["ship", ["t3", "Uses T3 Code to delegate reviews and resume work when the GitHub PR changes."]],
  ["babysit-pr", ["t3", "Uses T3 Code’s watch_pull_request to resume when the GitHub PR changes."]],
  ["review-loop", ["t3", "Uses T3 Code’s delegate_task for review by another provider’s model."]],
  ["council", ["t3", "Uses T3 Code’s delegate_task for parallel reviews across providers."]],
  ["interrogate", ["t3", "Uses T3 Code’s delegate_task to test findings in separate Git worktrees."]],
]);

export function compatibilityFor(key: string) {
  const spec = skills.get(key);
  if (!spec) return;
  const [kind, detail] = spec;
  const label = { universal: "Universal", tool: "Tool required", t3: "T3 Code" }[kind];
  return { kind, label, detail };
}
