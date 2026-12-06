import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import type { Budget, Rating, ReviewCard } from '../types';

interface QueueResponse {
  cards: ReviewCard[];
  totalDue: number;
  budget: Budget;
}

const BUTTONS: { rating: Rating; label: string; key: string; className: string }[] = [
  { rating: 'again', label: 'Again', key: '1', className: 'rate-again' },
  { rating: 'hard', label: 'Hard', key: '2', className: 'rate-hard' },
  { rating: 'good', label: 'Good', key: '3', className: 'rate-good' },
  { rating: 'easy', label: 'Easy', key: '4', className: 'rate-easy' },
];

export default function ReviewPage() {
  const [params] = useSearchParams();
  const subjectId = params.get('subject');

  const [queue, setQueue] = useState<ReviewCard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [totalDue, setTotalDue] = useState(0);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reviewedThisSession, setReviewedThisSession] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());

  const load = useCallback(
    async (ignoreBudget = false) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (subjectId) qs.set('subjectId', subjectId);
        if (ignoreBudget) qs.set('ignoreBudget', 'true');
        const res = await api<QueueResponse>(`/review/queue?${qs}`);
        setQueue(res.cards);
        setTotalDue(res.totalDue);
        setBudget(res.budget);
        setIndex(0);
        setRevealed(false);
        shownAt.current = Date.now();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [subjectId],
  );

  useEffect(() => {
    load();
  }, [load]);

  const card = queue[index];

  const rate = useCallback(
    async (rating: Rating) => {
      if (!card || submitting) return;
      setSubmitting(true);
      try {
        await api(`/review/${card.id}`, { body: { rating, durationMs: Date.now() - shownAt.current } });
        setReviewedThisSession((n) => n + 1);
        setIndex((i) => i + 1);
        setRevealed(false);
        shownAt.current = Date.now();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSubmitting(false);
      }
    },
    [card, submitting],
  );

  // Keyboard: Space/Enter reveals, 1–4 rate
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!card) return;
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
  }, [card, revealed, rate]);

  if (loading) return <p className="muted center">Loading your queue…</p>;
  if (error && !card) return <div className="alert error">{error}</div>;

  if (!card) {
    const leftOver = Math.max(0, totalDue - reviewedThisSession);
    const budgetUsed = budget && budget.remainingToday === 0;
    return (
      <div className="done-screen">
        <div className="done-emoji">{reviewedThisSession > 0 ? '🎉' : '✅'}</div>
        <h1>{reviewedThisSession > 0 ? `Nice work: ${reviewedThisSession} cards reviewed` : 'Nothing to review right now'}</h1>
        {budgetUsed && leftOver > 0 ? (
          <>
            <p className="muted">
              You've hit today's {budget.dailyMinutes}-minute budget. The remaining cards are safe to leave for tomorrow.
            </p>
            <button className="btn ghost" onClick={() => load(true)}>I have time: keep going</button>
          </>
        ) : (
          <p className="muted">Cards you pressed "Again" on come back in about 10 minutes.</p>
        )}
        <div className="row center-row">
          <button className="btn ghost" onClick={() => load()}>Check for more</button>
          <Link to="/" className="btn primary">Back to dashboard</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="review">
      <div className="review-progress">
        <span className="muted">
          {index + 1} / {queue.length}
          {budget && ` · ~${Math.ceil(((queue.length - index) * budget.avgSecondsPerCard) / 60)} min left`}
        </span>
        <div className="progress">
          <div className="progress-fill" style={{ width: `${(index / queue.length) * 100}%` }} />
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      <article className="flashcard" onClick={() => !revealed && setRevealed(true)}>
        <span className="subject-tag" style={{ background: card.subjectColor }}>{card.subjectName}</span>
        <div className="flashcard-front">{card.front}</div>
        {revealed && (
          <>
            <hr />
            <div className="flashcard-back">{card.back}</div>
          </>
        )}
      </article>

      {!revealed ? (
        <button className="btn primary large full" onClick={() => setRevealed(true)}>
          Show answer <kbd>Space</kbd>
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
