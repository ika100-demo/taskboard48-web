---
spec_id: 001-task-list-and-create-form-on-the-start
title: Task list and create form on the start page
status: done
priority: P1
shape: web-nextjs
parent: ika100-demo/taskboard48-gitops:001-persistent-tasks-in-postgres-with-web-ui
---

# 001 — Task list and create form on the start page

## Problem

The Task API of taskboard48 keeps tasks in memory: every restart or redeploy loses all tasks, and the API can run as a single replica only, because each process would hold its own list. People also have no way to use the system without calling the API by hand, since the web site has no features yet. This feature keeps tasks in a Postgres database, so that they survive restarts and are shared by every API instance, and lets people see and create tasks in the web UI.

## System context

Slice of the system plan `001-persistent-tasks-in-postgres-with-web-ui` in `ika100-demo/taskboard48-gitops` for `taskboard48-web` (web-nextjs). The system criteria and the contract below are binding: every criterion of this spec implements one of them and names it: `(system AC-<NNN>.<n>)`.

### System criteria

- **AC-001.5** Given tasks exist, when a person opens the web UI's start page, then it lists every task with its title and its due date as `YYYY-MM-DD` (or "No due date" when it has none), oldest first; given no task exists, the page shows "No tasks yet".
- **AC-001.6** Given a person is on the web UI's start page, when they enter a title (and optionally pick a due date) and submit the form, then the new task appears in the list without a manual page reload, the form is cleared, and the task is returned by `GET /tasks` of the Task API.
- **AC-001.7** Given a person is on the web UI's start page, when they submit the form with an empty or whitespace-only title, or a title longer than 200 characters, then an error message is shown next to the title field, their input stays in the form, and no task is created.
- **AC-001.8** Given the Task API cannot be reached or answers with an error, when a person opens the start page or submits the form, then the page still loads and shows "Tasks could not be loaded" (listing) or "Task could not be saved, please try again" (creating), and the entered input stays in the form.

### Contract

Provider: `taskboard48-api`, reached in-cluster at `http://taskboard48-api` (`TASK_API_URL` of the web). Consumer:
`taskboard48-web` (server side only). JSON, UTF-8, no authentication.

**Task object**

| field | type | notes |
|---|---|---|
| `id` | string | non-empty, opaque, server-generated, unique, stable across restarts |
| `title` | string | trimmed, 1 to 200 characters |
| `due_date` | string or null | calendar date `YYYY-MM-DD`, or `null` |

**`GET /tasks`** — 200 with a JSON array of every task object, oldest first (creation order); `[]` when there is none.
503 `{"detail": "<string>"}` when the database cannot be reached.

**`POST /tasks`** — request `{"title": string, "due_date": string | null}`; `due_date` may be omitted (same as null);
unknown extra fields are ignored. 201 with the created task object. 422 on invalid input (see Errors). 503
`{"detail": "<string>"}` when the database cannot be reached; the task is then not stored.

**`GET /ready`** — 200 when the database answers a check query, else 503. **`GET /health`** — 200 while the process runs,
independent of the database.

No events.

### Rules

```yaml
rules:
  - id: title-required
    endpoint: POST /tasks
    field: title
    kind: required
    value: true
    code: missing
    provider: taskboard48-api
    consumers: [taskboard48-web]
  - id: title-min
    endpoint: POST /tasks
    field: title
    kind: min_length
    value: 1
    code: string_too_short
    provider: taskboard48-api
    consumers: [taskboard48-web]
  - id: title-max
    endpoint: POST /tasks
    field: title
    kind: max_length
    value: 200
    code: string_too_long
    provider: taskboard48-api
    consumers: [taskboard48-web]
```

Prose rules: the title length is counted after trimming surrounding whitespace, so a whitespace-only title fails `title-min`.
`title` must be a JSON string (else 422, `type` string_type). `due_date` is optional; when present and not null it must be a
real calendar date in exactly `YYYY-MM-DD` form (else 422 with `loc` ending in `due_date`, `type` value_error); past dates are
accepted. The web UI checks the title rules before sending; it sends the date from a date input, so it does not check the date.

### Errors

`service-python` provider:

```yaml
errors:
  status: 422
  body: {list: detail, field: loc, rule: type, message: msg}
  unlisted: {message: "Task could not be saved, please try again"}
  shown: {taskboard48-web: provider}
```

A 422 body is FastAPI's native form: `{"detail": [{"loc": ["body", "title"], "type": "string_too_long", "msg": "..."}]}`.
The web maps an entry by the last part of `loc` and shows its `msg` next to that field, keeping the input.

503 (database down) has `{"detail": "<string>"}`. The web treats a 503, any other status the contract does not list for the
call, a body that is not the stated JSON, a timeout or an unreachable API alike: listing shows "Tasks could not be loaded",
creating shows "Task could not be saved, please try again" and keeps the input. It never retries a `POST /tasks` by itself.

### Timeouts

- Web to Task API, `GET /tasks` and `POST /tasks`: 5 seconds per request (connect and response together), no automatic retry.
  On timeout or connection error the web behaves as for an unlisted response (above); the page itself still renders.
- Task API to Postgres: connect timeout 3 seconds, statement timeout 3 seconds; when either is hit, or no connection can be
  obtained, the request answers 503 within 5 seconds and a write is rolled back (no partial task).
- `GET /ready`: its database check uses a 1 second timeout and answers 503 on failure, so Kubernetes takes the instance out of
  rotation until the database is back (A7).
- A slow or down database therefore never makes the web wait longer than its own 5 seconds.

### Contract rules

Copy: `contract/001-persistent-tasks-in-postgres-with-web-ui.json`, from plan `001-persistent-tasks-in-postgres-with-web-ui` at `ika100-demo/taskboard48-gitops@95d5578`. The repo's contract check reads it.

| Rule | Endpoint | Field | Kind | Value | Status | Code | Role |
|---|---|---|---|---|---|---|---|
| title-max | POST /tasks | title | max_length | 200 | 422 | string_too_long | consumer |
| title-min | POST /tasks | title | min_length | 1 | 422 | string_too_short | consumer |
| title-required | POST /tasks | title | required | True | 422 | missing | consumer |

Errors: status 422; body `detail[]` of objects with `loc`, `type`, `msg`; the message shown: the provider's message at the field; responses the contract does not list: show "Task could not be saved, please try again".

### Provided by the system

The gitops part of this plan wires these for this repo; rely on them, do not ask for them again:

- env `TASK_API_URL=http://taskboard48-api`

### Notes for this repo

Read `TASK_API_URL` server-side only (never a `NEXT_PUBLIC_` variable); document it in docs/env-vars.md. The browser talks
to the web's own server (server component plus a route handler or server action), which calls the Task API. English
wording as in the system spec (A8). No authentication (A4).

## Stories

<!-- As a <persona>, I want <goal>, so that <benefit>. -->

## Acceptance criteria

- **AC-001.1** Given the Task API's `GET /tasks` returns tasks, when a person opens `/`, then the page lists every task in the returned order (oldest first) with its title and its `due_date` as `YYYY-MM-DD`, or "No due date" when `due_date` is null; given it returns `[]`, the page shows "No tasks yet" (system AC-001.5)
- **AC-001.2** Given a person is on `/`, when they enter a title, optionally pick a due date in a date input (past dates allowed) and submit, then the web server sends `POST /tasks` with `{"title", "due_date"}` (null when no date) to the Task API at `TASK_API_URL`, the returned task appears in the list without a page reload, and the form is cleared; the browser itself sends no request to the Task API (system AC-001.6)
- **AC-001.3** Given a person is on `/`, when they submit with an empty or whitespace-only title, or a title longer than 200 characters after trimming, then an error message is shown next to the title field, their input stays in the form, and no `POST /tasks` is sent (system AC-001.7)
- **AC-001.4** Given the Task API answers `POST /tasks` with 422 and a `detail` entry whose `loc` ends in `title` or `due_date`, when the person submits, then that entry's `msg` is shown next to that field, the input stays in the form, and the list is unchanged (system AC-001.7)
- **AC-001.5** Given the Task API cannot be reached, does not answer within 5 seconds, or answers `GET /tasks` with anything other than 200 and a JSON array, when a person opens `/`, then the page still loads with status 200, shows "Tasks could not be loaded" and still shows the create form (system AC-001.8)
- **AC-001.6** Given the Task API cannot be reached, does not answer within 5 seconds, or answers `POST /tasks` with anything other than 201 or 422, when a person submits the form, then "Task could not be saved, please try again" is shown, the entered title and due date stay in the form, and no task is added to the list (system AC-001.8)

## Non-goals

## Assumptions

<!-- Spec 149: decisions taken by default, approved with the spec. One bullet each: - **A1** <the decision> (other option: <…>; affects AC-…). A revised one is struck through (~~…~~), never deleted. -->

## Open questions

<!-- Only what may not be decided by default (spec 149): security or access, money, destroying or migrating data, or a request too ambiguous to build. Approval is refused while any is open. Strike answered ones (~~…~~) and fold the answer into the criteria. -->

<!-- Priority levels (spec 196) for the product-manager's PRIORITY line: P0 an outage, data loss, a security problem, or something that blocks all other work; P1 a normal bug or feature; the fallback when nothing signals urgency; P2 cosmetic, a convenience, or something with an easy workaround. A reason is "P<n>: <phrase>", one of: P0: outage, data loss, security problem, blocks all other work; P1: normal bug or feature; P2: cosmetic, convenience, easy workaround. -->

## Changelog

- 2026-12-15 created from the system plan, with its criteria (spec 147)
- 2026-12-15 approved
- 2026-12-15 building
- 2026-12-15 done
