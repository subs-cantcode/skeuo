import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Sign-in prompt that carries a return path to the original page. */
export function SignInPrompt({ next, children }: { next: string; children: ReactNode }) {
  return (
    <div className="panel panel--narrow">
      {children}
      <p className="panel__actions">
        <Link
          className="button button--primary"
          to={`/signin?next=${encodeURIComponent(next)}`}
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
