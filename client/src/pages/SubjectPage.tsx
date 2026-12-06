import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import type { Card } from '../types';

interface SubjectInfo {
  id: string;
  name: string;
  color: string;
}

function dueLabel(dueAt: string): string {
  const diffMs = new Date(dueAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Due now';
  const hours = diffMs / 36e5;
  if (hours < 1) return `In ${Math.ceil(hours * 60)} min`;
  if (hours < 24) return `In ${Math.round(hours)} h`;
  const days = Math.round(hours / 24);
  return `In ${days} day${days === 1 ? '' : 's'}`;
}

export default function SubjectPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [subject, setSubject] = useState<SubjectInfo | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editFront, setEditFront] = useState('');
  const [editBack, setEditBack] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        api<{ subject: SubjectInfo }>(`/subjects/${id}`),
        api<{ cards: Card[] }>(`/subjects/${id}/cards`),
      ]);
      setSubject(s.subject);
      setCards(c.cards);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function addCard(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const { card } = await api<{ card: Card }>(`/subjects/${id}/cards`, { body: { front, back } });
      setCards((cs) => [card, ...cs]);
      setFront('');
      setBack('');
      document.getElementById('new-front')?.focus();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveEdit(cardId: string) {
    try {
      const { card } = await api<{ card: Card }>(`/cards/${cardId}`, {
        method: 'PATCH',
        body: { front: editFront, back: editBack },
      });
      setCards((cs) => cs.map((c) => (c.id === cardId ? card : c)));
      setEditing(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function resetCard(cardId: string) {
    const { card } = await api<{ card: Card }>(`/cards/${cardId}/reset`, { method: 'POST' });
    setCards((cs) => cs.map((c) => (c.id === cardId ? card : c)));
  }

  async function deleteCard(cardId: string) {
    if (!confirm('Delete this card?')) return;
    await api(`/cards/${cardId}`, { method: 'DELETE' });
    setCards((cs) => cs.filter((c) => c.id !== cardId));
  }

  async function deleteSubject() {
    if (!subject || !confirm(`Delete "${subject.name}" and all ${cards.length} of its cards?`)) return;
    await api(`/subjects/${id}`, { method: 'DELETE' });
    navigate('/');
  }

  async function rename() {
    if (!subject) return;
    const name = prompt('Rename subject', subject.name)?.trim();
    if (!name || name === subject.name) return;
    try {
      const res = await api<{ subject: SubjectInfo }>(`/subjects/${id}`, { method: 'PATCH', body: { name } });
      setSubject(res.subject);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!subject) return error ? <div className="alert error">{error}</div> : <p className="muted">Loading…</p>;

  const dueCount = cards.filter((c) => new Date(c.dueAt).getTime() <= Date.now()).length;

  return (
    <div className="stack">
      <Link to="/" className="muted back-link">← All subjects</Link>
      <section className="hero">
        <div>
          <h1>
            <span className="dot large" style={{ background: subject.color }} /> {subject.name}
          </h1>
          <p className="muted">
            {cards.length} cards · {dueCount} due now
          </p>
        </div>
        <div className="row">
          <Link to={`/review?subject=${subject.id}`} className={`btn primary ${dueCount ? '' : 'disabled'}`}>
            Review this subject
          </Link>
          <button className="btn ghost" onClick={rename}>Rename</button>
          <button className="btn danger-ghost" onClick={deleteSubject}>Delete</button>
        </div>
      </section>

      {error && <div className="alert error">{error}</div>}

      <section className="panel">
        <h2>Add a card</h2>
        <form onSubmit={addCard} className="form card-form">
          <label>
            Front (question)
            <textarea id="new-front" required rows={2} value={front} onChange={(e) => setFront(e.target.value)} maxLength={2000} />
          </label>
          <label>
            Back (answer)
            <textarea required rows={3} value={back} onChange={(e) => setBack(e.target.value)} maxLength={4000} />
          </label>
          <button className="btn primary">Add card</button>
        </form>
      </section>

      <section className="panel">
        <h2>Cards</h2>
        {cards.length === 0 && <p className="muted">No cards yet.</p>}
        <ul className="card-list">
          {cards.map((c) => (
            <li key={c.id} className="card-row">
              {editing === c.id ? (
                <div className="form">
                  <textarea rows={2} value={editFront} onChange={(e) => setEditFront(e.target.value)} />
                  <textarea rows={3} value={editBack} onChange={(e) => setEditBack(e.target.value)} />
                  <div className="row">
                    <button className="btn primary small" onClick={() => saveEdit(c.id)}>Save</button>
                    <button className="btn ghost small" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="card-text">
                    <strong>{c.front}</strong>
                    <span className="muted">{c.back}</span>
                  </div>
                  <div className="card-meta">
                    <span className="badge subtle">{dueLabel(c.dueAt)}</span>
                    <span className="muted small-text">
                      every {c.intervalDays}d · ease {c.easeFactor.toFixed(2)}
                    </span>
                    <div className="row">
                      <button
                        className="btn ghost small"
                        onClick={() => {
                          setEditing(c.id);
                          setEditFront(c.front);
                          setEditBack(c.back);
                        }}
                      >
                        Edit
                      </button>
                      <button className="btn ghost small" onClick={() => resetCard(c.id)} title="Forget progress and relearn">
                        Reset
                      </button>
                      <button className="btn danger-ghost small" onClick={() => deleteCard(c.id)}>Delete</button>
                    </div>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
