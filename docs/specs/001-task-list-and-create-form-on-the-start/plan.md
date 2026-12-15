---
spec_id: 001-task-list-and-create-form-on-the-start
shape: web-nextjs
spec_hash: 2c358214e2e6
summary: Start page lists the Task API's tasks and creates new ones through a Server Action, with browser and API validation and failure messages
tasks:
  - id: t1
    title: Task domain module, server-only Task API client and create Server Action
    files: [lib/tasks.ts, lib/task-api.ts, app/actions.ts, docs/env-vars.md, tests/tasks.test.ts, tests/task-api.test.ts, tests/actions.test.ts]
    covers: [AC-001.1, AC-001.2, AC-001.3, AC-001.4, AC-001.5, AC-001.6]
    parallel_safe: true
    depends_on: []
    done: true
  - id: t2
    title: Task board, form and list client components with their styles
    files: [app/_components/task-board.tsx, app/_components/task-form.tsx, app/_components/task-list.tsx, app/globals.css, tests/task-board.test.tsx]
    covers: [AC-001.1, AC-001.2, AC-001.3, AC-001.4, AC-001.5, AC-001.6]
    parallel_safe: true
    depends_on: [t1]
    done: true
  - id: t3
    title: Turn the start page into the task page
    files: [app/page.tsx, app/_components/feature-card.tsx, app/_components/icons.tsx, tests/page.test.tsx, e2e/home.spec.ts, e2e/smoke.spec.ts]
    covers: [AC-001.1, AC-001.2, AC-001.5]
    parallel_safe: true
    depends_on: [t2]
    done: true
  - id: t4
    title: Wire the consumer contract check to the task form
    files: [tests/contract/adapter.ts]
    covers: [AC-001.3, AC-001.4, AC-001.6]
    parallel_safe: true
    depends_on: [t2]
    done: true
---

# Plan — 001 Task list and create form on the start page

Design: [design.md](design.md). UX: [ux.md](ux.md). Levels: t1 → t2 → t3, t4.

## t1 — Task domain module, server-only Task API client and create Server Action

**Files:** lib/tasks.ts, lib/task-api.ts, app/actions.ts, docs/env-vars.md, tests/tasks.test.ts, tests/task-api.test.ts, tests/actions.test.ts
**Covers:** AC-001.1, AC-001.2, AC-001.3, AC-001.4, AC-001.5, AC-001.6
**Goal:** everything below the UI: the `Task` types, the title rules and messages, the Task API calls with their 5 s timeout and failure collapsing, the 422 mapping, and the `createTaskAction` Server Action the form calls, exactly as in design.md "Server-side module interfaces".

**Implementation notes:**
- `lib/tasks.ts`: client-safe (no Node or `process` imports); exports the types, constants and messages of the design verbatim; `validateTaskInput` handles a missing or non-string `title` (the contract check removes the field) as required.
- `lib/task-api.ts`: read `process.env.TASK_API_URL` per call (tests stub it); strip trailing slashes, append `/tasks`; `fetch(..., { cache: "no-store", signal: AbortSignal.timeout(5000) })`.
- `listTasks`: success only on 200 + JSON array whose every item passes `isTask`; anything else, including a thrown `fetch` or JSON error, is `{ ok: false }`.
- `createTask`: 201 + `isTask` body → `created`; 422 → map `detail[]` by the last part of `loc` (array or plain string) to `title` / `due_date`, first entry per field wins; no mappable entry → `failed`; every other outcome → `failed`. Never retries.
- One `logger.warn("task api call failed", { op, reason, status?, duration_ms })` per failure; never log titles.
- `app/actions.ts`: `"use server"`; validate, return `invalid` without calling `fetch`; send `{ title: normalizeTitle(title), due_date: due_date || null }`; wrap in try/catch, returning `failed`.
- `docs/env-vars.md`: add a "Task API" section with the `TASK_API_URL` row from design.md "Configuration".
- Unit tests stub `fetch` (`vi.stubGlobal`) and `TASK_API_URL` (`vi.stubEnv`): each failure reason, the abort on timeout (a `fetch` that rejects with a `TimeoutError` `DOMException`), the URL join, string and array `loc`, whitespace and 200/201-character titles.

**Done when:** the unit tests pass and `devbox run typecheck` is clean; the acceptance tests mostly need the UI (t2, t3).

## t2 — Task board, form and list client components with their styles

**Files:** app/_components/task-board.tsx, app/_components/task-form.tsx, app/_components/task-list.tsx, app/globals.css, tests/task-board.test.tsx
**Covers:** AC-001.1, AC-001.2, AC-001.3, AC-001.4, AC-001.5, AC-001.6
**Goal:** the "New task" form and the "All tasks" area of ux.md, with the DOM contract, behaviour and focus rules of design.md.

**Implementation notes:**
- `TaskBoard` (`"use client"`): `useState(initialTasks)`; renders `TaskForm onCreated={append}` then `TaskList`.
- `TaskList`: `<ol>` with `<time dateTime>` or "No due date"; "No tasks yet" when empty and loaded; "Tasks could not be loaded" when `loadFailed`, with an `<ol>` below it once tasks were created.
- `TaskForm` (`"use client"`): controlled inputs, `<form noValidate>`, no `required` / `maxLength` / `min` / `max` (UX notes); submit runs the design's pseudocode; pending guard plus `aria-disabled`, label "Adding…".
- Ids, `aria-invalid`, `aria-describedby`, the always-present `role="alert"` and visually hidden `role="status"` exactly as in design.md "DOM contract"; the "!" marker is `aria-hidden`.
- Focus: success and browser error → Title; 422 → first field with an error (Title before Due date); failure → leave focus on the button. Use refs and set focus in an effect after the state commit.
- `app/globals.css`: add `--error` for light and dark (at least 4.5:1 against `--surface` and `--bg`), a `.visually-hidden` utility, and styles for fields, field errors, the form alert and list rows, built from the existing tokens; the `.card` panels without the hover lift.
- `tests/task-board.test.tsx`: mock `@/app/actions` and cover each form state of ux.md and each list state; assert effect-driven state with `findBy` / `waitFor`.

**Done when:** the acceptance tests for AC-001.2, AC-001.3, AC-001.4 and AC-001.6 that render `TaskBoard` pass, plus the unit tests; `devbox run quality` is clean.

## t3 — Turn the start page into the task page

**Files:** app/page.tsx, app/_components/feature-card.tsx, app/_components/icons.tsx, tests/page.test.tsx, e2e/home.spec.ts, e2e/smoke.spec.ts
**Covers:** AC-001.1, AC-001.2, AC-001.5
**Goal:** `/` renders `h1` "Tasks" and `TaskBoard` fed by `listTasks()`, always with status 200; the template hero, cards and steps go.

**Implementation notes:**
- `app/page.tsx`: `export const dynamic = "force-dynamic"`; `export const metadata = { title: "Tasks" }`; `async` default export: `const r = await listTasks()`, render `<main id="main-content">`, `h1`, `<TaskBoard initialTasks={r.ok ? r.tasks : []} loadFailed={!r.ok} />`.
- Delete `app/_components/feature-card.tsx` and `app/_components/icons.tsx` (only the old page used them; see design.md).
- `tests/page.test.tsx`: rewrite for the new page (`render(await HomePage())`, stubbed `fetch` / `TASK_API_URL`): main landmark id, one `h1` "Tasks", `h2`s "New task" and "All tasks", the title metadata.
- `e2e/home.spec.ts`: `h1` "Tasks" instead of "taskboard48-web"; replace the "Check health" link test by a direct `/api/health` request check; keep the 404 and phone-width tests. Locally `TASK_API_URL` is unset, so assert the page loads with 200 and the form is visible, not the list content.
- `e2e/smoke.spec.ts`: keep the root check; add a read-only `@smoke` test that `/` shows "All tasks" and not "Tasks could not be loaded"; add a `@smoke @writes` test that creates `smoke-<uuid>` through the form (after `gotoHydrated`) and sees it in the list.

**Done when:** the acceptance tests for AC-001.1 and AC-001.5 pass, all acceptance tests pass, and `devbox run test` meets the coverage gate.

## t4 — Wire the consumer contract check to the task form

**Files:** tests/contract/adapter.ts
**Covers:** AC-001.3, AC-001.4, AC-001.6
**Goal:** `tests/contract.test.ts` passes for every case of `contract/001-persistent-tasks-in-postgres-with-web-ui.json`.

**Implementation notes:**
- `base`: `{ title: "Contract task", due_date: null }`.
- `validate`: return `validateTaskInput(body)` (keys `title` only).
- `showResponse`: `vi.stubEnv("TASK_API_URL", "http://task-api.test")`, stub `fetch` to answer with `response.status` and `JSON.stringify(response.body)`, render `<TaskBoard initialTasks={[]} loadFailed={false} />`, type a valid title, submit, wait until the button is "Add task" again, then return `fields` from the texts of `#task-title-error` / `#task-due-date-error` (marker removed) and `form` from the `role="alert"` text when non-empty; unstub afterwards.
- The response cases send `loc` as the plain string `"title"`; t1's mapping handles it.

**Done when:** every `contract` test in `devbox run test` passes.
