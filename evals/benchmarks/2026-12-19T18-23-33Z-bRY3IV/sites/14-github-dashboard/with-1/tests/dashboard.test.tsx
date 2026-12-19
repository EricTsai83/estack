import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { state, combine } from "../app/github";

test("check rollup preserves absent data and prioritizes failures", () => {
  assert.equal(combine([]), "No data");
  assert.equal(state("completed"), "No data");
  assert.equal(combine(["Success", state("queued")]), "Pending");
  assert.equal(combine(["Pending", state("timed_out")]), "Failed");
});

test("read-only dashboard, pagination, filters, per-user preferences and failure recovery", async (t) => {
  const dom = new JSDOM("<html><body></body></html>", {
    url: "http://localhost",
  });
  const { window } = dom;
  window.scrollTo = () => {};
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    FormData: window.FormData,
  });
  window.localStorage.setItem("reposcope:last", "alex");
  const { render, screen, fireEvent, cleanup, waitFor, within } =
    await import("@testing-library/react");
  const { default: Page } = await import("../app/page");
  t.after(() => {
    cleanup();
    window.close();
  });
  const paths: string[] = [];
  let fail = false;
  const repo = {
    name: "app",
    full_name: "alex/app",
    default_branch: "trunk",
    pushed_at: "2026-01-01T01:00:00Z",
    language: "HTML",
    stargazers_count: 7,
  };
  const item = {
    number: 1,
    title: "First",
    updated_at: "2026-01-01",
    user: { login: "Alex" },
    labels: [{ name: "bug" }],
    assignees: [{ login: "alex" }],
  };
  const json = (data: unknown, next?: string) =>
    Response.json(data, {
      headers: next
        ? { Link: "<https://api.github.com" + next + '>; rel="next"' }
        : {},
    });
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, options: RequestInit) => {
      const url = new URL(input);
      assert.equal(url.origin, "https://api.github.com");
      assert.equal(options.method ?? "GET", "GET");
      assert.equal(options.credentials, "omit");
      assert.equal(options.headers, undefined);
      paths.push(url.pathname);
      const next = url.searchParams.get("page") === "2";
      switch (url.pathname) {
        case "/users/alex/repos":
          return next
            ? json([repo])
            : json(
                [{ ...repo, full_name: "alex/site", name: "site" }],
                "/users/alex/repos?page=2",
              );
        case "/users/bob/repos":
          return json([{ ...repo, full_name: "bob/app" }]);
        case "/repos/alex/app/issues":
          if (next && fail)
            return Response.json(
              { message: "Temporarily offline" },
              { status: 503 },
            );
          return next
            ? json([
                {
                  ...item,
                  number: 2,
                  title: "Latest",
                  assignees: [],
                  updated_at: "2026-01-02",
                },
              ])
            : json(
                [item, { ...item, pull_request: {} }],
                url.pathname + "?page=2",
              );
        case "/repos/alex/app/pulls":
          return json([
            {
              ...item,
              number: 3,
              title: "Draft change",
              head: { sha: "abc" },
              draft: true,
            },
            {
              ...item,
              number: 4,
              title: "Other change",
              user: { login: "bob" },
              head: { sha: "xyz" },
            },
          ]);
        case "/repos/alex/app/actions/runs":
          assert.equal(url.searchParams.get("branch"), "trunk");
          return json({
            workflow_runs: [
              {
                head_branch: "trunk",
                status: "completed",
                conclusion: fail ? "failure" : "success",
                name: "Tests",
              },
            ],
          });
        case "/repos/alex/app/deployments":
          assert.equal(url.searchParams.get("environment"), "production");
          return json([
            { id: 2, environment: "Preview" },
            { id: 1, environment: "Production", ref: "abc" },
          ]);
        case "/repos/alex/app/deployments/1/statuses":
          return json([{ state: "queued" }]);
        case "/repos/alex/app/commits/abc/check-runs":
          return json({ check_runs: [{ status: "in_progress" }] });
        case "/repos/alex/app/commits/xyz/check-runs":
          return json({ check_runs: [] });
        case "/repos/alex/app/commits/abc/status":
          return json({ statuses: [] });
        case "/repos/alex/app/commits/xyz/status":
          return json({ statuses: [{ state: "failure" }] });
        default:
          throw Error("Unexpected path " + url.pathname);
      }
    },
  );
  const button = (name: string) => screen.getByRole("button", { name });
  const click = (name: string) => fireEvent.click(button(name));
  const select = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  const changeUser = (name: string) => {
    fireEvent.click(screen.getByRole("button", { name: /Switch GitHub/ }));
    select("GitHub username", name);
    click("View repositories");
  };
  render(<Page />);
  await screen.findByText("app");
  assert.deepEqual(paths, ["/users/alex/repos", "/users/alex/repos"]);
  click("Favorite site");
  click("Focus app");
  await screen.findByRole("button", { name: "2 Issues" });
  assert.equal(button("2 Pull requests").textContent, "2 Pull requests");
  assert(!paths.some((p) => p.includes("/site/") || p.includes("/commits/")));
  click("2 Issues");
  assert.deepEqual(
    screen
      .getAllByRole("article")
      .map((a) => within(a).getByRole("link").textContent?.trim()),
    ["Latest", "First"],
  );
  assert.equal(
    screen.getByText("New issue").getAttribute("href"),
    "https://github.com/alex/app/issues/new",
  );
  select("Label", "bug");
  select("Assignment", "Mine");
  assert(!screen.queryByText("Latest"));
  assert(screen.getByText("First"));
  select("Assignment", "Unassigned");
  assert(screen.getByText("Latest"));
  assert(!screen.queryByText("First"));
  click("Pull requests");
  await screen.findByText("Failed");
  await screen.findByText("Pending");
  click("Mine");
  assert(screen.getByText("Draft"));
  assert(!screen.queryByText("Other change"));
  click("Activity");
  assert(screen.getByText("Success"));
  assert(screen.getByText("Pending"));
  fail = true;
  click("Refresh");
  await screen.findByText(/Some results are stale/);
  assert(screen.getByText("Failed"));
  click("Issues");
  assert(screen.getByText("Latest"));
  fail = false;
  click("Retry");
  await waitFor(() => assert(!screen.queryByRole("alert")));
  changeUser("bob");
  await screen.findByText("app");
  assert.equal(button("Focus app").getAttribute("aria-pressed"), "false");
  click("Favorite app");
  changeUser("@Alex");
  await screen.findByText("site");
  cleanup();
  render(<Page />);
  await screen.findByText("site");
  assert.equal(button("Favorite site").getAttribute("aria-pressed"), "true");
  assert.equal(button("Favorite app").getAttribute("aria-pressed"), "false");
  assert.equal(
    button("Remove from focus app").getAttribute("aria-pressed"),
    "true",
  );
  assert(!paths.some((p) => p.startsWith("/repos/bob")));
});

test("a later page failure preserves public repositories from the first page", async (t) => {
  const { client, PartialListError } = await import("../app/github");
  const first = { name: "hello" };
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.includes("page=2")
      ? Response.json({ message: "Bad gateway" }, { status: 502 })
      : Response.json([first], {
          headers: {
            Link: '<https://api.github.com/users/me/repos?page=2>; rel="next"',
          },
        }),
  );
  await assert.rejects(
    client(new AbortController().signal).repos("me"),
    (error) => {
      assert(error instanceof PartialListError);
      assert.deepEqual(error.items, [first]);
      return true;
    },
  );
});
