# Verification — 001 Task list and create form on the start page

**Result:** pass
**Commit:** 7c671f8 · **Base:** 76c5f31 · **Trace:** 6/6 criteria named by tests (`tests/task-page.test.tsx`) · **Cycle:** 2 (cycle 1 failed AC-001.5 and AC-001.6 as TEST LOOSER on the 5 s timeout)

| Criterion | Verdict | Tests | Implementation | Notes |
|---|---|---|---|---|
| AC-001.1 | met | `tests/task-page.test.tsx::AC-001.1 lists every task in the returned order with title and YYYY-MM-DD or No due date`, `::AC-001.1 shows No tasks yet when the API returns an empty array` | `app/page.tsx:10-14`, `lib/task-api.ts:45-70`, `app/_components/task-list.tsx:16-33` | Asserts the GET URL, 3 items in returned order, titles, `YYYY-MM-DD`, `<time datetime>`, "No due date", and "No tasks yet" with no list for `[]`. |
| AC-001.2 | met | `::AC-001.2 posts the trimmed title and the date to TASK_API_URL, shows the task, clears the form`, `::AC-001.2 sends due_date null when no date is picked and appends after existing tasks`, `::AC-001.2 the form has no native constraints and the date input allows past dates`, `::AC-001.2 the browser sends no request to the Task API: client component %s …`, `::AC-001.2 the Server Action creates the task through the Task API only` | `app/actions.ts:8-15`, `lib/task-api.ts:88-117`, `app/_components/task-form.tsx:58-75`, `app/_components/task-board.tsx:23` | POST URL, body `{title, due_date}` (and `null`), JSON content type, task appended, fields cleared, status "Task added", focus on Title. "No browser request" is checked by source inspection of the client components, the seam design.md names. |
| AC-001.3 | met | `::AC-001.3 %s title shows an error next to the title field and sends nothing` (empty, whitespace), `::AC-001.3 a title over 200 characters after trimming …`, `::AC-001.3 a title of exactly 200 characters plus surrounding spaces is accepted`, `::AC-001.3 the Server Action also refuses an invalid title …`, `::AC-001.3 the error clears after a valid submit` | `lib/tasks.ts:20-25`, `app/_components/task-form.tsx:51-56`, `app/_components/task-form.tsx:98-101`, `app/actions.ts:10-11` | Message text, `aria-invalid`, accessible description, kept input values, zero fetch calls, the 200/201 boundary after trimming. |
| AC-001.4 | met | `::AC-001.4 shows the msg of a title entry next to the title, keeps input and list`, `::AC-001.4 shows the msg of a due_date entry next to the due date field` | `lib/task-api.ts:72-86`, `lib/task-api.ts:118-120`, `app/_components/task-form.tsx:76-79`, `app/_components/task-form.tsx:112-115` | The API's `msg` verbatim at the matching field, input kept, list length unchanged, no save-failure text. |
| AC-001.5 | met | `::AC-001.5 %s: page renders with Tasks could not be loaded and the form` (network, timeout, 503, 500, non-array, non-JSON), `::AC-001.5 the list request is aborted at 5 seconds, not before, and the page still renders`, `::AC-001.5 the list request carries a timeout signal`, `::AC-001.5 TASK_API_URL unset …`, `::AC-001.5 a task created after a load failure shows below the error` | `lib/task-api.ts:11`, `lib/task-api.ts:30-43`, `lib/task-api.ts:45-70`, `app/page.tsx:10-14`, `app/_components/task-list.tsx:8-15` | New test: a fetch that hangs until its signal aborts is still pending at 4999 ms and aborted at 5000 ms, with `timeouts == [5000]`, and the page then shows "Tasks could not be loaded" plus the form. Without a timeout the fetch hangs and the test fails. Status 200 is implied: the page renders without throwing, and `e2e/home.spec.ts` checks 200 with the API unset (that e2e test is outside TRACE). |
| AC-001.6 | met | `::AC-001.6 %s: shows the save error, keeps the input, adds no task` (network, timeout, 500, 503, 200, 502 non-JSON, 201 non-JSON), `::AC-001.6 the POST is aborted at 5 seconds, not before, and the action returns failed`, `::AC-001.6 never retries the POST by itself and clears the alert when a new submit starts`, `::AC-001.6 the Server Action returns failed instead of throwing` | `lib/task-api.ts:30-43`, `lib/task-api.ts:98-126`, `app/actions.ts:16-20`, `app/_components/task-form.tsx:80-83`, `app/_components/task-form.tsx:117-126` | New test: the POST is still pending at 4999 ms, aborted at 5000 ms (`timeouts == [5000]`), sent once, and the action returns `failed`. The parametrised timeout case then shows the UI outcome: the message, kept title and due date, and an unchanged list. |

## Non-goals

The spec lists no non-goals. Template-owned layout is untouched: `app/layout.tsx`, `SiteHeader` and `SiteFooter` are not in the diff. The `globals.css` changes only add rules (one `--error` token plus task-page classes). Removing the hero, cards and steps from `/` is what ux.md asks for. ✔

## Deviations from the plan

- `tests/task-page.test.tsx` is in no task's `files`. It holds the acceptance tests written in the red phase and tightened in cycle 2. Acceptable.
- `contract/001-persistent-tasks-in-postgres-with-web-ui.json` is in no task's `files`. `/component:spec --from-plan` writes it. Acceptable.
- `docs/backlog.md` is in no task's `files`. It is generated by `cplat spec index` and shows status `approved` while the spec says `building`. Acceptable, because the generator owns it.
- Every task (t1 to t4) is `done: true`. Every task file was changed as planned, and `feature-card.tsx` and `icons.tsx` were deleted per design.md.
- ux.md: every screen and state of S1 is present: list, empty, load error, list after a create, and the form's initial, pending ("Adding…" with `aria-disabled`), success, field-error, 422 and save-failed states. ✔

## Contract

Matches design.md: the server-only client in `lib/task-api.ts` with `no-store` and the 5 s `AbortSignal.timeout`, the 422 mapping by the last part of `loc` (array or string), no retry, and the Server Action as the only path from the browser. `TASK_API_URL` is documented in `docs/env-vars.md` and never `NEXT_PUBLIC_`. `tests/contract/adapter.ts` is wired, and the contract check passes in `devbox run ci`. ✔

## Tightened acceptance tests

| File | Reason | Asserts the criterion as written |
|---|---|---|
| `tests/task-page.test.tsx` (commit 7c671f8) | Cycle 1 found AC-001.5 and AC-001.6 TEST LOOSER: nothing proved the 5-second limit. The commit only adds lines: two tests in which, under fake timers, a fetch hangs until its signal aborts and must still be pending at 4999 ms and aborted at 5000 ms, with the requested timeout `[5000]`, for GET (page still renders with the load error) and for POST (the action returns `failed`). No existing assertion was changed or removed. | yes. Caveat: the tests spy on `AbortSignal.timeout`, the mechanism design.md prescribes, so a build that times out another way would also need the spy changed. That is coupling to the implementation, not looseness. |

## Unresolved test-review findings

| Test | Criterion | Finding |
|---|---|---|
| `tests/task-page.test.tsx::AC-001.1 lists every task in the returned order with title and YYYY-MM-DD or No due date` | AC-001.1 | One finding was reported without its text. Likely subject: the fixture names its first item "Second created" (ids `b, a, c`), which reads as contradicting "oldest first". The test asserts the returned order, which is the only order the web can know, so the assertion matches the criterion. The finding is about fixture naming, not looseness. |

## Mutation check (report only)

Skipped: no mutation check for shape web-nextjs yet.
