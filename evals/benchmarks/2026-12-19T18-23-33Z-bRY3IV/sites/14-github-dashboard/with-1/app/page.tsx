"use client";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowDownWideNarrow,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDot,
  Clock3,
  Ellipsis,
  GitPullRequest,
  LayoutGrid,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  TriangleAlert,
} from "lucide-react";
import { github, type Repo } from "./github";
import {
  starter,
  useDashboard,
  type Dashboard,
  type Project,
} from "./use-dashboard";
import { ago, GithubMark, Modal, Status, Tile } from "./ui";
import { Work } from "./work";

const tabs = [
  ["Overview", LayoutGrid],
  ["Issues", CircleDot],
  ["Pull requests", GitPullRequest],
  ["Activity", Activity],
] as const;
export type Tab = (typeof tabs)[number][0];
const last = "reposcope:last";
export default function Page() {
  const [user, setUser] = useState("");
  useEffect(() => {
    try {
      setUser(localStorage.getItem(last) || starter);
    } catch {
      setUser(starter);
    }
  }, []);
  function change(name: string) {
    setUser(name);
    try {
      localStorage.setItem(last, name);
    } catch {}
  }
  return user ? (
    <Workspace key={user} user={user} change={change} />
  ) : (
    <div className="loading">Loading RepoScope…</div>
  );
}

function Workspace({
  user,
  change,
}: {
  user: string;
  change: (name: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("Overview");
  const [filter, setFilter] = useState("");
  const [modal, setModal] = useState<"user" | "focus" | null>(null);
  const data = useDashboard(user, tab === "Pull requests");
  const { busy, failures, projects } = data;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  function go(name: Tab, repo = "") {
    setFilter(repo);
    setTab(name);
    window.scrollTo(0, 0);
  }
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const week = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).formatRange(monday, sunday);

  return (
    <>
      <header>
        <div className="container bar">
          <button className="brand" onClick={() => go("Overview")}>
            <img src="/icon.svg" alt="" width="34" height="34" />
            RepoScope
          </button>
          <nav>
            {tabs.map(([name, Icon]) => (
              <button
                key={name}
                aria-current={tab === name ? "page" : undefined}
                onClick={() => go(name)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="account">
            <button
              className="icon refresh"
              title={
                "Refresh · Last updated " +
                (data.updated
                  ? new Date(data.updated).toLocaleString()
                  : "never")
              }
              aria-label="Refresh"
              aria-busy={busy}
              onClick={data.refresh}
            >
              <RefreshCw size={18} />
            </button>
            <button
              className="btn username"
              aria-label={"Switch GitHub username, current account " + user}
              onClick={() => setModal("user")}
            >
              <GithubMark />
              <span>{user}</span>
              <ChevronDown size={14} />
            </button>
          </div>
        </div>
      </header>
      <main className="container">
        {data.storageError && (
          <p className="warning">
            Browser storage unavailable. Changes will only last for this visit.
          </p>
        )}
        {!!failures.length && (
          <div className="warning" role="alert">
            <TriangleAlert size={17} />
            <div>
              <strong>
                {failures.some(([, e]) => e.value !== undefined)
                  ? "Some results are stale or incomplete."
                  : "Some results are unavailable."}
              </strong>{" "}
              {failures[0][1].error}{" "}
              {failures.some(
                ([key, entry]) => key === "repos" && entry.updated,
              ) && (
                <>
                  Repository list as of{" "}
                  {new Date(data.updated!).toLocaleString()}.{" "}
                </>
              )}
              <button onClick={data.refresh}>Retry</button>
            </div>
          </div>
        )}
        {tab === "Overview" ? (
          <>
            <section className="hero">
              <div className="week">
                <CalendarDays size={16} />
                {week}
              </div>
              <h1>This week’s focus</h1>
              <button className="btn dark" onClick={() => setModal("focus")}>
                <SlidersHorizontal />
                Manage focus
              </button>
            </section>
            {projects.length ? (
              <section className="cards" aria-label="Focused repositories">
                {projects.map((project, index) => (
                  <Card
                    key={project.repo.name}
                    {...{ project, index, go, data }}
                  />
                ))}
              </section>
            ) : (
              <div className="empty">
                {data.repos
                  ? "Select repositories below to track their issues, pull requests and activity here."
                  : busy
                    ? "Loading repositories…"
                    : "No repositories loaded."}
              </div>
            )}
            <Repositories data={data} />
          </>
        ) : (
          <Work
            key={tab + filter}
            {...{ user, tab, data, filter }}
            home={() => go("Overview")}
          />
        )}
      </main>
      {modal === "user" && (
        <Modal close={() => setModal(null)} title="Switch account">
          <p>View public repositories for a GitHub user or organization.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const input = String(
                new FormData(e.currentTarget).get("username"),
              )
                .trim()
                .replace(/^@/, "")
                .toLowerCase();
              if (input) {
                setModal(null);
                change(input);
              }
            }}
          >
            <label htmlFor="user">GitHub username</label>
            <input
              id="user"
              autoFocus
              name="username"
              placeholder={user}
              required
              pattern="\s*@?[a-zA-Z0-9][a-zA-Z0-9\-]*\s*"
              maxLength={41}
              autoComplete="off"
            />
            <button className="btn dark">View repositories</button>
          </form>
        </Modal>
      )}
      {modal === "focus" && (
        <Modal close={() => setModal(null)} title="Manage focus">
          <Repositories data={data} compact />
          <button className="btn dark" onClick={() => setModal(null)}>
            Done
          </button>
        </Modal>
      )}
    </>
  );
}

function Card({
  project,
  index,
  go,
  data,
}: {
  project: Project;
  index: number;
  go: (tab: Tab, repo: string) => void;
  data: Dashboard;
}) {
  const [menu, setMenu] = useState(false);
  const { repo, issues, pulls, errors } = project;
  return (
    <article className="card">
      <div className="cardHead">
        <Tile index={index} />
        <div className="info">
          <a href={github(repo)} target="_blank">
            {repo.name}
            <ArrowUpRight size={15} />
          </a>
          <small title={repo.pushed_at || ""}>
            Pushed {ago(repo.pushed_at)}
          </small>
        </div>
        <div
          className="more"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setMenu(false);
          }}
        >
          <button
            className="icon"
            aria-label={"Options for " + repo.name}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Ellipsis size={20} />
          </button>
          {menu && (
            <div className="popover">
              <a target="_blank" href={github(repo) + "/issues/new"}>
                New issue <ArrowUpRight size={14} />
              </a>
              <button onClick={() => go("Activity", repo.name)}>
                View activity
              </button>
              <button onClick={() => data.toggle("focus", repo.name)}>
                Remove from focus
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="metrics">
        <button onClick={() => go("Issues", repo.name)}>
          <CircleDot className="green" />
          <b>{issues?.length ?? "—"}</b>{" "}
          {issues?.length === 1 ? "Issue" : "Issues"}
        </button>
        <button onClick={() => go("Pull requests", repo.name)}>
          <GitPullRequest className="purple" />
          <b>{pulls?.length ?? "—"}</b>{" "}
          {pulls?.length === 1 ? "Pull request" : "Pull requests"}
        </button>
      </div>
      <div className="signals">
        {(["actions", "production"] as const).map((key) => (
          <a
            key={key}
            href={
              project[key]?.url ??
              github(repo) + (key === "actions" ? "/actions" : "/deployments")
            }
            target="_blank"
            title={project[key]?.state}
          >
            <Status
              compact
              value={project[key]?.state}
              failed={errors.includes(key)}
            />
            {key === "actions" ? "Actions" : "Production"}
          </a>
        ))}
      </div>
      {!!errors.length && (
        <small className="stale">
          Stale or unavailable · {errors.join(", ")}
        </small>
      )}
    </article>
  );
}

const colors: Record<string, string> = {
  TypeScript: "#377dc4",
  JavaScript: "#f4cc35",
  Python: "#4179a4",
  Vue: "#45ba87",
  CSS: "#7254b5",
  Rust: "#d8966d",
  HTML: "#e7663d",
  Go: "#20adbe",
  Ruby: "#c5403c",
  Shell: "#83bc46",
  Java: "#cd8233",
  Swift: "#f26c42",
  MDX: "#e5ae26",
};
function Repositories({
  data,
  compact = false,
}: {
  data: Dashboard;
  compact?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [starred, setStarred] = useState(false);
  const [sort, setSort] = useState("Recent pushes");
  const { repos, prefs, toggle } = data;
  const results = repos
    ?.filter(
      (r) =>
        r.name.toLowerCase().includes(query.trim().toLowerCase()) &&
        (!starred || prefs.favorites.includes(r.name)),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Most stars"
          ? b.stargazers_count - a.stargazers_count
          : (b.pushed_at || "").localeCompare(a.pushed_at || ""),
    );
  return (
    <section className={compact ? "compact" : "repositories"}>
      <div className="toolbar">
        {!compact && (
          <h2>
            Repositories <span className="count">{results?.length ?? "—"}</span>
          </h2>
        )}
        <div className="search">
          <Search size={17} />
          <input
            type="search"
            placeholder="Search repositories…"
            aria-label="Search repositories"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          className="btn favorites"
          aria-pressed={starred}
          onClick={() => setStarred(!starred)}
        >
          <Star fill={starred ? "currentColor" : "none"} />
          Favorites
        </button>
        {!compact && (
          <label className="btn sort">
            <ArrowDownWideNarrow />
            {sort}
            <ChevronDown size={14} />
            <select
              aria-label="Sort repositories"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              {["Recent pushes", "Most stars", "Name"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="list">
        {results?.map((repo) => {
          const { name, language, pushed_at, stargazers_count } = repo;
          const focused = prefs.focus.includes(name),
            favorite = prefs.favorites.includes(name);
          return (
            <div className="repoRow" key={name}>
              <button
                className="icon star"
                aria-label={"Favorite " + name}
                aria-pressed={favorite}
                onClick={() => toggle("favorites", name)}
              >
                <Star size={18} fill={favorite ? "currentColor" : "none"} />
              </button>
              <a className="repoName" target="_blank" href={github(repo)}>
                {name}
                <ArrowUpRight size={14} />
              </a>
              {!compact && (
                <>
                  <span className="language">
                    {language ? (
                      <>
                        <i
                          style={{ background: colors[language] || "#989dab" }}
                        />
                        {language}
                      </>
                    ) : (
                      "—"
                    )}
                  </span>
                  <span className="stars" title={stargazers_count + " stars"}>
                    <Star size={15} />
                    {Intl.NumberFormat("en", {
                      notation: "compact",
                      maximumFractionDigits: 1,
                    })
                      .format(stargazers_count)
                      .toLowerCase()}
                  </span>
                  <span className="pushed" title={pushed_at || ""}>
                    <Clock3 size={15} /> {ago(pushed_at)}
                  </span>
                </>
              )}
              <button
                className="btn focus"
                aria-label={(focused ? "Remove from focus " : "Focus ") + name}
                aria-pressed={focused}
                onClick={() => toggle("focus", name)}
              >
                {focused ? <Check /> : <Plus />}
                {focused ? "Focused" : "Focus"}
              </button>
            </div>
          );
        })}
        {!results?.length && (
          <div className="empty">
            {!repos
              ? data.busy
                ? "Loading…"
                : "Repositories unavailable"
              : !repos.length
                ? "No public repositories"
                : starred && !query
                  ? "Star a repository to add it to favorites."
                  : "No matching repositories"}
          </div>
        )}
      </div>
    </section>
  );
}
