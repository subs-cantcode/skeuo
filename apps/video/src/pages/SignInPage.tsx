import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { usePageTitle } from '../lib/usePageTitle';
import { useStore } from '../store/AppStore';

const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FormErrors {
  displayName?: string;
  handle?: string;
  email?: string;
  password?: string;
  form?: string;
}

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return '/';
  }
  return raw;
}

/** Session-based sign in and registration against the Skeuo API. */
export function SignInPage() {
  const { profile, authStatus, login, register, toast } = useStore();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const registerMode = params.get('mode') === 'register';
  usePageTitle(registerMode ? 'Create account' : 'Sign in');

  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const next = safeNextPath(params.get('next'));
  const nextQuery = params.get('next') ? `&next=${encodeURIComponent(next)}` : '';

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const trimmedName = name.trim();
    const trimmedHandle = handle.trim().replace(/^@/, '');
    const trimmedEmail = email.trim().toLowerCase();
    const nextErrors: FormErrors = {};

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password.';
    } else if (registerMode && password.length < 8) {
      nextErrors.password = 'Use at least 8 characters.';
    } else if (password.length > 128) {
      nextErrors.password = 'Passwords are limited to 128 characters.';
    }
    if (registerMode) {
      if (trimmedName.length < 2) {
        nextErrors.displayName = 'Enter a display name of at least 2 characters.';
      } else if (trimmedName.length > 60) {
        nextErrors.displayName = 'Display names are limited to 60 characters.';
      }
      if (!HANDLE_PATTERN.test(trimmedHandle)) {
        nextErrors.handle = 'Use 3–20 letters, numbers or underscores.';
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      if (registerMode) {
        await register({
          displayName: trimmedName,
          handle: trimmedHandle.toLowerCase(),
          email: trimmedEmail,
          password,
        });
        toast('Account created. You are signed in.', 'success');
      } else {
        await login({ email: trimmedEmail, password });
        toast('Signed in.', 'success');
      }
      navigate(next, { replace: true });
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError) {
        const nextErrorsFromApi: FormErrors = {};
        if (error.fields) {
          for (const [field, message] of Object.entries(error.fields)) {
            if (
              field === 'displayName' ||
              field === 'handle' ||
              field === 'email' ||
              field === 'password'
            ) {
              nextErrorsFromApi[field] = message;
            }
          }
        }
        if (Object.keys(nextErrorsFromApi).length === 0) {
          nextErrorsFromApi.form = error.message;
        }
        setErrors(nextErrorsFromApi);
      } else {
        setErrors({ form: 'Something went wrong. Try again.' });
      }
    }
  };

  if (authStatus === 'loading') {
    return (
      <>
        <h1 className="page-title">{registerMode ? 'Create an account' : 'Sign in'}</h1>
        <div className="panel panel--narrow">
          <p role="status">Checking your session…</p>
        </div>
      </>
    );
  }

  if (profile) {
    return (
      <>
        <h1 className="page-title">You are signed in</h1>
        <div className="panel panel--narrow">
          <p>
            Signed in as <strong>{profile.name}</strong> (@{profile.handle}).
          </p>
          <p className="meta">
            Your session is kept in a secure HttpOnly cookie. Your local video library,
            subscriptions, votes, comments, playlists and drafts stay in this browser.
          </p>
          <p className="panel__actions">
            <Link className="button" to="/channel/me">
              Go to my channel
            </Link>
            <Link className="button" to="/upload">
              Upload a video
            </Link>
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className="page-title">{registerMode ? 'Create an account' : 'Sign in'}</h1>
      <p className="lede">
        {registerMode
          ? 'Create a Skeuo account to sign in, comment, vote, subscribe and upload. Your account and channel live on the Skeuo server; community data stays in this browser for now.'
          : 'Sign in to your Skeuo account. Your session is stored in an HttpOnly cookie and your profile is loaded from the Skeuo API.'}
      </p>

      <form className="panel panel--narrow form" onSubmit={submit} noValidate>
        {errors.form ? (
          <p className="field__error" role="alert">
            Error: {errors.form}
          </p>
        ) : null}

        {registerMode ? (
          <>
            <div className="field">
              <label htmlFor="display-name">Display name</label>
              <input
                id="display-name"
                name="displayName"
                type="text"
                autoComplete="nickname"
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={Boolean(errors.displayName)}
                aria-describedby={errors.displayName ? 'display-name-error' : undefined}
              />
              {errors.displayName ? (
                <p className="field__error" id="display-name-error" role="alert">
                  Error: {errors.displayName}
                </p>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="handle">Channel handle</label>
              <div className="field__prefix">
                <span aria-hidden="true">@</span>
                <input
                  id="handle"
                  name="handle"
                  type="text"
                  autoComplete="username"
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                  aria-invalid={Boolean(errors.handle)}
                  aria-describedby={errors.handle ? 'handle-error' : 'handle-hint'}
                />
              </div>
              <p className="field__hint" id="handle-hint">
                Shown next to your comments. Letters, numbers and underscores.
              </p>
              {errors.handle ? (
                <p className="field__error" id="handle-error" role="alert">
                  Error: {errors.handle}
                </p>
              ) : null}
            </div>
          </>
        ) : null}

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
          />
          {errors.email ? (
            <p className="field__error" id="email-error" role="alert">
              Error: {errors.email}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={registerMode ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? 'password-error' : registerMode ? 'password-hint' : undefined
            }
          />
          {registerMode ? (
            <p className="field__hint" id="password-hint">
              At least 8 characters. Stored as an Argon2id hash, never in plain text.
            </p>
          ) : null}
          {errors.password ? (
            <p className="field__error" id="password-error" role="alert">
              Error: {errors.password}
            </p>
          ) : null}
        </div>

        <p className="panel__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy
              ? registerMode
                ? 'Creating account…'
                : 'Signing in…'
              : registerMode
                ? 'Create account'
                : 'Sign in'}
          </button>
        </p>

        <p className="meta">
          {registerMode ? (
            <>
              Already have an account? <Link to={`/signin${nextQuery ? `?${nextQuery.slice(1)}` : ''}`}>Sign in</Link>
            </>
          ) : (
            <>
              Need an account?{' '}
              <Link to={`/signin?mode=register${nextQuery}`}>Create one</Link>
            </>
          )}
        </p>
      </form>
    </>
  );
}
