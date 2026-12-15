import { describe, expect, it } from "vitest";
import {
  MSG_TITLE_REQUIRED,
  MSG_TITLE_TOO_LONG,
  isTask,
  normalizeTitle,
  validateTaskInput,
} from "@/lib/tasks";

describe("normalizeTitle", () => {
  it("trims strings and maps non-strings to empty", () => {
    expect(normalizeTitle("  a b  ")).toBe("a b");
    expect(normalizeTitle(undefined)).toBe("");
    expect(normalizeTitle(5)).toBe("");
  });
});

describe("validateTaskInput", () => {
  it("requires a title", () => {
    expect(validateTaskInput({})).toEqual({ title: MSG_TITLE_REQUIRED });
    expect(validateTaskInput({ title: 3 })).toEqual({ title: MSG_TITLE_REQUIRED });
    expect(validateTaskInput({ title: "   " })).toEqual({ title: MSG_TITLE_REQUIRED });
  });

  it("accepts 200 characters and rejects 201, counted after trimming", () => {
    expect(validateTaskInput({ title: "a".repeat(200) })).toEqual({});
    expect(validateTaskInput({ title: `  ${"a".repeat(200)}  ` })).toEqual({});
    expect(validateTaskInput({ title: "a".repeat(201) })).toEqual({ title: MSG_TITLE_TOO_LONG });
  });
});

describe("isTask", () => {
  it("checks the task shape", () => {
    expect(isTask({ id: "1", title: "t", due_date: null })).toBe(true);
    expect(isTask({ id: "1", title: "t", due_date: "2026-01-02" })).toBe(true);
    expect(isTask({ id: "", title: "t", due_date: null })).toBe(false);
    expect(isTask({ id: 1, title: "t", due_date: null })).toBe(false);
    expect(isTask({ id: "1", title: 2, due_date: null })).toBe(false);
    expect(isTask({ id: "1", title: "t" })).toBe(false);
    expect(isTask(null)).toBe(false);
    expect(isTask("x")).toBe(false);
  });
});
