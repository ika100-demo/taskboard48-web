export type Task = { id: string; title: string; due_date: string | null };
export type TaskInput = { title: string; due_date: string };
export type TaskField = "title" | "due_date";
export type FieldErrors = Partial<Record<TaskField, string>>;
export type CreateTaskResult =
  | { status: "created"; task: Task }
  | { status: "invalid"; fields: FieldErrors }
  | { status: "failed" };

export const TITLE_MAX = 200;
export const MSG_TITLE_REQUIRED = "Enter a title.";
export const MSG_TITLE_TOO_LONG = "Title must be 200 characters or fewer.";
export const MSG_LOAD_FAILED = "Tasks could not be loaded";
export const MSG_SAVE_FAILED = "Task could not be saved, please try again";

export function normalizeTitle(title: unknown): string {
  return typeof title === "string" ? title.trim() : "";
}

export function validateTaskInput(body: { title?: unknown }): FieldErrors {
  const title = normalizeTitle(body.title);
  if (title === "") return { title: MSG_TITLE_REQUIRED };
  if (title.length > TITLE_MAX) return { title: MSG_TITLE_TOO_LONG };
  return {};
}

export function isTask(value: unknown): value is Task {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    v.id !== "" &&
    typeof v.title === "string" &&
    (typeof v.due_date === "string" || v.due_date === null)
  );
}
