import { MSG_LOAD_FAILED, type Task } from "@/lib/tasks";

export type TaskListProps = { tasks: Task[]; loadFailed: boolean };

export function TaskList({ tasks, loadFailed }: TaskListProps) {
  return (
    <>
      {loadFailed ? (
        <p className="msg-error">
          <span className="msg-marker" aria-hidden="true">
            !
          </span>
          <span>{MSG_LOAD_FAILED}</span>
        </p>
      ) : null}
      {tasks.length > 0 ? (
        <ol className="card card-static task-items">
          {tasks.map((task) => (
            <li key={task.id} className="task-item">
              <span className="task-title">{task.title}</span>
              {task.due_date ? (
                <time className="task-due" dateTime={task.due_date}>
                  {task.due_date}
                </time>
              ) : (
                <span className="task-due task-due-none">No due date</span>
              )}
            </li>
          ))}
        </ol>
      ) : loadFailed ? null : (
        <p className="task-empty">No tasks yet</p>
      )}
    </>
  );
}
