import { readFileSync } from "node:fs";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/lib/tasks";

const ROOT = process.cwd();
const API = "http://task-api.test";
const SAVE_FAILED = "Task could not be saved, please try again";
const LOAD_FAILED = "Tasks could not be loaded";

type Call = { url: string; method: string; body: unknown; init?: RequestInit };
type Responder = (call: Call) => Response | Promise<Response>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

let calls: Call[] = [];

function stubFetch(responder: Responder) {
  calls = [];
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = typeof input === "string" ? input : String((input as { url?: string }).url ?? input);
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown = undefined;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const call = { url, method, body, init };
    calls.push(call);
    return responder(call);
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const posts = () => calls.filter((c) => c.method === "POST");

// Modules are loaded at run time, so each test fails on its own while a module is missing.
async function load(path: string) {
  return import(/* @vite-ignore */ `${ROOT}/${path}`);
}

async function renderPage() {
  const { default: HomePage } = await load("app/page");
  render(await HomePage());
}

async function renderBoard(initialTasks: Task[] = [], loadFailed = false) {
  const { TaskBoard } = await load("app/_components/task-board");
  render(<TaskBoard initialTasks={initialTasks} loadFailed={loadFailed} />);
}

const titleInput = () => screen.getByLabelText("Title") as HTMLInputElement;
const dueInput = () => screen.getByLabelText("Due date (optional)") as HTMLInputElement;

function fill(title: string, due?: string) {
  fireEvent.change(titleInput(), { target: { value: title } });
  if (due !== undefined) fireEvent.change(dueInput(), { target: { value: due } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Add task" }));
}

const allTasks = () => within(screen.getByRole("region", { name: "All tasks" }));

// Fake timers do not reach the native AbortSignal.timeout, so it is replaced by a signal that
// aborts through the (fake) setTimeout after the requested milliseconds. The fetch hangs until
// its signal aborts, then rejects like a real fetch does.
function stubHangingFetch() {
  const timeouts: number[] = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
    timeouts.push(ms);
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);
    return controller.signal;
  });
  const state = { aborted: false, signals: 0 };
  stubFetch(
    (c) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = c.init?.signal;
        if (!signal) return; // no timeout at all: hangs for ever
        state.signals += 1;
        signal.addEventListener("abort", () => {
          state.aborted = true;
          reject(signal.reason);
        });
      }),
  );
  return { state, timeouts };
}

async function expectAbortsAt5s(run: () => Promise<unknown>, state: { aborted: boolean }) {
  let settled = false;
  const pending = run().finally(() => {
    settled = true;
  });
  await vi.advanceTimersByTimeAsync(4999);
  expect(state.aborted).toBe(false);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(state.aborted).toBe(true);
  await pending;
  expect(settled).toBe(true);
}

beforeEach(() => {
  vi.stubEnv("TASK_API_URL", API);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AC-001.1 task list on the start page", () => {
  it("AC-001.1 lists every task in the returned order with title and YYYY-MM-DD or No due date", async () => {
    stubFetch(() =>
      json([
        { id: "b", title: "Second created", due_date: "2026-12-20" },
        { id: "a", title: "Alpha", due_date: null },
        { id: "c", title: "Third", due_date: "2020-01-02" },
      ]),
    );
    await renderPage();
    expect(calls[0].url).toBe(`${API}/tasks`);
    expect(calls[0].method).toBe("GET");
    expect(screen.getByRole("heading", { level: 1, name: "Tasks" })).toBeInTheDocument();
    const items = allTasks().getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Second created");
    expect(items[0]).toHaveTextContent("2026-12-20");
    expect(items[1]).toHaveTextContent("Alpha");
    expect(items[1]).toHaveTextContent("No due date");
    expect(items[2]).toHaveTextContent("Third");
    expect(items[2]).toHaveTextContent("2020-01-02");
    expect(items[0].querySelector("time")).toHaveAttribute("datetime", "2026-12-20");
    expect(allTasks().queryByText("No tasks yet")).not.toBeInTheDocument();
  });

  it("AC-001.1 shows No tasks yet when the API returns an empty array", async () => {
    stubFetch(() => json([]));
    await renderPage();
    expect(allTasks().getByText("No tasks yet")).toBeInTheDocument();
    expect(allTasks().queryByRole("list")).not.toBeInTheDocument();
  });
});

describe("AC-001.2 create a task", () => {
  it("AC-001.2 posts the trimmed title and the date to TASK_API_URL, shows the task, clears the form", async () => {
    stubFetch((c) => (c.method === "POST" ? json({ id: "n1", title: "Buy milk", due_date: "2020-05-06" }, 201) : json([])));
    await renderPage();
    fill("  Buy milk  ", "2020-05-06");
    submit();
    expect(await allTasks().findByText("Buy milk")).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe(`${API}/tasks`);
    expect(posts()[0].body).toEqual({ title: "Buy milk", due_date: "2020-05-06" });
    expect(String(new Headers(posts()[0].init?.headers).get("content-type"))).toContain("application/json");
    expect(allTasks().getByText("2020-05-06")).toBeInTheDocument();
    expect(allTasks().queryByText("No tasks yet")).not.toBeInTheDocument();
    await waitFor(() => expect(titleInput()).toHaveValue(""));
    expect(dueInput()).toHaveValue("");
    expect(await screen.findByRole("status")).toHaveTextContent("Task added");
    await waitFor(() => expect(titleInput()).toHaveFocus());
  });

  it("AC-001.2 sends due_date null when no date is picked and appends after existing tasks", async () => {
    stubFetch(() => json({ id: "n2", title: "No date", due_date: null }, 201));
    await renderBoard([{ id: "a", title: "Existing", due_date: "2026-01-01" }]);
    fill("No date");
    submit();
    await allTasks().findByText("No date");
    expect(posts()[0].body).toEqual({ title: "No date", due_date: null });
    const items = allTasks().getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Existing");
    expect(items[1]).toHaveTextContent("No date");
    expect(items[1]).toHaveTextContent("No due date");
  });

  it("AC-001.2 the form has no native constraints and the date input allows past dates", async () => {
    stubFetch(() => json([]));
    await renderPage();
    expect(titleInput()).not.toHaveAttribute("required");
    expect(titleInput()).not.toHaveAttribute("maxlength");
    expect(dueInput()).toHaveAttribute("type", "date");
    expect(dueInput()).not.toHaveAttribute("min");
  });

  it.each(["task-board", "task-form"])(
    "AC-001.2 the browser sends no request to the Task API: client component %s never uses fetch or TASK_API_URL",
    (name) => {
      const source = readFileSync(`${ROOT}/app/_components/${name}.tsx`, "utf8");
      expect(source).toMatch(/^\s*["']use client["']/);
      expect(source).not.toMatch(/\bfetch\b/);
      expect(source).not.toContain("TASK_API_URL");
      expect(source).not.toMatch(/lib\/task-api/);
    },
  );

  it("AC-001.2 the Server Action creates the task through the Task API only", async () => {
    stubFetch(() => json({ id: "n3", title: "Via action", due_date: null }, 201));
    const { createTaskAction } = await load("app/actions");
    const result = await createTaskAction({ title: " Via action ", due_date: "" });
    expect(result).toEqual({ status: "created", task: { id: "n3", title: "Via action", due_date: null } });
    expect(calls.map((c) => c.url)).toEqual([`${API}/tasks`]);
    expect(calls[0].body).toEqual({ title: "Via action", due_date: null });
  });
});

describe("AC-001.3 client-side title validation", () => {
  it.each([
    ["empty", ""],
    ["whitespace-only", "   "],
  ])("AC-001.3 %s title shows an error next to the title field and sends nothing", async (_n, value) => {
    stubFetch(() => json([]));
    await renderBoard();
    fill(value, "2020-01-01");
    submit();
    const err = await screen.findByText("Enter a title.");
    expect(err).toBeInTheDocument();
    expect(titleInput()).toHaveAttribute("aria-invalid", "true");
    expect(titleInput()).toHaveAccessibleDescription(/Enter a title\./);
    expect(titleInput()).toHaveValue(value);
    expect(dueInput()).toHaveValue("2020-01-01");
    expect(posts()).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  it("AC-001.3 a title over 200 characters after trimming shows an error and sends nothing", async () => {
    stubFetch(() => json([]));
    await renderBoard();
    const long = "x".repeat(201);
    fill(`  ${long}  `);
    submit();
    expect(await screen.findByText("Title must be 200 characters or fewer.")).toBeInTheDocument();
    expect(titleInput()).toHaveValue(`  ${long}  `);
    expect(calls).toHaveLength(0);
  });

  it("AC-001.3 a title of exactly 200 characters plus surrounding spaces is accepted", async () => {
    stubFetch(() => json({ id: "m", title: "y".repeat(200), due_date: null }, 201));
    await renderBoard();
    fill(`  ${"y".repeat(200)}  `);
    submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect((posts()[0].body as { title: string }).title).toBe("y".repeat(200));
    expect(screen.queryByText("Title must be 200 characters or fewer.")).not.toBeInTheDocument();
  });

  it("AC-001.3 the Server Action also refuses an invalid title without calling the API", async () => {
    stubFetch(() => json({}, 201));
    const { createTaskAction } = await load("app/actions");
    const result = await createTaskAction({ title: "   ", due_date: "" });
    expect(result.status).toBe("invalid");
    expect(calls).toHaveLength(0);
  });

  it("AC-001.3 the error clears after a valid submit", async () => {
    stubFetch(() => json({ id: "q", title: "Fine", due_date: null }, 201));
    await renderBoard();
    fill("");
    submit();
    await screen.findByText("Enter a title.");
    fill("Fine");
    submit();
    await allTasks().findByText("Fine");
    await waitFor(() => expect(screen.queryByText("Enter a title.")).not.toBeInTheDocument());
    expect(titleInput()).not.toHaveAttribute("aria-invalid");
  });
});

describe("AC-001.4 422 from the Task API", () => {
  it("AC-001.4 shows the msg of a title entry next to the title, keeps input and list", async () => {
    stubFetch(() =>
      json({ detail: [{ loc: ["body", "title"], type: "string_too_long", msg: "Title is too long from api" }] }, 422),
    );
    await renderBoard([{ id: "a", title: "Existing", due_date: null }]);
    fill("Some title", "2020-02-02");
    submit();
    expect(await screen.findByText("Title is too long from api")).toBeInTheDocument();
    expect(titleInput()).toHaveAttribute("aria-invalid", "true");
    expect(titleInput()).toHaveValue("Some title");
    expect(dueInput()).toHaveValue("2020-02-02");
    expect(allTasks().getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
  });

  it("AC-001.4 shows the msg of a due_date entry next to the due date field", async () => {
    stubFetch(() =>
      json({ detail: [{ loc: ["body", "due_date"], type: "value_error", msg: "Date is not valid from api" }] }, 422),
    );
    await renderBoard();
    fill("Some title", "2020-02-02");
    submit();
    expect(await screen.findByText("Date is not valid from api")).toBeInTheDocument();
    expect(dueInput()).toHaveAttribute("aria-invalid", "true");
    expect(dueInput()).toHaveAccessibleDescription(/Date is not valid from api/);
    expect(titleInput()).toHaveValue("Some title");
    expect(dueInput()).toHaveValue("2020-02-02");
    expect(allTasks().queryByRole("listitem")).not.toBeInTheDocument();
  });
});

describe("AC-001.5 listing failures", () => {
  const cases: [string, Responder][] = [
    ["network rejection", () => Promise.reject(new TypeError("fetch failed"))],
    ["timeout", () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))],
    ["status 503", () => json({ detail: "db down" }, 503)],
    ["status 500", () => json({ detail: "boom" }, 500)],
    ["non-array JSON", () => json({ tasks: [] })],
    ["non-JSON body", () => new Response("<html>oops</html>", { status: 200 })],
  ];

  it.each(cases)("AC-001.5 %s: page renders with Tasks could not be loaded and the form", async (_n, responder) => {
    stubFetch(responder);
    await renderPage();
    expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Tasks" })).toBeInTheDocument();
    expect(titleInput()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add task" })).toBeInTheDocument();
    expect(screen.queryByText("No tasks yet")).not.toBeInTheDocument();
  });

  it("AC-001.5 the list request carries a timeout signal", async () => {
    stubFetch(() => json([]));
    await renderPage();
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("AC-001.5 the list request is aborted at 5 seconds, not before, and the page still renders", async () => {
    const { default: HomePage } = await load("app/page");
    vi.useFakeTimers();
    try {
      const { state, timeouts } = stubHangingFetch();
      let element: Awaited<ReturnType<typeof HomePage>> | undefined;
      await expectAbortsAt5s(async () => {
        element = await HomePage();
      }, state);
      expect(timeouts).toEqual([5000]);
      expect(calls[0].method).toBe("GET");
      vi.useRealTimers();
      render(element);
      expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument();
      expect(titleInput()).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("AC-001.5 TASK_API_URL unset behaves as unreachable and the page still renders", async () => {
    vi.stubEnv("TASK_API_URL", "");
    stubFetch(() => json([]));
    await renderPage();
    expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument();
    expect(titleInput()).toBeInTheDocument();
  });

  it("AC-001.5 a task created after a load failure shows below the error", async () => {
    stubFetch(() => json({ id: "z", title: "After failure", due_date: null }, 201));
    await renderBoard([], true);
    fill("After failure");
    submit();
    expect(await allTasks().findByText("After failure")).toBeInTheDocument();
    expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument();
  });
});

describe("AC-001.6 save failures", () => {
  const cases: [string, Responder][] = [
    ["network rejection", () => Promise.reject(new TypeError("fetch failed"))],
    ["timeout", () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))],
    ["status 500", () => json({ detail: "boom" }, 500)],
    ["status 503", () => json({ detail: "db down" }, 503)],
    ["200 instead of 201", () => json({ id: "x", title: "T", due_date: null }, 200)],
    ["non-JSON body", () => new Response("<html>bad gateway</html>", { status: 502 })],
    ["201 with non-JSON body", () => new Response("created", { status: 201 })],
  ];

  it.each(cases)("AC-001.6 %s: shows the save error, keeps the input, adds no task", async (_n, responder) => {
    stubFetch(responder);
    await renderBoard([{ id: "a", title: "Existing", due_date: null }]);
    fill("Keep me", "2021-03-04");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(SAVE_FAILED);
    expect(titleInput()).toHaveValue("Keep me");
    expect(dueInput()).toHaveValue("2021-03-04");
    expect(allTasks().getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByText("Keep me", { selector: "li *" })).not.toBeInTheDocument();
    expect(posts()).toHaveLength(1);
  });

  it("AC-001.6 never retries the POST by itself and clears the alert when a new submit starts", async () => {
    let n = 0;
    stubFetch(() => {
      n += 1;
      return n === 1 ? json({ detail: "x" }, 500) : json({ id: "r", title: "Retry", due_date: null }, 201);
    });
    await renderBoard();
    fill("Retry");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(SAVE_FAILED);
    expect(posts()).toHaveLength(1);
    submit();
    await allTasks().findByText("Retry");
    expect(posts()).toHaveLength(2);
    await waitFor(() => expect(screen.getByRole("alert")).toBeEmptyDOMElement());
  });

  it("AC-001.6 the POST is aborted at 5 seconds, not before, and the action returns failed", async () => {
    const { createTaskAction } = await load("app/actions");
    vi.useFakeTimers();
    try {
      const { state, timeouts } = stubHangingFetch();
      let result: unknown;
      await expectAbortsAt5s(async () => {
        result = await createTaskAction({ title: "Slow", due_date: "" });
      }, state);
      expect(timeouts).toEqual([5000]);
      expect(posts()).toHaveLength(1);
      expect(result).toEqual({ status: "failed" });
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("AC-001.6 the Server Action returns failed instead of throwing", async () => {
    stubFetch(() => Promise.reject(new TypeError("fetch failed")));
    const { createTaskAction } = await load("app/actions");
    await expect(createTaskAction({ title: "Valid", due_date: "" })).resolves.toEqual({ status: "failed" });
  });
});
