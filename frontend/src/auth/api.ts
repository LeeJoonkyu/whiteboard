import type {
  SignupRequest,
  SignupResponse,
  LoginRequest,
  LoginResponse,
  MeResponse,
  AuthErrorResponse,
} from '@protocol/auth';

/**
 * Thrown by `api.*` functions on non-2xx responses. Carries the parsed
 * server payload so callers can branch on `error.code`.
 */
export class AuthApiError extends Error {
  constructor(public payload: AuthErrorResponse, public status: number) {
    super(payload.error);
    this.name = 'AuthApiError';
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      Accept: 'application/json',
      ...init.headers,
    },
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const json = text ? (JSON.parse(text) as unknown) : undefined;

  if (!res.ok) {
    const payload: AuthErrorResponse =
      (json as AuthErrorResponse) ?? { error: 'oauth_failed' };
    throw new AuthApiError(payload, res.status);
  }

  return json as T;
}

export const authApi = {
  signup(body: SignupRequest): Promise<SignupResponse> {
    return request<SignupResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  login(body: LoginRequest): Promise<LoginResponse> {
    return request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  logout(): Promise<void> {
    return request<void>('/api/auth/logout', { method: 'POST' });
  },

  me(): Promise<MeResponse | null> {
    return request<MeResponse>('/api/auth/me').catch((err: unknown) => {
      if (err instanceof AuthApiError && err.status === 401) return null;
      throw err;
    });
  },
};
