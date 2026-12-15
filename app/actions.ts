"use server";

import { logger } from "@/lib/logger";
import { createTask } from "@/lib/task-api";
import { normalizeTitle, validateTaskInput } from "@/lib/tasks";
import type { CreateTaskResult, TaskInput } from "@/lib/tasks";

export async function createTaskAction(input: TaskInput): Promise<CreateTaskResult> {
  try {
    const errors = validateTaskInput(input);
    if (Object.keys(errors).length > 0) return { status: "invalid", fields: errors };
    return await createTask({
      title: normalizeTitle(input.title),
      due_date: input.due_date || null,
    });
  } catch (error) {
    logger.warn("create task action failed", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return { status: "failed" };
  }
}
