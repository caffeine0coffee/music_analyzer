import type { AuthSession, AuthUser } from '../types';

const SESSION_STORAGE_KEY = 'music_analyzer_auth_session_v1';
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/drive openid email profile';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: TokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export class AuthError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
}

export function getAllowedEmail(): string {
  return (import.meta.env.VITE_ALLOWED_EMAIL as string | undefined)?.trim().toLowerCase() ?? '';
}

export function getColabNotebookUrl(): string {
  return (
    (import.meta.env.VITE_COLAB_NOTEBOOK_URL as string | undefined)?.trim() ||
    'https://colab.research.google.com/'
  );
}

export function isDemoModeAvailable(): boolean {
  const envFlag = String(import.meta.env.VITE_DEMO_MODE ?? '').toLowerCase() === 'true';
  const queryFlag =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1';
  const missingClientId = !getGoogleClientId() || getGoogleClientId().includes('your-google-client-id');
  return envFlag || queryFlag || missingClientId;
}

export function shouldAutoEnterDemo(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('demo') === '1' || params.get('demo') === 'true';
}

export function loadStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as AuthSession;
    if (!session.accessToken || !session.user?.email) return null;
    if (Date.now() >= session.expiresAt - 30_000) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession): void {
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

export function createDemoSession(): AuthSession {
  const session: AuthSession = {
    accessToken: 'demo-access-token',
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    isDemo: true,
    user: {
      email: getAllowedEmail() || 'owner@demo.local',
      name: 'Studio Demo Owner',
    },
  };
  saveSession(session);
  return session;
}

async function fetchGoogleUserInfo(accessToken: string): Promise<AuthUser> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new AuthError('USERINFO_FAILED', `ユーザー情報の取得に失敗しました (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { email?: string; name?: string; picture?: string };
  if (!data.email) {
    throw new AuthError('EMAIL_MISSING', 'Google アカウントからメールアドレスを取得できませんでした。');
  }
  return {
    email: data.email,
    name: data.name || data.email,
    picture: data.picture,
  };
}

export function revokeGoogleToken(accessToken: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(accessToken);
  } catch {
    // ignore revoke errors
  }
}

export async function signInWithGoogle(options?: { silent?: boolean }): Promise<AuthSession> {
  const clientId = getGoogleClientId();
  if (!clientId || clientId.includes('your-google-client-id')) {
    throw new AuthError(
      'MISSING_CLIENT_ID',
      'VITE_GOOGLE_CLIENT_ID が設定されていません。開発確認にはデモモードを利用してください。',
    );
  }

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new AuthError(
      'GIS_UNAVAILABLE',
      'Google Identity Services スクリプトを読み込めませんでした。ページを再読み込みしてください。',
    );
  }

  const tokenResp = await new Promise<TokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: OAUTH_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new AuthError(
              resp.error || 'TOKEN_ERROR',
              resp.error_description || 'Google ログインがキャンセルされたか失敗しました。',
            ),
          );
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        reject(new AuthError(err.type || 'POPUP_ERROR', err.message || '認証ポップアップでエラーが発生しました。'));
      },
    });
    client.requestAccessToken({ prompt: options?.silent ? '' : 'select_account' });
  });

  const accessToken = tokenResp.access_token!;
  const expiresInSec = tokenResp.expires_in ?? 3600;
  const user = await fetchGoogleUserInfo(accessToken);

  const allowedEmail = getAllowedEmail();
  if (allowedEmail && user.email.toLowerCase() !== allowedEmail) {
    revokeGoogleToken(accessToken);
    throw new AuthError(
      'UNAUTHORIZED_EMAIL',
      `許可されていないアカウント (${user.email}) です。オーナーアカウントでログインしてください。`,
    );
  }

  const session: AuthSession = {
    accessToken,
    expiresAt: Date.now() + expiresInSec * 1000,
    user,
    isDemo: false,
  };
  saveSession(session);
  return session;
}

export function signOut(session: AuthSession | null): void {
  if (session && !session.isDemo && session.accessToken) {
    revokeGoogleToken(session.accessToken);
  }
  clearSession();
}
