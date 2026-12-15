"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { createTaskAction } from "@/app/actions";
import { MSG_SAVE_FAILED, validateTaskInput, type FieldErrors, type Task } from "@/lib/tasks";

export type TaskFormProps = { onCreated: (task: Task) => void };

type FocusTarget = "title" | "due_date" | null;

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p className="msg-error" id={id}>
      <span className="msg-marker" aria-hidden="true">
        !
      </span>
      <span>{message}</span>
    </p>
  );
}

export function TaskForm({ onCreated }: TaskFormProps) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveFailed, setSaveFailed] = useState(false);
  const [added, setAdded] = useState(false);
  const [pending, setPending] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget; n: number }>({ target: null, n: 0 });

  const pendingRef = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusRequest.target === "title") titleRef.current?.focus();
    else if (focusRequest.target === "due_date") dueRef.current?.focus();
  }, [focusRequest]);

  function requestFocus(target: FocusTarget) {
    setFocusRequest((prev) => ({ target, n: prev.n + 1 }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    setSaveFailed(false);
    setAdded(false);

    const browserErrors = validateTaskInput({ title });
    if (browserErrors.title) {
      setErrors(browserErrors);
      requestFocus("title");
      return;
    }

    pendingRef.current = true;
    setPending(true);
    let result: Awaited<ReturnType<typeof createTaskAction>>;
    try {
      result = await createTaskAction({ title, due_date: dueDate });
    } catch {
      result = { status: "failed" };
    }
    pendingRef.current = false;
    setPending(false);

    if (result.status === "created") {
      onCreated(result.task);
      setTitle("");
      setDueDate("");
      setErrors({});
      setAdded(true);
      requestFocus("title");
    } else if (result.status === "invalid") {
      setErrors(result.fields);
      if (result.fields.title) requestFocus("title");
      else if (result.fields.due_date) requestFocus("due_date");
    } else {
      setErrors({});
      setSaveFailed(true);
    }
  }

  return (
    <form className="card card-static task-form" noValidate onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="task-title">Title</label>
        <input
          ref={titleRef}
          id="task-title"
          name="title"
          type="text"
          autoComplete="off"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={errors.title ? "true" : undefined}
          aria-describedby={errors.title ? "task-title-error" : undefined}
        />
        {errors.title ? <FieldError id="task-title-error" message={errors.title} /> : null}
      </div>
      <div className="field">
        <label htmlFor="task-due-date">Due date (optional)</label>
        <input
          ref={dueRef}
          id="task-due-date"
          name="due_date"
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          aria-invalid={errors.due_date ? "true" : undefined}
          aria-describedby={errors.due_date ? "task-due-date-error" : undefined}
        />
        {errors.due_date ? <FieldError id="task-due-date-error" message={errors.due_date} /> : null}
      </div>
      <div role="alert" className="form-alert">
        {saveFailed ? (
          <p className="msg-error">
            <span className="msg-marker" aria-hidden="true">
              !
            </span>
            <span>{MSG_SAVE_FAILED}</span>
          </p>
        ) : null}
      </div>
      <div role="status" className="visually-hidden">
        {added ? "Task added" : ""}
      </div>
      <div>
        <button type="submit" className="btn btn-primary" aria-disabled={pending ? "true" : undefined}>
          {pending ? "Adding…" : "Add task"}
        </button>
      </div>
    </form>
  );
}
