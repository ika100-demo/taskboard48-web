"use client";

import { useState } from "react";

import type { Task } from "@/lib/tasks";

import { TaskForm } from "./task-form";
import { TaskList } from "./task-list";

export type TaskBoardProps = { initialTasks: Task[]; loadFailed: boolean };

export function TaskBoard({ initialTasks, loadFailed }: TaskBoardProps) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);

  return (
    <>
      <section className="section" aria-labelledby="new-task-heading">
        <div className="section-head">
          <h2 className="section-title" id="new-task-heading">
            New task
          </h2>
        </div>
        <TaskForm onCreated={(task) => setTasks((current) => [...current, task])} />
      </section>
      <section className="section" aria-labelledby="all-tasks-heading">
        <div className="section-head">
          <h2 className="section-title" id="all-tasks-heading">
            All tasks
          </h2>
        </div>
        <TaskList tasks={tasks} loadFailed={loadFailed} />
      </section>
    </>
  );
}
