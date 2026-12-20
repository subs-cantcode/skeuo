import argon2 from 'argon2';

/**
 * OWASP's minimum recommended Argon2id settings (19 MiB, two passes, one lane).
 */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHashPromise: Promise<string> | undefined;

async function getDummyHash(): Promise<string> {
  dummyHashPromise ??= argon2.hash('skeuo-dummy-password-not-a-real-login', ARGON2_OPTIONS);
  return dummyHashPromise;
}

/**
 * Verify a password against a real hash, or do equivalent work against a
 * throwaway hash when the account does not exist so unknown emails do not
 * finish measurably faster than wrong passwords.
 */
export async function verifyPasswordOrDummy(
  hash: string | null,
  password: string,
): Promise<boolean> {
  if (hash) return verifyPassword(hash, password);
  try {
    await argon2.verify(await getDummyHash(), password);
  } catch {
    /* fall through to false */
  }
  return false;
}
