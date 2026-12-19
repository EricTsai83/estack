const api = "https://api.github.com";

export interface Repo {
  name: string;
  full_name: string;
  language: string | null;
  default_branch: string;
  pushed_at: string | null;
  stargazers_count: number;
}
interface Item {
  number: number;
  title: string;
  updated_at: string;
  user: { login: string } | null;
}
export interface Issue extends Item {
  pull_request?: object;
  labels: { name: string }[];
  assignees: { login: string }[];
}
export interface Pull extends Item {
  draft: boolean;
  head: { sha: string };
}
interface Run {
  status: string;
  conclusion: string | null;
  name: string;
  head_branch: string;
  html_url: string;
  updated_at: string;
}
interface Deployment {
  id: number;
  environment: string;
  production_environment?: boolean;
  ref: string;
  created_at: string;
}
interface DeploymentStatus {
  state: string;
  created_at: string;
  log_url?: string;
}
export type State =
  | "Success"
  | "Pending"
  | "Failed"
  | "No data"
  | "Cancelled"
  | "Skipped"
  | "Inactive"
  | "Neutral";
export interface Activity {
  state: State;
  url: string;
  name?: string;
  time?: string;
}
export const github = (repo: Repo) => "https://github.com/" + repo.full_name;

export function state(value?: string | null): State {
  switch (value) {
    case "success":
      return "Success";
    case "error":
    case "failure":
    case "timed_out":
    case "action_required":
    case "startup_failure":
    case "stale":
      return "Failed";
    case "waiting":
    case "queued":
    case "requested":
    case "pending":
    case "in_progress":
      return "Pending";
    case "cancelled":
      return "Cancelled";
    case "skipped":
      return "Skipped";
    case "inactive":
      return "Inactive";
    case "neutral":
      return "Neutral";
    default:
      return "No data";
  }
}

export function combine(states: State[]): State {
  return (
    (
      [
        "Failed",
        "Pending",
        "Cancelled",
        "Success",
        "Skipped",
        "Neutral",
      ] as State[]
    ).find((s) => states.includes(s)) ?? "No data"
  );
}

// Preserve the usable prefix on a first load. On refresh the dashboard
// prefers the last complete list to avoid silently dropping older pages.
export class PartialListError extends Error {
  constructor(
    message: string,
    readonly items: unknown[],
  ) {
    super(message);
  }
}

export function client(signal: AbortSignal) {
  // Limit bursts, particularly for repositories with many open PRs.
  const waiting: (() => void)[] = [];
  let active = 0;
  let limited = "";
  async function page(url: string) {
    if (active >= 4)
      await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      signal.throwIfAborted();
      if (limited) throw new Error(limited);
      if (new URL(url).origin !== api)
        throw new Error("Unexpected pagination URL");
      const response = await fetch(url, {
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (
        response.headers.get("X-RateLimit-Remaining") === "0" ||
        response.status === 429
      ) {
        const reset = Number(response.headers.get("X-RateLimit-Reset")) * 1000;
        limited =
          "GitHub request limit reached." +
          (reset
            ? " Try again after " + new Date(reset).toLocaleTimeString() + "."
            : "");
      }
      if (!response.ok) {
        const message = (await response.json().catch(() => null))?.message;
        throw new Error(
          limited ||
            (response.status === 404
              ? "Not found on GitHub."
              : message || "GitHub error " + response.status),
        );
      }
      const next = response.headers
        .get("Link")
        ?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
      return { data: await response.json(), next };
    } finally {
      active--;
      waiting.shift()?.();
    }
  }
  async function list<T>(
    path: string,
    field?: string,
    firstMatch?: (item: T) => boolean,
    include?: (item: T) => boolean,
  ) {
    const result: T[] = [];
    let url: string | undefined =
      api +
      path +
      (path.includes("?") ? "&" : "?") +
      "per_page=" +
      (firstMatch ? 1 : 100);
    while (url) {
      const response: Awaited<ReturnType<typeof page>> = await page(url).catch(
        (error) => {
          if (result.length && !field && !signal.aborted)
            throw new PartialListError(error.message, result);
          throw error;
        },
      );
      const items: T[] = field ? response.data[field] : response.data;
      if (!Array.isArray(items)) throw new Error("Unexpected GitHub response");
      if (firstMatch) {
        const item = items.find(firstMatch);
        if (item) return [item];
      } else result.push(...(include ? items.filter(include) : items));
      url = response.next;
    }
    return result;
  }
  const path = (repo: Repo) => "/repos/" + repo.full_name;
  return {
    repos: (user: string) =>
      list<Repo>(
        "/users/" +
          encodeURIComponent(user) +
          "/repos?type=owner&sort=pushed&direction=desc",
      ),
    issues: (repo: Repo) =>
      list<Issue>(
        path(repo) + "/issues?state=open&sort=updated&direction=desc",
        undefined,
        undefined,
        (i) => !i.pull_request,
      ),
    pulls: (repo: Repo) =>
      list<Pull>(path(repo) + "/pulls?state=open&sort=updated&direction=desc"),
    async actions(repo: Repo): Promise<Activity> {
      const branch = repo.default_branch;
      const [run] = await list<Run>(
        path(repo) + "/actions/runs?branch=" + encodeURIComponent(branch),
        "workflow_runs",
        (r) => r.head_branch === branch,
      );
      return {
        state: state(run?.conclusion ?? run?.status),
        name: run?.name,
        url: run?.html_url ?? github(repo) + "/actions",
        time: run?.updated_at,
      };
    },
    async production(repo: Repo): Promise<Activity> {
      const deployments = path(repo) + "/deployments";
      const [dep] = await list<Deployment>(
        deployments + "?environment=production",
        undefined,
        (d) =>
          d.environment.toLowerCase() === "production" ||
          !!d.production_environment,
      );
      const [status] = dep
        ? await list<DeploymentStatus>(
            deployments + "/" + dep.id + "/statuses",
            undefined,
            () => true,
          )
        : [];
      return {
        state: state(status?.state),
        name: dep?.ref,
        time: status?.created_at ?? dep?.created_at,
        url: status?.log_url?.startsWith("https://github.com/")
          ? status.log_url
          : github(repo) + "/deployments",
      };
    },
    async checks(repo: Repo, sha: string) {
      const runs = await list<Run>(
        path(repo) + "/commits/" + sha + "/check-runs",
        "check_runs",
      );
      return combine(runs.map((r) => state(r.conclusion ?? r.status)));
    },
    async statuses(repo: Repo, sha: string) {
      const statuses = await list<{ state: string }>(
        path(repo) + "/commits/" + sha + "/status",
        "statuses",
      );
      return combine(statuses.map((s) => state(s.state)));
    },
  };
}
