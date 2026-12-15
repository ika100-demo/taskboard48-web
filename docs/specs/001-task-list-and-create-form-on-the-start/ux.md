---
spec_id: 001-task-list-and-create-form-on-the-start
spec_hash: 2c358214e2e6
---

# UX — 001 Task list and create form on the start page

One screen: the start page `/` becomes the task page. The template's hero, "What's included" cards and "Get started" steps are removed from `/`; the root layout (skip link, `SiteHeader`, `SiteFooter`, `HydrationMarker`) stays unchanged.

## Flows

The spec has no stories, so the flows follow the criteria.

### F1 See the tasks

1. The person opens `/` (from the address bar or the brand link in the header). (AC-001.1)
2. The server reads `GET /tasks` and renders the page with the tasks in the returned order, oldest first, each with its title and its due date as `YYYY-MM-DD`, or "No due date". (AC-001.1)
3. With no tasks, the list area shows "No tasks yet". (AC-001.1)
4. If the Task API cannot be reached, times out after 5 seconds or answers with anything other than 200 and a JSON array, the page still loads with status 200. The list area shows "Tasks could not be loaded" and the create form works as usual. (AC-001.5)

### F2 Create a task

1. On `/` the person types a title in "Title". (AC-001.2)
2. If they want, they pick a date in "Due date" (a native date input; past dates are allowed). (AC-001.2)
3. They press "Add task" (or Enter in either field). The button shows "Adding…" and is disabled until the answer comes back. The fields keep their values. (AC-001.2)
4. The browser sends the form to the web's own server (server action or route handler), never to the Task API. The server sends `POST /tasks` with `{"title", "due_date"}`, with `due_date` null when no date was picked. (AC-001.2)
5. On 201 the returned task is added at the end of the list without a page reload, the form is cleared, and focus returns to "Title" so the next task can be typed. (AC-001.2)

### F3 Invalid title (checked in the browser)

1. The person presses "Add task" with an empty or whitespace-only title, or a title longer than 200 characters after trimming. (AC-001.3)
2. No request is sent. An error message appears directly under "Title", the field is marked invalid and gets focus, and the title and due date keep their values. (AC-001.3)
3. The person fixes the title and submits again. The error clears when the submit is valid (F2). (AC-001.3)

### F4 Rejected by the Task API (422)

1. The person submits a title that passes the browser check, and the Task API answers 422. (AC-001.4)
2. For every `detail` entry whose `loc` ends in `title` or `due_date`, that entry's `msg` is shown under the matching field, exactly as the API sent it. The first field with an error gets focus. The input stays and the list does not change. (AC-001.4)

### F5 Save failed

1. The person submits a valid form, and the Task API cannot be reached, does not answer within 5 seconds, or answers with anything other than 201 or 422. (AC-001.6)
2. "Task could not be saved, please try again" appears in the form above the button. The title and due date stay, no task is added to the list, and there is no automatic retry. (AC-001.6)
3. The person presses "Add task" again to retry. The message is removed when the new submit starts. (AC-001.6)

## Screens

### S1 Task page — route `/`

Purpose: list every task and add a new one. Server component page. The list's initial data is rendered on the server; the form and the list it adds to are a client component.

Page `<title>`: "Tasks · taskboard48-web" (the layout's title template).

Elements in order:

1. `SiteHeader` (reused, unchanged).
2. `<main id="main-content">`.
3. `h1` "Tasks".
4. Section "New task" (`h2` "New task", `aria-labelledby`), a form containing:
   - Label "Title" and a text input (`name="title"`, `autocomplete="off"`). Its field error, when there is one, goes directly below it.
   - Label "Due date (optional)" and `<input type="date" name="due_date">`, with no `min`/`max`. Its field error, when there is one, goes directly below it.
   - The form-level message area (save failure), shown only when there is something to say.
   - Button "Add task" (`.btn .btn-primary`, `type="submit"`).
5. Section "All tasks" (`h2` "All tasks", `aria-labelledby`), holding one of:
   - an ordered list `<ol>` of tasks; each item shows the title (wrapping, full text) and below it the due date as `<time dateTime="YYYY-MM-DD">YYYY-MM-DD</time>` or the muted text "No due date";
   - the empty message "No tasks yet";
   - the load-error message "Tasks could not be loaded".
6. `SiteFooter` (reused, unchanged).

```
+------------------------------------------------------------+
| [T] taskboard48-web                 Health  Ready  Metrics |
+------------------------------------------------------------+
| Tasks                                                (h1)  |
|                                                            |
| New task                                             (h2)  |
| +--------------------------------------------------------+ |
| | Title                                                  | |
| | [______________________________________________]       | |
| | ! Enter a title.                (field error, if any)  | |
| | Due date (optional)                                    | |
| | [yyyy-mm-dd ▾]                                         | |
| | ! Task could not be saved, please try again. (if any)  | |
| | [ Add task ]                                           | |
| +--------------------------------------------------------+ |
|                                                            |
| All tasks                                            (h2)  |
| +--------------------------------------------------------+ |
| | Buy milk                                               | |
| | 2026-12-20                                             | |
| |--------------------------------------------------------| |
| | Write report                                           | |
| | No due date                                            | |
| +--------------------------------------------------------+ |
+------------------------------------------------------------+
| footer                                                     |
+------------------------------------------------------------+
```

Reuses: `SiteHeader`, `SiteFooter`, `HydrationMarker` (layout); `.section`, `.section-head`, `.section-title`, `.btn`, `.btn-primary`, `.card` (form panel and list container, without the hover lift), and the tokens `--muted`, `--border`, `--surface` and the `:focus-visible` ring from `globals.css`. The page needs new styles for form fields, field errors and list rows, built from the existing tokens. An error colour token (none exists yet) must meet 4.5:1 contrast in light and dark mode.

Notes for the architect:
- Do not put `required` or `maxLength` on the title input. Native validation would block the submit with a browser bubble instead of the message next to the field (AC-001.3), and `maxLength` would stop a person from typing more than 200 characters at all.
- Count the title length after trimming, and send the trimmed title. Send the date input's value as `due_date`, or null when it is empty.

Criteria: AC-001.1, AC-001.2, AC-001.3, AC-001.4, AC-001.5, AC-001.6.

## States

### S1 Task page — list area ("All tasks")

| State | What the person sees |
|---|---|
| Loading | No separate loading state. The list is rendered on the server before the page is sent, and the server waits at most 5 seconds for the Task API. (AC-001.1, AC-001.5) |
| Empty | "No tasks yet" (muted paragraph in place of the list). (AC-001.1) |
| Success | The tasks, oldest first: title, then `YYYY-MM-DD` or "No due date". (AC-001.1) |
| Error | "Tasks could not be loaded" (paragraph in place of the list, with a "!" marker in front and error-coloured text). The page status is 200 and the form is shown and works. (AC-001.5) |
| After a create | The new task is added as the last item. If the list was empty, "No tasks yet" is replaced by a list with that one task. If the list had failed to load, "Tasks could not be loaded" stays and the new task is shown in a list below it. (AC-001.2) |

### S1 Task page — form ("New task")

| State | What the person sees |
|---|---|
| Empty (initial) | Empty "Title" and "Due date (optional)" fields, "Add task" enabled, no messages. (AC-001.2) |
| Loading (submitting) | The button reads "Adding…" and is disabled (`aria-disabled`, no double submit). The fields keep their values. (AC-001.2) |
| Success | The fields are cleared, focus is on "Title", the new task is in the list, and the screen-reader-only status says "Task added". No visible banner. (AC-001.2) |
| Error — title empty or whitespace-only (browser) | Under "Title": "Enter a title." The input is kept and nothing is sent. (AC-001.3) |
| Error — title over 200 characters after trimming (browser) | Under "Title": "Title must be 200 characters or fewer." The input is kept and nothing is sent. (AC-001.3) |
| Error — 422 from the Task API | Under "Title" and/or "Due date (optional)": the `msg` of the matching `detail` entry, shown as the API sent it. The input is kept and the list is unchanged. (AC-001.4) |
| Error — save failed | Above the button: "Task could not be saved, please try again". The input is kept and the list is unchanged. (AC-001.6) |

All error texts begin with a "!" marker (`aria-hidden`) and use error-coloured text, so colour is never the only signal.

## Accessibility

- **Headings:** `h1` "Tasks"; `h2` "New task" and `h2` "All tasks". Each section is labelled by its heading.
- **Landmarks:** the skip link "Skip to content" (layout) goes to `<main id="main-content">`.
- **Keyboard order:** skip link → brand → header links (Health, Ready, Metrics) → Title → Due date → Add task. The task list has no interactive elements. Enter in Title or Due date submits the form.
- **Labels:** every input has a visible `<label for>`: "Title" and "Due date (optional)". The button text is "Add task", or "Adding…" while it waits.
- **Field errors:** each error has an id. Its input gets `aria-invalid="true"` and `aria-describedby` pointing to the error. Both are removed when the error clears.
- **Focus after each action:**
  - Success: focus moves to "Title" (now empty).
  - Browser title error: focus moves to "Title".
  - 422: focus moves to the first field with an error (Title before Due date).
  - Save failure: focus stays on "Add task", so pressing Enter again retries. The message is announced (below).
- **Announcements:** the save-failure message is in a `role="alert"` container that is always in the DOM and starts empty. A visually hidden `role="status"` (polite) region announces "Task added" on success. Field errors are read through the focus move and `aria-describedby`. The load error "Tasks could not be loaded" is static text read in page order.
- **Colour-independent:** every error has text and a "!" marker. "No due date" is text, not just a muted style. Errors and muted text meet 4.5:1 contrast in light and dark mode.
- **List semantics:** an `<ol>` (the order is meaningful: oldest first). Dates are in `<time dateTime>`.
- **Motion:** no new animation. The existing `prefers-reduced-motion` rules apply.
