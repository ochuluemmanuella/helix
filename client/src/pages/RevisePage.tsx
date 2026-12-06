import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { formatDay } from '../dates';
import type { Rating, Task } from '../types';

const BUTTONS: { rating: Rating; label: string; key: string; className: string }[] = [
  { rating: 'again', label: "Forgot it", key: '1', className: 'rate-again' },
  { rating: 'hard', label: 'Hazy', key: '2', className: 'rate-hard' },
  { rating: 'good', label: 'Remember', key: '3', className: 'rate-good' },
  { rating: 'easy', label: 'Solid', key: '4', className: 'rate-easy' },
];

/** Spaced revision of study tasks you have already ticked off. */
export default function RevisePage() {
  const [queue, setQueue] = useState<Task[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [totalDue, setTotalDue] = useState(0);
  const [done, setDone] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ tasks: Task[]; totalDue: number }>('/tasks/revision/queue');
      setQueue(res.tasks);
      setTotalDue(res.totalDue);
      setIndex(0);
      setRevealed(false);
      shownAt.current = Date.now();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const task = queue[index];

  const rate = useCallback(
    async (rating: Rating) => {
      if (!task || submitting) return;
      setSubmitting(true);
      try {
        await api(`/tasks/revision/${task.id}`, { body: { rating, durationMs: Date.now() - shownAt.current } });
        setDone((n) => n + 1);
        setIndex((i) => i + 1);
        setRevealed(false);
        shownAt.current = Date.now();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSubmitting(false);
      }
    },
    [task, submitting],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!task) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        const b = BUTTONS.find((x) => x.key === e.key);
        if (b) rate(b.rating);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [task, revealed, rate]);

  if (loading) return <p className="muted center">Loading your revision list…</p>;
  if (error && !task) return <div className="alert error">{error}</div>;

  if (!task) {
    return (
      <div className="done-screen">
        <div className="done-emoji">{done > 0 ? '🎉' : '✅'}</div>
        <h1>{done > 0 ? `Nice work: ${done} revised` : 'Nothing to revise right now'}</h1>
        <p className="muted">
          {done > 0
            ? 'Anything you marked "Forgot it" comes back in about 10 minutes.'
            : 'Tick off tasks in your planner and they will show up here for revision: first the next day, then a few days later, then further apart.'}
        </p>
        <div className="row center-row">
          <button className="btn ghost" onClick={load}>Check for more</button>
          <Link to="/planner" className="btn primary">Open planner</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="review">
      <div className="review-progress">
        <span className="muted">
          {index + 1} / {queue.length}
          {totalDue > queue.length && ` (${totalDue} due in total)`}
        </span>
        <div className="progress">
          <div className="progress-fill" style={{ width: `${(index / queue.length) * 100}%` }} />
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      <article className="flashcard" onClick={() => !revealed && setRevealed(true)}>
        {task.subjectName && (
          <span className="subject-tag" style={{ background: task.subjectColor ?? undefined }}>{task.subjectName}</span>
        )}
        <p className="muted center small-text prompt-label">You studied this on {formatDay(task.plannedDate)}. What do you remember?</p>
        <div className="flashcard-front">{task.title}</div>
        {revealed && (
          <>
            <hr />
            <div className="flashcard-back">
              {task.notes || <span className="muted">No notes on this one. Be honest with yourself: how well do you remember it?</span>}
            </div>
          </>
        )}
      </article>

      {!revealed ? (
        <button className="btn primary large full" onClick={() => setRevealed(true)}>
          Check my memory <kbd>Space</kbd>
        </button>
      ) : (
        <div className="rate-grid">
          {BUTTONS.map((b) => (
            <button key={b.rating} className={`btn rate ${b.className}`} disabled={submitting} onClick={() => rate(b.rating)}>
              {b.label} <kbd>{b.key}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
