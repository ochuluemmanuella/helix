import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import AuthCard, { FormError } from '../components/AuthCard';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ message: string }>('/auth/forgot-password', { body: { email } });
      setSentMessage(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sentMessage) {
    return (
      <AuthCard title="Check your email">
        <div className="alert success">{sentMessage}</div>
        <p className="muted">
          The link expires in an hour. Can't find it? Check your spam folder, or{' '}
          <button className="link-button" onClick={() => setSentMessage(null)}>try again</button>.
        </p>
        <Link to="/login" className="btn ghost full">Back to log in</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Forgot your password?" subtitle="Enter your email and we'll send you a link to reset it.">
      <FormError message={error} />
      <form onSubmit={onSubmit} className="form">
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button className="btn primary full" disabled={busy}>
          {busy ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
      <p className="muted center">
        Remembered it? <Link to="/login">Log in</Link>
      </p>
    </AuthCard>
  );
}
