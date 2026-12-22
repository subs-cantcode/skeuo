/** Browser-to-API client. Sessions live in HttpOnly cookies, never localStorage. */

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export interface ApiUser {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  createdAt: string;
}

export interface ApiChannel {
  id: string;
  ownerId: string;
  name: string;
  handle: string;
  bio: string;
  createdAt: string;
}

export interface AuthSession {
  user: ApiUser;
  channel: ApiChannel;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  handle: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string>;
  };
}

async function request<T>(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Could not reach the Skeuo API. Check your connection and try again.',
    );
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const envelope = (data as ErrorEnvelope | null) ?? null;
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? 'REQUEST_FAILED',
      envelope?.error?.message ?? 'Something went wrong. Try again.',
      envelope?.error?.fields,
    );
  }

  return data as T;
}

export const authApi = {
  me: () => request<AuthSession>('/api/auth/me', 'GET'),
  login: (input: LoginInput) => request<AuthSession>('/api/auth/login', 'POST', input),
  register: (input: RegisterInput) =>
    request<AuthSession>('/api/auth/register', 'POST', input),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', 'POST'),
};
