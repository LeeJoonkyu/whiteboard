// Shared auth types — imported by both backend (Express routes, session) and
// frontend (api wrappers, AuthContext). Keep this file pure type / const only:
// no runtime dependencies, no platform-specific code. Per Constitution I/II.

export type AuthSource = 'local' | 'github' | 'google';

export interface AuthUser {
  id: string;          // uuid v4
  email: string;       // lowercased
  displayName: string; // 1..32 chars
  source: AuthSource;  // 현재 세션이 발급된 수단
}

// ── Request / Response payloads ─────────────────────────────────────────

export interface SignupRequest {
  email: string;
  password: string;
  displayName: string;
}

export interface SignupResponse {
  user: AuthUser;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: AuthUser;
}

export interface MeResponse {
  user: AuthUser;
}

// ── Error model ─────────────────────────────────────────────────────────

export type AuthErrorCode =
  | 'invalid_credentials'        // 401 — 이메일/비밀번호 불일치 (필드 식별 미노출)
  | 'not_authenticated'          // 401 — /me 비로그인
  | 'validation_error'           // 400 — 필드 검증 실패
  | 'email_already_registered'   // 409 — 가입 중복
  | 'oauth_failed';              // 400 — OAuth 콜백 실패

export interface ValidationDetails {
  email?: 'invalid_format' | 'too_long';
  password?: 'must_be_at_least_8_chars_and_include_digit';
  displayName?: 'length_must_be_1_to_32' | 'contains_invalid_chars';
}

export type OAuthFailureReason =
  | 'state_mismatch'
  | 'code_exchange_failed'
  | 'user_denied'
  | 'provider_error'
  | 'email_missing';

export interface AuthErrorResponse {
  error: AuthErrorCode;
  details?: ValidationDetails;
  reason?: OAuthFailureReason;
}

// ── Presence identity (attached by backend on ws / socket.io upgrade) ───

export type ParticipantIdentity =
  | {
      kind: 'auth';
      userId: string;
      displayName: string;
      source: AuthSource;
    }
  | {
      kind: 'guest';
      guestId: string;
      displayName: string;
    };
