import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import AuthCard, { FormError } from '../components/AuthCard';

type LinkState = 'checking' | 'valid' | 'invalid';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [linkState, setLinkState] = useState<LinkState>(token ? 'checking' : 'invalid');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<{ valid: boolean }>('/auth/reset-password/verify', { body: { token } })
      .then((r) => setLinkState(r.valid ? 'valid' : 'invalid'))
      .catch(() => setLinkState('valid')); // let the submit report the real error
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ message: string }>('/auth/reset-password', { body: { token, password } });
      logout(); // any existing session was invalidated on the server
      navigate('/login', { replace: true, state: { notice: res.message } });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (linkState === 'checking') {
    return (
      <AuthCard title="Reset your password">
        <p className="muted">Checking your link…</p>
      </AuthCard>
    );
  }

  if (linkState === 'invalid') {
    return (
      <AuthCard title="Link expired" subtitle="This reset link is invalid, has already been used, or has expired.">
        <Link to="/forgot-password" className="btn primary full">Request a new link</Link>
        <p className="muted center">
          <Link to="/login">Back to log in</Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="You'll be logged out on all other devices.">
      <FormError message={error} />
      <form onSubmit={onSubmit} className="form">
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="hint">At least 8 characters</span>
        </label>
        <label>
          Confirm new password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
        <button className="btn primary full" disabled={busy}>
          {busy ? 'Saving…' : 'Reset password'}
        </button>
      </form>
    </AuthCard>
  );
}
