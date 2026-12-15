import { listTasks } from "@/lib/task-api";

import { TaskBoard } from "./_components/task-board";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tasks" };

export default async function HomePage() {
  const r = await listTasks();
  return (
    <main id="main-content">
      <h1 className="hero-title">Tasks</h1>
      <TaskBoard initialTasks={r.ok ? r.tasks : []} loadFailed={!r.ok} />
    </main>
  );
}
