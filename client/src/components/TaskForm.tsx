import { FormEvent, useState } from 'react';
import type { Subject, TaskPayload } from '../types';
import { FormError } from './AuthCard';

interface Initial {
  title?: string;
  notes?: string;
  plannedDate: string;
  startTime?: string | null;
  durationMinutes?: number | null;
  subjectId?: string | null;
}

interface Props {
  initial: Initial;
  subjects: Subject[];
  submitLabel: string;
  /** Offer "repeat every week" (only when creating). */
  allowRepeat?: boolean;
  onSubmit(payload: TaskPayload): Promise<void>;
  onCancel?(): void;
}

export default function TaskForm({ initial, subjects, submitLabel, allowRepeat, onSubmit, onCancel }: Props) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [plannedDate, setPlannedDate] = useState(initial.plannedDate);
  const [startTime, setStartTime] = useState(initial.startTime ?? '');
  const [duration, setDuration] = useState(initial.durationMinutes ? String(initial.durationMinutes) : '');
  const [subjectId, setSubjectId] = useState(initial.subjectId ?? '');
  const [repeatWeeks, setRepeatWeeks] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const minutes = duration ? Number(duration) : null;
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 5 || minutes > 720)) {
      setError('Duration must be between 5 and 720 minutes.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        title: title.trim(),
        notes: notes.trim(),
        plannedDate,
        startTime: startTime || null,
        durationMinutes: minutes,
        subjectId: subjectId || null,
        ...(allowRepeat ? { repeatWeeks: Number(repeatWeeks) } : {}),
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form task-form" onSubmit={submit}>
      <FormError message={error} />
      <label>
        What are you studying?
        <input
          required
          maxLength={200}
          placeholder="e.g. Read chapter 3 of Linear Algebra"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="form-grid">
        <label>
          Date
          <input type="date" required value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} />
        </label>
        <label>
          Start time <span className="muted">(optional)</span>
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </label>
        <label>
          Minutes <span className="muted">(optional)</span>
          <input
            type="number"
            min={5}
            max={720}
            step={5}
            placeholder="45"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
        <label>
          Subject <span className="muted">(optional)</span>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">No subject</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {allowRepeat && (
          <label>
            Repeat weekly
            <select value={repeatWeeks} onChange={(e) => setRepeatWeeks(e.target.value)}>
              <option value="0">Don't repeat</option>
              {[1, 2, 3, 4, 6, 8, 12, 26].map((n) => (
                <option key={n} value={n}>
                  For {n} more week{n === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label>
        Notes <span className="muted">(optional: what to cover, or what you learned)</span>
        <textarea rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="row">
        <button className="btn primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
