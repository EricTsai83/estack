import { useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  CircleDot,
  GitPullRequest,
  GitPullRequestDraft,
  Plus,
} from "lucide-react";
import { github } from "./github";
import { ago, Modal, Status } from "./ui";
import type { Tab } from "./page";
import type { Dashboard, Project } from "./use-dashboard";

function Select({
  label,
  all,
  options,
  value,
  change,
}: {
  label: string;
  all: string;
  options: string[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label className="btn sort">
      {value || all}
      <ChevronDown size={15} />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}
export function Work({
  user,
  tab,
  data,
  filter,
  home,
}: {
  user: string;
  tab: Tab;
  data: Dashboard;
  filter: string;
  home: () => void;
}) {
  const [name, setName] = useState(filter);
  const [label, setLabel] = useState("");
  const [assignment, setAssignment] = useState("");
  const [mine, setMine] = useState(false);
  const [newIssue, setNewIssue] = useState(false);
  const { projects, busy } = data;
  const issues = tab === "Issues",
    pulls = tab === "Pull requests";
  const selected = projects.filter((p) => !name || p.repo.name === name);
  const labels = [
    ...new Set(
      projects.flatMap(
        (p) => p.issues?.flatMap((i) => i.labels.map((l) => l.name)) ?? [],
      ),
    ),
  ].sort();
  const rows = selected
    .flatMap((p) => {
      const list = issues
        ? p.issues?.filter(
            (i) =>
              (!label || i.labels.some((l) => l.name === label)) &&
              (!assignment ||
                (assignment === "Mine"
                  ? i.assignees.some((a) => a.login.toLowerCase() === user)
                  : !i.assignees.length)),
          )
        : p.pulls?.filter(
            (pr) => !mine || pr.user?.login.toLowerCase() === user,
          );
      return (list ?? []).map((item) => ({ item, p }));
    })
    .sort((a, b) => b.item.updated_at.localeCompare(a.item.updated_at));
  const key = issues ? "issues" : "pulls";
  const stale = selected.filter((p) => p.errors.includes(key));
  return (
    <section className="work">
      <div className="between">
        <h1>{tab}</h1>
        {issues &&
          selected.length > 0 &&
          (selected.length === 1 ? (
            <a
              className="btn dark"
              target="_blank"
              href={github(selected[0].repo) + "/issues/new"}
            >
              <Plus />
              New issue
            </a>
          ) : (
            <button className="btn dark" onClick={() => setNewIssue(true)}>
              <Plus />
              New issue
            </button>
          ))}
      </div>
      {projects.length ? (
        <>
          <div className="toolbar">
            <Select
              label="Repository"
              all="All repositories"
              value={name}
              options={projects.map((p) => p.repo.name)}
              change={setName}
            />
            {issues && (
              <>
                <Select
                  label="Label"
                  all="All labels"
                  value={label}
                  options={labels}
                  change={setLabel}
                />
                <Select
                  label="Assignment"
                  all="All assignments"
                  value={assignment}
                  options={["Mine", "Unassigned"]}
                  change={setAssignment}
                />
              </>
            )}
            {pulls && (
              <div className="segmented">
                <button aria-pressed={!mine} onClick={() => setMine(false)}>
                  All
                </button>
                <button aria-pressed={mine} onClick={() => setMine(true)}>
                  Mine
                </button>
              </div>
            )}
          </div>
          {tab === "Activity" ? (
            <div className="activity">
              {selected.map((p) => (
                <Activity key={p.repo.name} project={p} />
              ))}
            </div>
          ) : (
            <>
              {!!stale.length && (
                <p className="stale">
                  Stale or unavailable {tab.toLowerCase()} ·{" "}
                  {stale.map((p) => p.repo.name).join(", ")}
                </p>
              )}
              <div className="list">
                {rows.map(({ p, item }) => {
                  const isPr = "head" in item;
                  const Icon = isPr
                    ? item.draft
                      ? GitPullRequestDraft
                      : GitPullRequest
                    : CircleDot;
                  const checks = isPr ? p.checks(item.head.sha) : null;
                  const url =
                    github(p.repo) +
                    (isPr ? "/pull/" : "/issues/") +
                    item.number;
                  return (
                    <article className="row" key={url}>
                      <Icon className={isPr ? "purple" : "green"} size={19} />
                      <div className="info">
                        <a target="_blank" href={url}>
                          {item.title} <ArrowUpRight size={14} />
                        </a>
                        <small>
                          {p.repo.name} #{item.number} ·{" "}
                          {item.user?.login ?? "Deleted user"} · Updated{" "}
                          {ago(item.updated_at)}
                          {!isPr &&
                            " · " +
                              (item.assignees.map((a) => a.login).join(", ") ||
                                "Unassigned")}
                        </small>
                        {!isPr && !!item.labels.length && (
                          <div className="labels">
                            {item.labels.map((l) => (
                              <button
                                key={l.name}
                                onClick={() => setLabel(l.name)}
                              >
                                {l.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {isPr && checks && (
                        <div className="pr">
                          {item.draft && <span className="count">Draft</span>}
                          <a target="_blank" href={url + "/checks"}>
                            <span>Checks</span>{" "}
                            <Status
                              value={checks.result}
                              failed={!!checks.error}
                            />
                          </a>
                          {!!checks.error && (
                            <small className="stale">
                              {checks.result ? "Stale" : "Incomplete"}
                            </small>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
                {!rows.length && (
                  <div className="empty">
                    {selected.some((p) => !p[key])
                      ? busy
                        ? "Loading…"
                        : "Results unavailable"
                      : "No matching open " + tab.toLowerCase()}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="empty">
          <button onClick={home}>Choose your focus on Overview</button> to see{" "}
          {tab.toLowerCase()} here.
        </div>
      )}
      {newIssue && (
        <Modal title="New issue" close={() => setNewIssue(false)}>
          <p>Choose a repository to open its issue form on GitHub.</p>
          {projects.map((p) => (
            <a
              className="newLink"
              target="_blank"
              href={github(p.repo) + "/issues/new"}
              key={p.repo.name}
              onClick={() => setNewIssue(false)}
            >
              {p.repo.name}
              <ArrowUpRight size={16} />
            </a>
          ))}
        </Modal>
      )}
    </section>
  );
}

function Activity({ project }: { project: Project }) {
  const { repo, errors } = project;
  return (
    <article className="list">
      <h2>
        <a target="_blank" href={github(repo)}>
          {repo.name} <ArrowUpRight size={17} />
        </a>
      </h2>
      {(["actions", "production"] as const).map((k) => {
        const item = project[k];
        const error = errors.includes(k);
        return (
          <div className="run" key={k}>
            <b>
              {k === "actions"
                ? "Actions · " + repo.default_branch
                : "Production deployment"}
            </b>
            <a
              target="_blank"
              href={
                item?.url ??
                github(repo) + (k === "actions" ? "/actions" : "/deployments")
              }
            >
              {item?.name || "View on GitHub"} <ArrowUpRight size={14} />
            </a>
            <small title={item?.time}>{item?.time ? ago(item.time) : ""}</small>
            <span>
              <Status value={item?.state} failed={error} />{" "}
              {error && item && <small className="stale">Stale</small>}
            </span>
          </div>
        );
      })}
    </article>
  );
}
