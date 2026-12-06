import { formatDay, revisionLabel } from '../dates';
import type { Task } from '../types';

interface Props {
  task: Task;
  onToggle(task: Task): void;
  onEdit?(task: Task): void;
  onDelete?(task: Task): void;
  /** Show the planned date (used in lists that mix days, like Overdue). */
  showDate?: boolean;
  extraAction?: { label: string; onClick(task: Task): void };
}

export default function TaskItem({ task, onToggle, onEdit, onDelete, showDate, extraAction }: Props) {
  const done = Boolean(task.completedAt);
  return (
    <li className={`task ${done ? 'done' : ''}`}>
      <input
        type="checkbox"
        className="task-check"
        checked={done}
        onChange={() => onToggle(task)}
        aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${task.title}`}
      />
      <div className="task-body">
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {showDate && <span>{formatDay(task.plannedDate)}</span>}
          {task.startTime && <span>{task.startTime}</span>}
          {task.durationMinutes && <span>{task.durationMinutes} min</span>}
          {task.subjectName && (
            <span className="subject-chip">
              <span className="dot" style={{ background: task.subjectColor ?? undefined }} />
              {task.subjectName}
            </span>
          )}
          {done && task.reviewDueAt && <span className="badge subtle">{revisionLabel(task.reviewDueAt)}</span>}
        </span>
        {task.notes && <span className="task-notes">{task.notes}</span>}
      </div>
      {(onEdit || onDelete || extraAction) && (
        <div className="row task-actions">
          {extraAction && (
            <button className="btn ghost small" onClick={() => extraAction.onClick(task)}>
              {extraAction.label}
            </button>
          )}
          {onEdit && (
            <button className="btn ghost small" onClick={() => onEdit(task)}>
              Edit
            </button>
          )}
          {onDelete && (
            <button className="btn danger-ghost small" onClick={() => onDelete(task)}>
              Delete
            </button>
          )}
        </div>
      )}
    </li>
  );
}
