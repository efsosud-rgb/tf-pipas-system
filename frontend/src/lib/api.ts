const API_DEFAULT = 'http://127.0.0.1:8000/api';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || API_DEFAULT).replace(/\/+$/, '');
export const AI_SERVICE_BASE_URL = (import.meta.env.VITE_AI_BASE_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');
const TOKEN_KEY = 'tf-pipas-api-token';

export function getApiToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setApiToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearApiToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  const token = getApiToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...init,
    headers,
  });

  if (response.status === 401 && token) {
    clearApiToken();
    window.dispatchEvent(new Event('tf-pipas:unauthorized'));
  }

  return response;
}
