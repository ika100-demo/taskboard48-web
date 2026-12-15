import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTask, listTasks } from "@/lib/task-api";
import { logger } from "@/lib/logger";

const task = { id: "1", title: "Write", due_date: null };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TASK_API_URL", "http://task-api.test");
  warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function reasonLogged(): unknown {
  expect(warn).toHaveBeenCalledTimes(1);
  return (warn.mock.calls[0][1] as { reason: string }).reason;
}

describe("listTasks", () => {
  it("returns tasks and joins the URL without trailing slashes", async () => {
    vi.stubEnv("TASK_API_URL", "http://task-api.test/prefix//");
    fetchMock.mockResolvedValue(json(200, [task]));
    expect(await listTasks()).toEqual({ ok: true, tasks: [task] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://task-api.test/prefix/tasks");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(warn).not.toHaveBeenCalled();
  });

  it("fails with unset_url without calling fetch", async () => {
    vi.stubEnv("TASK_API_URL", "");
    expect(await listTasks()).toEqual({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(reasonLogged()).toBe("unset_url");
  });

  it("fails with timeout", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    expect(await listTasks()).toEqual({ ok: false });
    expect(reasonLogged()).toBe("timeout");
  });

  it("fails with unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await listTasks()).toEqual({ ok: false });
    expect(reasonLogged()).toBe("unreachable");
  });

  it("fails with status", async () => {
    fetchMock.mockResolvedValue(json(500, {}));
    expect(await listTasks()).toEqual({ ok: false });
    expect(reasonLogged()).toBe("status");
  });

  it.each([
    ["not an array", { tasks: [] }],
    ["an invalid item", [task, { id: "", title: "x", due_date: null }]],
  ])("fails with bad_body for %s", async (_name, body) => {
    fetchMock.mockResolvedValue(json(200, body));
    expect(await listTasks()).toEqual({ ok: false });
    expect(reasonLogged()).toBe("bad_body");
  });

  it("fails with bad_body for invalid JSON", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 200 }));
    expect(await listTasks()).toEqual({ ok: false });
    expect(reasonLogged()).toBe("bad_body");
  });
});

describe("createTask", () => {
  const body = { title: "Write", due_date: "2026-01-02" };

  it("posts JSON and returns the created task", async () => {
    fetchMock.mockResolvedValue(json(201, task));
    expect(await createTask(body)).toEqual({ status: "created", task });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://task-api.test/tasks");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual(body);
  });

  it("maps a 422 with array loc, first entry per field wins", async () => {
    fetchMock.mockResolvedValue(
      json(422, {
        detail: [
          { loc: ["body", "title"], type: "x", msg: "Too short" },
          { loc: ["body", "title"], type: "x", msg: "Second" },
          { loc: ["body", "due_date"], type: "x", msg: "Bad date" },
          { loc: ["body", "other"], type: "x", msg: "Ignored" },
        ],
      }),
    );
    expect(await createTask(body)).toEqual({
      status: "invalid",
      fields: { title: "Too short", due_date: "Bad date" },
    });
  });

  it("maps a 422 with a plain string loc", async () => {
    fetchMock.mockResolvedValue(json(422, { detail: [{ loc: "title", type: "x", msg: "Nope" }] }));
    expect(await createTask(body)).toEqual({ status: "invalid", fields: { title: "Nope" } });
  });

  it.each([
    ["no mappable entry", { detail: [{ loc: ["body", "x"], msg: "m" }] }],
    ["empty msg", { detail: [{ loc: "title", msg: "" }] }],
    ["non-array detail", { detail: "x" }],
    ["null body", null],
  ])("fails a 422 with %s", async (_name, payload) => {
    fetchMock.mockResolvedValue(json(422, payload));
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(reasonLogged()).toBe("bad_body");
  });

  it("fails a 422 with invalid JSON", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 422 }));
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(reasonLogged()).toBe("bad_body");
  });

  it("fails a 201 with a bad body", async () => {
    fetchMock.mockResolvedValue(json(201, { id: 1 }));
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(reasonLogged()).toBe("bad_body");
  });

  it("fails on an unlisted status without retrying", async () => {
    fetchMock.mockResolvedValue(json(500, {}));
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reasonLogged()).toBe("status");
  });

  it("fails on timeout, unreachable and unset URL, never logging the title", async () => {
    fetchMock.mockRejectedValue(new DOMException("t", "TimeoutError"));
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(reasonLogged()).toBe("timeout");
    expect(JSON.stringify(warn.mock.calls)).not.toContain("Write");

    warn.mockClear();
    fetchMock.mockRejectedValue(new TypeError("down"));
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(reasonLogged()).toBe("unreachable");

    warn.mockClear();
    vi.stubEnv("TASK_API_URL", "");
    expect(await createTask(body)).toEqual({ status: "failed" });
    expect(reasonLogged()).toBe("unset_url");
  });
});
