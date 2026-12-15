import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTaskAction } from "@/app/actions";
import { MSG_TITLE_REQUIRED, MSG_TITLE_TOO_LONG } from "@/lib/tasks";
import { logger } from "@/lib/logger";

const task = { id: "1", title: "Write", due_date: null };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TASK_API_URL", "http://task-api.test");
  vi.spyOn(logger, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("createTaskAction", () => {
  it("returns invalid without calling fetch for blank and too long titles", async () => {
    expect(await createTaskAction({ title: "   ", due_date: "" })).toEqual({
      status: "invalid",
      fields: { title: MSG_TITLE_REQUIRED },
    });
    expect(await createTaskAction({ title: "a".repeat(201), due_date: "" })).toEqual({
      status: "invalid",
      fields: { title: MSG_TITLE_TOO_LONG },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the trimmed title and null for an empty date", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(task), { status: 201 }));
    expect(await createTaskAction({ title: `  ${"a".repeat(200)} `, due_date: "" })).toEqual({
      status: "created",
      task,
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      title: "a".repeat(200),
      due_date: null,
    });
  });

  it("sends the due date when given", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(task), { status: 201 }));
    await createTaskAction({ title: "Write", due_date: "2026-01-02" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      title: "Write",
      due_date: "2026-01-02",
    });
  });

  it("returns failed instead of throwing", async () => {
    fetchMock.mockRejectedValue(new TypeError("down"));
    expect(await createTaskAction({ title: "Write", due_date: "" })).toEqual({ status: "failed" });
    // a malformed input that makes validation throw is caught too
    expect(
      await createTaskAction(null as unknown as { title: string; due_date: string }),
    ).toEqual({ status: "failed" });
  });
});
