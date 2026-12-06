import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import TaskItem from '../components/TaskItem';
import { toYmd } from '../dates';
import type { Stats, Subject, Task } from '../types';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9', '#a855f7', '#ec4899'];

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [today, setToday] = useState<Task[]>([]);
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const day = toYmd(new Date());
      const [s, subs, t] = await Promise.all([
        api<Stats>('/stats'),
        api<{ subjects: Subject[] }>('/subjects'),
        api<{ tasks: Task[] }>(`/tasks?from=${day}&to=${day}`),
      ]);
      setStats(s);
      setSubjects(subs.subjects);
      setToday(t.tasks);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(task: Task) {
    setError(null);
    try {
      await api(`/tasks/${task.id}/${task.completedAt ? 'uncomplete' : 'complete'}`, { method: 'POST' });
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function addSubject(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      await api('/subjects', { body: { name: name.trim(), color } });
      setName('');
      setColor(COLORS[(COLORS.indexOf(color) + 1) % COLORS.length]);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const t = stats?.tasks;
  const maxDay = Math.max(1, ...(stats?.last7Days.map((d) => d.count) ?? [1]));

  let headline = '';
  if (t) {
    if (t.plannedToday === 0) headline = 'Nothing planned for today yet. Add a study session in the planner.';
    else if (t.doneToday === t.plannedToday) headline = `All ${t.plannedToday} tasks done today. Nice work!`;
    else headline = `${t.doneToday} of ${t.plannedToday} study tasks done today.`;
  }

  return (
    <div className="stack">
      <section className="hero">
        <div>
          <h1>Hi{user?.displayName ? `, ${user.displayName}` : ''} 👋</h1>
          {t && <p className="muted">{headline}</p>}
        </div>
        <div className="row">
          <Link to="/planner" className="btn primary large">Open planner</Link>
          {t && t.revisionsDue > 0 && (
            <Link to="/revise" className="btn ghost large">Revise ({t.revisionsDue})</Link>
          )}
        </div>
      </section>

      {error && <div className="alert error">{error}</div>}

      {t && stats && (
        <section className="stat-grid">
          <Stat label="Tasks done today" value={`${t.doneToday} / ${t.plannedToday}`} />
          <Stat label="Overdue" value={t.overdue} />
          <Stat label="Revisions due" value={t.revisionsDue} />
          <Stat label="Day streak" value={`${stats.streakDays} 🔥`} />
        </section>
      )}

      <section className="panel">
        <div className="day-header">
          <h2>Today</h2>
          <Link to="/planner" className="small-link">Plan more →</Link>
        </div>
        {today.length === 0 ? (
          <p className="muted">Nothing scheduled for today.</p>
        ) : (
          <ul className="task-list">
            {today.map((task) => (
              <TaskItem key={task.id} task={task} onToggle={toggle} />
            ))}
          </ul>
        )}
      </section>

      {stats && (
        <section className="panel">
          <h2>Last 7 days</h2>
          <p className="muted small-text chart-note">Tasks ticked off, revisions and flashcard reviews</p>
          <div className="bars" role="img" aria-label="Study activity per day for the last 7 days">
            {stats.last7Days.map((d) => (
              <div key={d.date} className="bar-col" title={`${d.count} activities`}>
                <span className="bar-value">{d.count || ''}</span>
                <div className="bar" style={{ height: `${(d.count / maxDay) * 100}%` }} />
                <span className="bar-label">
                  {new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="day-header">
          <h2>Subjects &amp; flashcards</h2>
          {stats && stats.dueNow > 0 && (
            <Link to="/review" className="btn ghost small">Review flashcards ({stats.dueNow})</Link>
          )}
        </div>
        <p className="muted small-text">
          Subjects label your planner tasks, and you can also keep flashcards in them for quick recall practice.
        </p>
        <form className="inline-form" onSubmit={addSubject}>
          <input placeholder="New subject, e.g. Linear Algebra" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <div className="swatches" role="radiogroup" aria-label="Subject colour">
            {COLORS.map((c) => (
              <button
                type="button"
                key={c}
                className={`swatch ${c === color ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Colour ${c}`}
                aria-checked={c === color}
                role="radio"
              />
            ))}
          </div>
          <button className="btn primary">Add</button>
        </form>

        {subjects.length === 0 ? (
          <p className="muted">No subjects yet. Add one above.</p>
        ) : (
          <ul className="subject-list">
            {subjects.map((s) => (
              <li key={s.id}>
                <Link to={`/subjects/${s.id}`} className="subject-item">
                  <span className="dot" style={{ background: s.color }} />
                  <span className="subject-name">{s.name}</span>
                  <span className="muted">{s.cardCount} cards</span>
                  {s.dueCount > 0 && <span className="badge">{s.dueCount} due</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
