import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CreateTaskResult, Task } from "@/lib/tasks";

const createTaskAction = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions", () => ({ createTaskAction }));

import { TaskBoard } from "@/app/_components/task-board";

const titleInput = () => screen.getByLabelText("Title") as HTMLInputElement;
const dueInput = () => screen.getByLabelText("Due date (optional)") as HTMLInputElement;
const button = () => screen.getByRole("button", { name: /Add task|Adding…/ });
const list = () => within(screen.getByRole("region", { name: "All tasks" }));

function fill(title: string, due = "") {
  fireEvent.change(titleInput(), { target: { value: title } });
  fireEvent.change(dueInput(), { target: { value: due } });
}

function renderBoard(initialTasks: Task[] = [], loadFailed = false) {
  render(<TaskBoard initialTasks={initialTasks} loadFailed={loadFailed} />);
}

beforeEach(() => {
  createTaskAction.mockReset();
});

describe("form states", () => {
  it("starts empty with an enabled button, no messages and an empty alert", () => {
    renderBoard();
    expect(titleInput()).toHaveValue("");
    expect(dueInput()).toHaveValue("");
    expect(titleInput()).not.toHaveAttribute("aria-invalid");
    expect(titleInput()).not.toHaveAttribute("aria-describedby");
    expect(button()).toHaveTextContent("Add task");
    expect(button()).not.toHaveAttribute("aria-disabled");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("region", { name: "New task" })).toBeInTheDocument();
  });

  it("shows Adding… with aria-disabled while pending and ignores a second submit", async () => {
    let resolve: (r: CreateTaskResult) => void = () => {};
    createTaskAction.mockReturnValue(new Promise<CreateTaskResult>((r) => (resolve = r)));
    renderBoard();
    fill("Slow", "2020-01-01");
    fireEvent.click(button());
    await waitFor(() => expect(button()).toHaveTextContent("Adding…"));
    expect(button()).toHaveAttribute("aria-disabled", "true");
    expect(button()).not.toBeDisabled();
    expect(titleInput()).toHaveValue("Slow");
    fireEvent.click(button());
    expect(createTaskAction).toHaveBeenCalledTimes(1);
    resolve({ status: "created", task: { id: "1", title: "Slow", due_date: "2020-01-01" } });
    await waitFor(() => expect(button()).toHaveTextContent("Add task"));
    expect(button()).not.toHaveAttribute("aria-disabled");
  });

  it("on success appends the task, clears the form, announces and focuses Title", async () => {
    createTaskAction.mockResolvedValue({ status: "created", task: { id: "n", title: "New", due_date: null } });
    renderBoard([{ id: "a", title: "Old", due_date: "2026-01-01" }]);
    fill("  New  ");
    fireEvent.click(button());
    expect(await list().findByText("New")).toBeInTheDocument();
    expect(createTaskAction).toHaveBeenCalledWith({ title: "  New  ", due_date: "" });
    expect(list().getAllByRole("listitem")).toHaveLength(2);
    await waitFor(() => expect(titleInput()).toHaveValue(""));
    await waitFor(() => expect(titleInput()).toHaveFocus());
    expect(await screen.findByRole("status")).toHaveTextContent("Task added");
  });

  it("clears the status when the next submit starts", async () => {
    createTaskAction.mockResolvedValueOnce({ status: "created", task: { id: "n", title: "One", due_date: null } });
    renderBoard();
    fill("One");
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Task added"));
    createTaskAction.mockReturnValueOnce(new Promise(() => {}));
    fill("Two");
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole("status")).toBeEmptyDOMElement());
  });

  it("shows the required error, focuses Title and sends nothing", async () => {
    renderBoard();
    fill("   ", "2020-01-01");
    fireEvent.click(button());
    expect(await screen.findByText("Enter a title.")).toBeInTheDocument();
    expect(screen.getByText("!", { selector: "[aria-hidden]" })).toBeInTheDocument();
    expect(titleInput()).toHaveAttribute("aria-invalid", "true");
    expect(titleInput()).toHaveAttribute("aria-describedby", "task-title-error");
    await waitFor(() => expect(titleInput()).toHaveFocus());
    expect(titleInput()).toHaveValue("   ");
    expect(dueInput()).toHaveValue("2020-01-01");
    expect(createTaskAction).not.toHaveBeenCalled();
  });

  it("shows the too-long error", async () => {
    renderBoard();
    fill("x".repeat(201));
    fireEvent.click(button());
    expect(await screen.findByText("Title must be 200 characters or fewer.")).toBeInTheDocument();
    expect(createTaskAction).not.toHaveBeenCalled();
  });

  it("shows 422 messages under both fields and focuses Title first", async () => {
    createTaskAction.mockResolvedValue({ status: "invalid", fields: { title: "Bad title", due_date: "Bad date" } });
    renderBoard([{ id: "a", title: "Old", due_date: null }]);
    fill("Valid", "2020-01-01");
    fireEvent.click(button());
    expect(await screen.findByText("Bad title")).toBeInTheDocument();
    expect(screen.getByText("Bad date")).toBeInTheDocument();
    expect(titleInput()).toHaveAttribute("aria-describedby", "task-title-error");
    expect(dueInput()).toHaveAttribute("aria-describedby", "task-due-date-error");
    await waitFor(() => expect(titleInput()).toHaveFocus());
    expect(list().getAllByRole("listitem")).toHaveLength(1);
  });

  it("focuses Due date when only it has a 422 error", async () => {
    createTaskAction.mockResolvedValue({ status: "invalid", fields: { due_date: "Bad date" } });
    renderBoard();
    fill("Valid", "2020-01-01");
    fireEvent.click(button());
    expect(await screen.findByText("Bad date")).toBeInTheDocument();
    await waitFor(() => expect(dueInput()).toHaveFocus());
    expect(titleInput()).not.toHaveAttribute("aria-invalid");
  });

  it("on save failure alerts, keeps input, keeps focus on the button and clears the alert on resubmit", async () => {
    createTaskAction.mockResolvedValueOnce({ status: "failed" });
    renderBoard();
    fill("Keep", "2021-01-01");
    button().focus();
    fireEvent.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent("Task could not be saved, please try again");
    expect(titleInput()).toHaveValue("Keep");
    expect(dueInput()).toHaveValue("2021-01-01");
    expect(button()).toHaveFocus();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    createTaskAction.mockReturnValueOnce(new Promise(() => {}));
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole("alert")).toBeEmptyDOMElement());
  });

  it("treats a thrown action as a save failure", async () => {
    createTaskAction.mockRejectedValue(new Error("boom"));
    renderBoard();
    fill("Keep");
    fireEvent.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent("Task could not be saved, please try again");
    expect(titleInput()).toHaveValue("Keep");
  });
});

describe("list states", () => {
  it("lists tasks in order with time elements or No due date", () => {
    renderBoard([
      { id: "1", title: "First", due_date: "2026-12-20" },
      { id: "2", title: "Second", due_date: null },
    ]);
    const items = list().getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("First");
    expect(items[0].querySelector("time")).toHaveAttribute("datetime", "2026-12-20");
    expect(items[1]).toHaveTextContent("Second");
    expect(items[1]).toHaveTextContent("No due date");
    expect(items[1].querySelector("time")).toBeNull();
    expect(list().queryByText("No tasks yet")).not.toBeInTheDocument();
  });

  it("shows No tasks yet instead of a list when empty", () => {
    renderBoard();
    expect(list().getByText("No tasks yet")).toBeInTheDocument();
    expect(list().queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows the load error without No tasks yet", () => {
    renderBoard([], true);
    expect(list().getByText("Tasks could not be loaded")).toBeInTheDocument();
    expect(list().queryByText("No tasks yet")).not.toBeInTheDocument();
    expect(list().queryByRole("list")).not.toBeInTheDocument();
  });

  it("keeps the load error and shows a created task below it", async () => {
    createTaskAction.mockResolvedValue({ status: "created", task: { id: "z", title: "After", due_date: null } });
    renderBoard([], true);
    fill("After");
    fireEvent.click(button());
    expect(await list().findByText("After")).toBeInTheDocument();
    const error = list().getByText("Tasks could not be loaded");
    const ol = list().getByRole("list");
    expect(error.compareDocumentPosition(ol) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
