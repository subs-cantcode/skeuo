import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * The era's sign-in wall. `next` is the path to return to after signing in
 * or creating an account.
 */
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
