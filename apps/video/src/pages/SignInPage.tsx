import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { accountErrorMessage, safeAccountReturn } from '../lib/accountApi';
import { usePageTitle } from '../lib/usePageTitle';
import { useStore } from '../store/AppStore';
import '../styles/account-form.css';

const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/i;

export function SignInPage() {
  const { profile, signIn, register, authPending, authUnavailable, accountsNotConfigured, toast } = useStore();
  const [params] = useSearchParams();
  const next = safeAccountReturn(params.get('next'));
  const isRegister = params.get('mode') === 'register';
  usePageTitle(isRegister ? 'Create account' : 'Sign in');

  if (authPending) return <p className="panel" role="status">Checking whether you are signed in…</p>;

  if (accountsNotConfigured) {
    return (
      <>
        <h1 className="page-title">{isRegister ? 'Create account' : 'Sign in'}</h1>
        <div className="panel panel--narrow" role="status">
          <p>Accounts are not enabled on this deployment.</p>
          <p>You can still <Link to="/videos">browse videos</Link> without an account.</p>
        </div>
      </>
    );
  }

  if (profile) {
    return (
      <>
        <h1 className="page-title">You are signed in</h1>
        <div className="panel panel--narrow">
          <p>Signed in as <strong>{profile.name}</strong> (@{profile.handle}).</p>
          <p className="meta">
            Your account and channel are saved on the server. Subscriptions,
            comments, votes, playlists and draft metadata are saved only in this browser.
          </p>
          <p className="panel__actions">
            <Link className="button" to={'/channel/' + profile.handle}>Go to my channel</Link>
            {next !== '/' ? <Link className="button" to={next}>Continue</Link> : null}
          </p>
        </div>
      </>
    );
  }

  return (
    <AccountForm
      key={isRegister ? 'register' : 'login'}
      isRegister={isRegister}
      serviceUnavailable={authUnavailable}
      next={next}
      signIn={signIn}
      register={register}
      showSuccess={() => toast(isRegister ? 'Your account and channel are ready.' : 'Signed in.', 'success')}
    />
  );
}

function AccountForm({ isRegister, serviceUnavailable, next, signIn, register, showSuccess }: {
  isRegister: boolean;
  serviceUnavailable: boolean;
  next: string;
  signIn: ReturnType<typeof useStore>['signIn'];
  register: ReturnType<typeof useStore>['register'];
  showSuccess: () => void;
}) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const email = String(values.get('email') ?? '').trim();
    const password = String(values.get('password') ?? '');
    const name = String(values.get('name') ?? '').trim();
    const handle = String(values.get('handle') ?? '').trim().replace(/^@/, '').toLowerCase();
    if (isRegister && (name.length < 1 || !HANDLE_PATTERN.test(handle))) {
      setError('Enter a display name and use 3–20 letters, numbers or underscores for your channel handle.');
      return;
    }
    setError('');
    setPending(true);
    try {
      if (isRegister) await register({ email, password, name, handle });
      else await signIn({ email, password });
      showSuccess();
      navigate(next, { replace: true });
    } catch (error) {
      setError(accountErrorMessage(error));
    } finally {
      setPending(false);
    }
  };

  const changeMode = isRegister
    ? '/signin?next=' + encodeURIComponent(next)
    : '/signin?mode=register&next=' + encodeURIComponent(next);
  const title = isRegister ? 'Create account' : 'Sign in';

  return (
    <>
      <h1 className="page-title">{title}</h1>
      <p className="lede">
        {isRegister ? 'Create a Skeuo Video account with your own public channel.' : 'Sign in to your Skeuo Video account.'}
      </p>
      {serviceUnavailable && !error ? (
        <p className="panel" role="status">Could not check your session. You can retry by signing in.</p>
      ) : null}
      <form className="panel panel--narrow form account-form" onSubmit={(event) => void submit(event)}>
        {isRegister ? (
          <>
            <div className="field">
              <label htmlFor="display-name">Display name</label>
              <input id="display-name" name="name" type="text" autoComplete="nickname" maxLength={60} required disabled={pending} />
            </div>
            <div className="field">
              <label htmlFor="handle">Channel handle</label>
              <div className="field__prefix">
                <span aria-hidden="true">@</span>
                <input id="handle" name="handle" type="text" autoComplete="off" autoCapitalize="none" maxLength={21} required disabled={pending} aria-describedby="handle-hint" />
              </div>
              <p className="field__hint" id="handle-hint">Use 3–20 letters, numbers or underscores.</p>
            </div>
          </>
        ) : null}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={254} required disabled={pending} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password" name="password" type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            minLength={isRegister ? 12 : undefined} maxLength={128}
            aria-describedby={isRegister ? 'password-hint' : undefined}
            required disabled={pending}
          />
          {isRegister ? <p className="field__hint" id="password-hint">Use at least 12 characters.</p> : null}
        </div>
        {error ? <p className="field__error" role="alert">{error}</p> : null}
        <p className="panel__actions">
          <button className="button button--primary" type="submit" disabled={pending}>
            {pending ? 'Please wait…' : title}
          </button>
          {pending ? null : <Link to={changeMode}>{isRegister ? 'Already have an account? Sign in' : 'New here? Create account'}</Link>}
        </p>
      </form>
    </>
  );
}
