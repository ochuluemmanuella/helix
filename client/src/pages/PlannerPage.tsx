import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import TaskForm from '../components/TaskForm';
import TaskItem from '../components/TaskItem';
import { addDays, formatDay, formatRange, parseYmd, startOfWeek, toYmd } from '../dates';
import type { Subject, Task, TaskPayload } from '../types';

export default function PlannerPage() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [overdue, setOverdue] = useState<Task[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addDate, setAddDate] = useState(() => toYmd(new Date()));
  const [addKey, setAddKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);

  const today = toYmd(new Date());
  const weekFrom = toYmd(weekStart);
  const weekTo = toYmd(addDays(weekStart, 6));

  const load = useCallback(async () => {
    try {
      const [week, late] = await Promise.all([
        api<{ tasks: Task[] }>(`/tasks?from=${weekFrom}&to=${weekTo}`),
        api<{ tasks: Task[] }>('/tasks/overdue'),
      ]);
      setTasks(week.tasks);
      setOverdue(late.tasks);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [weekFrom, weekTo]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api<{ subjects: Subject[] }>('/subjects')
      .then((r) => setSubjects(r.subjects))
      .catch(() => undefined);
  }, []);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const toggle = (t: Task) => run(() => api(`/tasks/${t.id}/${t.completedAt ? 'uncomplete' : 'complete'}`, { method: 'POST' }));
  const remove = (t: Task) => {
    if (confirm(`Delete "${t.title}"?`)) run(() => api(`/tasks/${t.id}`, { method: 'DELETE' }));
  };
  const moveToToday = (t: Task) => run(() => api(`/tasks/${t.id}`, { method: 'PATCH', body: { plannedDate: today } }));

  async function createTask(payload: TaskPayload) {
    await api('/tasks', { body: payload });
    setAddKey((k) => k + 1);
    if (payload.plannedDate < weekFrom || payload.plannedDate > weekTo) {
      setWeekStart(startOfWeek(parseYmd(payload.plannedDate))); // jump to where the task landed
    } else {
      await load();
    }
  }

  async function saveEdit(id: string, payload: TaskPayload) {
    const { repeatWeeks: _ignored, ...fields } = payload;
    void _ignored;
    await api(`/tasks/${id}`, { method: 'PATCH', body: fields });
    setEditingId(null);
    await load();
  }

  function startAdd(date: string) {
    setAddDate(date);
    setAddKey((k) => k + 1);
    document.getElementById('add-task')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const days = Array.from({ length: 7 }, (_, i) => toYmd(addDays(weekStart, i)));
  const weekDone = tasks.filter((t) => t.completedAt).length;

  return (
    <div className="stack">
      <section className="hero">
        <div>
          <h1>Planner</h1>
          <p className="muted">
            {formatRange(weekStart)} · {weekDone} of {tasks.length} tasks done
          </p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={() => setWeekStart((w) => addDays(w, -7))}>← Previous</button>
          <button className="btn ghost" onClick={() => setWeekStart(startOfWeek(new Date()))}>This week</button>
          <button className="btn ghost" onClick={() => setWeekStart((w) => addDays(w, 7))}>Next →</button>
        </div>
      </section>

      {error && <div className="alert error">{error}</div>}

      {overdue.length > 0 && (
        <section className="panel overdue-panel">
          <h2>Overdue ({overdue.length})</h2>
          <ul className="task-list">
            {overdue.map((t) => (
              <TaskItem
                key={t.id}
                task={t}
                showDate
                onToggle={toggle}
                onDelete={remove}
                extraAction={{ label: 'Move to today', onClick: moveToToday }}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="panel" id="add-task">
        <h2>Add to your schedule</h2>
        <TaskForm
          key={addKey}
          initial={{ plannedDate: addDate }}
          subjects={subjects}
          submitLabel="Add task"
          allowRepeat
          onSubmit={createTask}
        />
        {subjects.length === 0 && (
          <p className="hint">
            Tip: create subjects on the <Link to="/">dashboard</Link> to label your tasks.
          </p>
        )}
      </section>

      {days.map((day) => {
        const dayTasks = tasks.filter((t) => t.plannedDate === day);
        const done = dayTasks.filter((t) => t.completedAt).length;
        return (
          <section key={day} className={`panel day ${day === today ? 'today' : ''}`}>
            <div className="day-header">
              <h2>
                {formatDay(day)}
                {day === today && <span className="badge">Today</span>}
              </h2>
              <div className="row">
                {dayTasks.length > 0 && (
                  <span className="muted small-text">
                    {done}/{dayTasks.length} done
                  </span>
                )}
                <button className="btn ghost small" onClick={() => startAdd(day)}>+ Add</button>
              </div>
            </div>
            {dayTasks.length === 0 ? (
              <p className="muted small-text">Nothing planned.</p>
            ) : (
              <ul className="task-list">
                {dayTasks.map((t) =>
                  editingId === t.id ? (
                    <li key={t.id} className="task-editing">
                      <TaskForm
                        initial={t}
                        subjects={subjects}
                        submitLabel="Save"
                        onSubmit={(p) => saveEdit(t.id, p)}
                        onCancel={() => setEditingId(null)}
                      />
                    </li>
                  ) : (
                    <TaskItem key={t.id} task={t} onToggle={toggle} onEdit={() => setEditingId(t.id)} onDelete={remove} />
                  ),
                )}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
