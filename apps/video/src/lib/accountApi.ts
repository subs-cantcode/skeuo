import type { Channel } from '../types';

export interface AccountProfile {
  id: string;
  name: string;
  handle: string;
  email: string;
  createdAt: string;
}
export interface LoginInput { email: string; password: string }
export interface RegisterInput extends LoginInput { name: string; handle: string }

interface ChannelRecord {
  id: string;
  name: string;
  handle: string;
  bio: string;
  createdAt: string;
}

export class AccountApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

async function request<T>(path: string, body?: object, signal?: AbortSignal, noContent = false): Promise<T> {
  const response = await fetch('/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (response.status === 204 && noContent) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok || noContent || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    const code = typeof payload?.error === 'string' ? payload.error : undefined;
    throw new AccountApiError(
      response.status,
      (response.status < 500 || code === 'ACCOUNTS_NOT_CONFIGURED') && typeof payload?.message === 'string'
        ? payload.message
        : 'The account service is unavailable. Try again in a moment.',
      code,
    );
  }
  return payload as T;
}

export function toChannel(record: Pick<ChannelRecord, 'name' | 'handle' | 'createdAt'> & { bio?: string }): Channel {
  return {
    id: record.handle,
    handle: record.handle,
    name: record.name,
    bio: record.bio || 'No channel description yet.',
    joined: record.createdAt,
    country: 'Not set',
    website: '',
    themeColor: '#4a4f57',
    subscribers: 0,
    channelViews: 0,
    videosWatched: 0,
    registered: true,
  };
}

function badApiResponse(): never {
  throw new AccountApiError(502, 'The account service returned an unexpected response. Try again in a moment.');
}

function userRecord(value: unknown): AccountProfile {
  if (!value || typeof value !== 'object') return badApiResponse();
  const candidate = value as Partial<AccountProfile>;
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string' ||
      typeof candidate.handle !== 'string' || typeof candidate.email !== 'string' ||
      typeof candidate.createdAt !== 'string') return badApiResponse();
  return candidate as AccountProfile;
}

function channelRecord(value: unknown): Channel {
  if (!value || typeof value !== 'object') return badApiResponse();
  const candidate = value as Partial<ChannelRecord>;
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string' ||
      typeof candidate.handle !== 'string' || typeof candidate.bio !== 'string' ||
      typeof candidate.createdAt !== 'string') return badApiResponse();
  return toChannel(candidate as ChannelRecord);
}

export const accountApi = {
  me: async (signal?: AbortSignal) => {
    const { user } = await request<{ user: unknown }>('/auth/me', undefined, signal);
    return { user: user === null ? null : userRecord(user) };
  },
  login: async (input: LoginInput) => {
    const { user } = await request<{ user: unknown }>('/auth/login', input);
    return { user: userRecord(user) };
  },
  register: async (input: RegisterInput) => {
    const { user } = await request<{ user: unknown }>('/auth/register', input);
    return { user: userRecord(user) };
  },
  logout: () => request<void>('/auth/logout', {}, undefined, true),
  channels: async (signal?: AbortSignal) => {
    const { channels } = await request<{ channels: unknown }>('/channels', undefined, signal);
    if (!Array.isArray(channels)) return badApiResponse();
    return channels.map(channelRecord);
  },
  channel: async (handle: string, signal?: AbortSignal) => {
    const { channel } = await request<{ channel: unknown }>('/channels/' + encodeURIComponent(handle), undefined, signal);
    return channelRecord(channel);
  },
};

export function accountErrorMessage(error: unknown): string {
  return error instanceof AccountApiError
    ? error.message
    : 'Could not reach the account service. Check your connection and try again.';
}

export function safeAccountReturn(path: string | null): string {
  if (!path || !/^\/(?!\/)/.test(path) || /[\\\u0000-\u001f\u007f]/.test(path)) return '/';
  const target = new URL(path, 'https://skeuo.invalid');
  return target.origin === 'https://skeuo.invalid' && /^\/(?!\/)/.test(target.pathname) && !/^\/signin\/?$/i.test(target.pathname)
    ? target.pathname + target.search + target.hash
    : '/';
}
