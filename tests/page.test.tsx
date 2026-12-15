import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HomePage, { metadata } from "@/app/page";

async function renderPage() {
  render(await HomePage());
}

describe("HomePage", () => {
  beforeEach(() => {
    vi.stubEnv("TASK_API_URL", "http://task-api.test");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } })),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("owns the main landmark the skip link targets", async () => {
    await renderPage();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });

  it("renders a single level-1 heading Tasks and the two sections", async () => {
    await renderPage();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Tasks"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["New task", "All tasks"]);
  });

  it("sets the page title", () => {
    expect(metadata.title).toBe("Tasks");
  });
});
