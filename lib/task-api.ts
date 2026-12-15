// Server only: reads TASK_API_URL and must never be imported by a client component.
import { logger } from "@/lib/logger";
import { isTask } from "@/lib/tasks";
import type { CreateTaskResult, FieldErrors, Task, TaskField } from "@/lib/tasks";

export type ListResult = { ok: true; tasks: Task[] } | { ok: false };

type Op = "list_tasks" | "create_task";
type Reason = "unset_url" | "timeout" | "unreachable" | "status" | "bad_body";

const TIMEOUT_MS = 5000;

function fail(op: Op, reason: Reason, start: number, status?: number): void {
  logger.warn("task api call failed", {
    op,
    reason,
    ...(status === undefined ? {} : { status }),
    duration_ms: Date.now() - start,
  });
}

function tasksUrl(): string | null {
  const base = process.env.TASK_API_URL?.trim();
  if (!base) return null;
  return `${base.replace(/\/+$/, "")}/tasks`;
}

type Called = { response: Response } | { reason: Reason };

async function call(url: string, init: RequestInit): Promise<Called> {
  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { response };
  } catch (error) {
    // duck-typed: a DOMException is not always an Error instance across realms
    const name = (error as { name?: unknown } | null)?.name;
    return { reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "unreachable" };
  }
}

export async function listTasks(): Promise<ListResult> {
  const start = Date.now();
  const url = tasksUrl();
  if (!url) {
    fail("list_tasks", "unset_url", start);
    return { ok: false };
  }
  const called = await call(url, { method: "GET" });
  if ("reason" in called) {
    fail("list_tasks", called.reason, start);
    return { ok: false };
  }
  const { response } = called;
  if (response.status !== 200) {
    fail("list_tasks", "status", start, response.status);
    return { ok: false };
  }
  try {
    const body: unknown = await response.json();
    if (Array.isArray(body) && body.every(isTask)) return { ok: true, tasks: body };
  } catch {
    // falls through to bad_body
  }
  fail("list_tasks", "bad_body", start, response.status);
  return { ok: false };
}

function mapFieldErrors(body: unknown): FieldErrors {
  const fields: FieldErrors = {};
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (!Array.isArray(detail)) return fields;
  for (const entry of detail) {
    if (typeof entry !== "object" || entry === null) continue;
    const { loc, msg } = entry as { loc?: unknown; msg?: unknown };
    const field: unknown = Array.isArray(loc) ? loc[loc.length - 1] : loc;
    if (field !== "title" && field !== "due_date") continue;
    if (typeof msg !== "string" || msg === "") continue;
    const key: TaskField = field;
    if (fields[key] === undefined) fields[key] = msg;
  }
  return fields;
}

export async function createTask(body: {
  title: string;
  due_date: string | null;
}): Promise<CreateTaskResult> {
  const start = Date.now();
  const url = tasksUrl();
  if (!url) {
    fail("create_task", "unset_url", start);
    return { status: "failed" };
  }
  const called = await call(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if ("reason" in called) {
    fail("create_task", called.reason, start);
    return { status: "failed" };
  }
  const { response } = called;
  if (response.status === 201 || response.status === 422) {
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      fail("create_task", "bad_body", start, response.status);
      return { status: "failed" };
    }
    if (response.status === 201) {
      if (isTask(parsed)) return { status: "created", task: parsed };
    } else {
      const fields = mapFieldErrors(parsed);
      if (Object.keys(fields).length > 0) return { status: "invalid", fields };
    }
    fail("create_task", "bad_body", start, response.status);
    return { status: "failed" };
  }
  fail("create_task", "status", start, response.status);
  return { status: "failed" };
}
