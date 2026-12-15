// Project-owned: wires the contract check (tests/contract.test.ts) to the task form (spec 110).
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { vi } from "vitest";

import { TaskBoard } from "@/app/_components/task-board";
import type { ContractAdapter, FieldErrors } from "@/lib/contract/engine";
import { validateTaskInput } from "@/lib/tasks";

function shownText(id: string): string | undefined {
  const element = document.getElementById(id);
  if (!element) return undefined;
  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelector(".msg-marker")?.remove();
  return clone.textContent?.trim() || undefined;
}

export const adapter: ContractAdapter = {
  base: () => ({ title: "Contract task", due_date: null }),
  validate: (_endpoint, body) => validateTaskInput(body) as FieldErrors,
  showResponse: async (_endpoint, response) => {
    vi.stubEnv("TASK_API_URL", "http://task-api.test");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(response.body), { status: response.status })),
    );
    try {
      render(createElement(TaskBoard, { initialTasks: [], loadFailed: false }));
      fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Contract task" } });
      fireEvent.click(screen.getByRole("button", { name: "Add task" }));
      await screen.findByRole("button", { name: "Adding…" }).catch(() => undefined);
      await waitFor(() => screen.getByRole("button", { name: "Add task" }));

      const fields: FieldErrors = {};
      const title = shownText("task-title-error");
      const due = shownText("task-due-date-error");
      if (title) fields.title = title;
      if (due) fields.due_date = due;
      const form = screen.getByRole("alert").textContent?.replace(/^!/, "").trim();
      return form ? { fields, form } : { fields };
    } finally {
      cleanup();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  },
};
