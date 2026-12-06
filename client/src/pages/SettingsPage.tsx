import { FormEvent, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { FormError } from '../components/AuthCard';
import type { User } from '../types';

function timezones(current: string): string[] {
  const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  const list = supported ? supported('timeZone') : [];
  return list.includes(current) ? list : [current, ...list];
}

export default function SettingsPage() {
  const { user, setUser, setSession } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [dailyMinutes, setDailyMinutes] = useState(user?.dailyMinutes ?? 30);
  const [timezone, setTimezone] = useState(user?.timezone ?? 'UTC');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      const res = await api<{ user: User }>('/settings', {
        method: 'PATCH',
        body: { displayName: displayName.trim() || null, dailyMinutes, timezone },
      });
      setUser(res.user);
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwMessage(null);
    try {
      const res = await api<{ token: string; user: User }>('/auth/change-password', {
        body: { currentPassword, newPassword },
      });
      setSession(res);
      setCurrentPassword('');
      setNewPassword('');
      setPwMessage('Password changed. Other devices have been logged out.');
    } catch (err) {
      setPwError((err as Error).message);
    }
  }

  return (
    <div className="stack narrow">
      <h1>Settings</h1>

      <section className="panel">
        <h2>Study budget</h2>
        <FormError message={error} />
        {saved && <div className="alert success">Saved.</div>}
        <form className="form" onSubmit={saveSettings}>
          <label>
            Daily study time: <strong>{dailyMinutes} min</strong>
            <input
              type="range"
              min={5}
              max={180}
              step={5}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(Number(e.target.value))}
            />
            <span className="hint">Your review queue is capped to fit this, based on how long you usually take per card.</span>
          </label>
          <label>
            Timezone
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {timezones(timezone).map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
            <span className="hint">Used to decide when your study day starts and ends.</span>
          </label>
          <label>
            Display name
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
          </label>
          <button className="btn primary">Save settings</button>
        </form>
      </section>

      <section className="panel">
        <h2>Change password</h2>
        <FormError message={pwError} />
        {pwMessage && <div className="alert success">{pwMessage}</div>}
        <form className="form" onSubmit={changePassword}>
          <label>
            Current password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <button className="btn primary">Change password</button>
        </form>
      </section>

      <p className="muted small-text">Signed in as {user?.email}</p>
    </div>
  );
}
