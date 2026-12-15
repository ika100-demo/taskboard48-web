# Design — 001 Task list and create form on the start page

## Decisions

- **The browser talks only to the web's own server, through one Server Action.** `app/page.tsx` (async Server Component) reads `GET /tasks` while rendering; the client form calls the Server Action `createTaskAction`, which calls `POST /tasks`. No route handler: the action is a plain async function the client imports, so Vitest can drive the whole create path (form, action, `fetch`) in jsdom with `fetch` stubbed, which the contract check (`tests/contract/adapter.ts`) and the acceptance tests rely on. The Task API URL never reaches the client bundle (AC-001.2). This is the system plan's "Notes for this repo", so it stays a feature decision here, not an ADR.
- **One server-only Task API client** (`lib/task-api.ts`) owns `TASK_API_URL`, the 5 s timeout (`AbortSignal.timeout(5000)`, connect and response together), response parsing and logging. Every failure the contract does not list (unreachable, timeout, unlisted status, body not the stated JSON, `TASK_API_URL` unset) collapses into one `failed` outcome; it never retries (AC-001.5, AC-001.6).
- **Title rules live in one client-safe module** (`lib/tasks.ts`) used by the form (before sending, AC-001.3), by the Server Action (again, so a request that skips the browser check still sends no `POST /tasks`) and by the contract adapter. The title is trimmed, counted after trimming, and sent trimmed (UX note).
- **`/api/ready` does not check the Task API.** The page must load with 200 when the API is down (AC-001.5); tying readiness to it would take the web out of rotation instead.
- **`TASK_API_URL` has no default.** Unset behaves as unreachable (list: "Tasks could not be loaded"; create: save failed) and logs one `warn` line per request. Local `e2e` runs therefore exercise the load-error path.
- **The submit button stays focusable while pending**: `aria-disabled="true"` plus a guard that ignores further submits, not the `disabled` attribute, so focus can stay on "Add task" after a save failure (UX Accessibility) and there is no double submit.
- The template's `FeatureCard` and `icons.tsx` are deleted with the hero: nothing else imports them, and untested files under `app/` would count against the 80 % coverage gate.

## Modules

| Module | Responsibility | New / changed |
|---|---|---|
| `lib/tasks.ts` | `Task`, `TaskInput`, `CreateTaskResult` types; `normalizeTitle`, `validateTaskInput`; title messages | new |
| `lib/task-api.ts` | server-only `listTasks()`, `createTask()` against `TASK_API_URL`, timeout, parsing, 422 mapping, logging | new |
| `app/actions.ts` | `"use server"` `createTaskAction(input)` | new |
| `app/_components/task-board.tsx` | `"use client"`: holds the task list state, renders form and list | new |
| `app/_components/task-form.tsx` | `"use client"`: the "New task" form, validation, pending, errors, focus, announcements | new |
| `app/_components/task-list.tsx` | the "All tasks" area: list / "No tasks yet" / "Tasks could not be loaded" | new |
| `app/page.tsx` | async Server Component: `listTasks()`, renders `h1` "Tasks" and `TaskBoard`; `metadata.title = "Tasks"`; `dynamic = "force-dynamic"` | changed |
| `app/globals.css` | `--error` token (light and dark, at least 4.5:1 on `--surface` and `--bg`), field, field-error, form-alert and list-row styles | changed |
| `tests/contract/adapter.ts` | wires the contract check to `validateTaskInput` and `TaskBoard` | changed |
| `docs/env-vars.md` | documents `TASK_API_URL` | changed |

## Contract

### Upstream (Task API, binding from the system plan)

The spec's contract section is authoritative; the web consumes it as follows.

| Call | Web sends | Web treats as success | Everything else |
|---|---|---|---|
| `GET {TASK_API_URL}/tasks` | no body, `cache: "no-store"` | 200 with a JSON array whose every item has `id: string` (non-empty), `title: string`, `due_date: string \| null` | `{ ok: false }` → "Tasks could not be loaded" |
| `POST {TASK_API_URL}/tasks` | `Content-Type: application/json`, body `{"title": <trimmed>, "due_date": "<YYYY-MM-DD>" \| null}` | 201 with a task object (same item check) | 422 → field errors (below); anything else → `failed` |

URL building: `TASK_API_URL` with trailing slashes removed, plus `/tasks` (so a path prefix in the URL is kept).

**422 mapping.** Body `{"detail": [{"loc": ..., "type": string, "msg": string}, ...]}`. For each entry, the field is the last element of `loc` when `loc` is an array, or `loc` itself when it is a string (the contract check sends the plain field name). Entries whose field is `title` or `due_date` and whose `msg` is a non-empty string give `fields[field] = msg` (first entry per field wins), shown verbatim. A 422 that yields no such entry, or whose body is not that shape, is `failed`.

### Server-side module interfaces

```ts
// lib/tasks.ts (client-safe, no Node APIs)
export type Task = { id: string; title: string; due_date: string | null };
export type TaskInput = { title: string; due_date: string };   // raw form values; "" = no date
export type TaskField = "title" | "due_date";
export type FieldErrors = Partial<Record<TaskField, string>>;
export type CreateTaskResult =
  | { status: "created"; task: Task }
  | { status: "invalid"; fields: FieldErrors }   // browser rule or 422 from the API
  | { status: "failed" };                         // unreachable, timeout, unlisted response
export const TITLE_MAX = 200;
export const MSG_TITLE_REQUIRED = "Enter a title.";
export const MSG_TITLE_TOO_LONG = "Title must be 200 characters or fewer.";
export const MSG_LOAD_FAILED = "Tasks could not be loaded";
export const MSG_SAVE_FAILED = "Task could not be saved, please try again";
export function normalizeTitle(title: unknown): string;            // non-string -> "", else trimmed
export function validateTaskInput(body: { title?: unknown }): FieldErrors;
//   missing / non-string / empty after trim -> { title: MSG_TITLE_REQUIRED }
//   trimmed length > 200                    -> { title: MSG_TITLE_TOO_LONG }
//   else {}
export function isTask(value: unknown): value is Task;

// lib/task-api.ts (server only; imports lib/logger)
export type ListResult = { ok: true; tasks: Task[] } | { ok: false };
export function listTasks(): Promise<ListResult>;
export function createTask(body: { title: string; due_date: string | null }): Promise<CreateTaskResult>;

// app/actions.ts
"use server";
export async function createTaskAction(input: TaskInput): Promise<CreateTaskResult>;
//   errors = validateTaskInput(input); if any -> { status: "invalid", fields: errors } (no fetch)
//   return createTask({ title: normalizeTitle(input.title), due_date: input.due_date || null })
```

`createTaskAction` never throws to the client: any exception inside is logged and returned as `{ status: "failed" }`.

Logging (`@/lib/logger`): one `warn` line per failed upstream call, `msg: "task api call failed"`, fields `op` (`list_tasks` | `create_task`), `reason` (`unset_url` | `timeout` | `unreachable` | `status` | `bad_body`), `status` (when there was one), `duration_ms`. Titles are not logged.

### Components

```ts
// app/_components/task-board.tsx
"use client";
export function TaskBoard(props: { initialTasks: Task[]; loadFailed: boolean }): JSX.Element;
// state: tasks (starts as initialTasks); onCreated(task) appends it.

// app/_components/task-form.tsx
"use client";
export function TaskForm(props: { onCreated: (task: Task) => void }): JSX.Element;

// app/_components/task-list.tsx
export function TaskList(props: { tasks: Task[]; loadFailed: boolean }): JSX.Element;
```

### DOM contract (what tests query)

Per the UX spec (`ux.md`), binding for the acceptance tests:

- `h1` "Tasks"; `section` labelled by `h2` "New task"; `section` labelled by `h2` "All tasks".
- Form: `<form noValidate>`; `<label for="task-title">Title</label>` + `<input id="task-title" name="title" type="text" autocomplete="off">` without `required` / `maxLength`; `<label for="task-due-date">Due date (optional)</label>` + `<input id="task-due-date" name="due_date" type="date">` without `min` / `max`.
- Field errors: `<p id="task-title-error">` / `<p id="task-due-date-error">` directly after their input, text = `"!"` marker (`aria-hidden`) + message; the input then has `aria-invalid="true"` and `aria-describedby` = the error id; both attributes absent when there is no error.
- Form alert: `<div role="alert">` always in the DOM, empty except after a save failure, then `MSG_SAVE_FAILED` (with the `aria-hidden` "!" marker); cleared when a new submit starts.
- Status: visually hidden `<div role="status">` that reads "Task added" after a success.
- Button: `<button type="submit" class="btn btn-primary">` "Add task"; "Adding…" with `aria-disabled="true"` while pending.
- List: `<ol>` of `<li>`, each: title text, then `<time dateTime="YYYY-MM-DD">YYYY-MM-DD</time>` or the text "No due date". Empty: `<p>` "No tasks yet" instead of the `<ol>`. Load failure: `<p>` "Tasks could not be loaded" (marker + error colour); a task created afterwards appears in an `<ol>` below it.

### Behaviour (pseudocode)

```
page:  r = await listTasks(); render <TaskBoard initialTasks={r.ok ? r.tasks : []} loadFailed={!r.ok}/>   // always 200
form submit (preventDefault):
  if pending: return
  clear form alert and status
  errors = validateTaskInput({title})
  if errors: show, focus title, return                      // AC-001.3, no request
  pending = true
  result = await createTaskAction({title, due_date})
  pending = false
  created -> onCreated(result.task); reset fields; clear errors; status "Task added"; focus title   // AC-001.2
  invalid -> show fields; focus first of title, due_date with an error; keep input               // AC-001.4
  failed  -> alert MSG_SAVE_FAILED; keep input; focus stays on the button                         // AC-001.6
```

### Test seams

Acceptance tests need no live Task API: render `await HomePage()` and `TaskBoard` in Vitest with `vi.stubGlobal("fetch", ...)` and `vi.stubEnv("TASK_API_URL", "http://task-api.test")`; the Server Action runs in-process. "The browser sends no request to the Task API" holds by construction (only `lib/task-api.ts` calls `fetch`, and only the server imports it) and is observable as: the stubbed `fetch` is called with `http://task-api.test/tasks` only from the action, never from the client component.

## Data

None in this repo. `Task` is the upstream object, held in client state after the first render; nothing is cached server-side (`force-dynamic`, `no-store`).

## Configuration

| Variable | Default | Description |
|---|---|---|
| `TASK_API_URL` | _(unset: listing and creating fail as "unreachable")_ | Base URL of the Task API, server side only; in-cluster `http://taskboard48-api`, wired by the system's gitops repo. Never a `NEXT_PUBLIC_` variable. |
