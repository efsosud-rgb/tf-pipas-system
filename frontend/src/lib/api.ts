/**
 * Configuração central de acesso à API do TF Pipas System.
 *
 * Desenvolvimento (padrão):
 *   VITE_API_URL=http://127.0.0.1:8000  (Laravel)
 *   VITE_AI_URL=http://127.0.0.1:8001   (FastAPI)
 *
 * Produção atrás do Nginx (mesmo domínio, sem CORS):
 *   defina VITE_API_URL e VITE_AI_URL vazios — as chamadas vão para
 *   /api/... e /api/ai/... no mesmo domínio e o Nginx faz o proxy.
 */

const envApi = import.meta.env.VITE_API_URL as string | undefined;
const envAi = import.meta.env.VITE_AI_URL as string | undefined;

export const API_URL: string = envApi ?? 'http://127.0.0.1:8000';
export const AI_URL: string = envAi ?? 'http://127.0.0.1:8001';

const TOKEN_KEY = 'tfpipas.token';

// Fallback em memória para ambientes onde o armazenamento do navegador está
// bloqueado (ex.: pré-visualizações em iframe com storage desabilitado).
let memToken: string | null = null;

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? memToken;
  } catch {
    return memToken;
  }
}

export function setToken(token: string | null): void {
  memToken = token;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    /* armazenamento indisponível — sessão fica apenas em memória */
  }
}

export function clearToken(): void {
  setToken(null);
}

/**
 * Disparado quando a API responde 401 (token ausente/expirado/revogado).
 * O App.tsx escuta e volta para a tela de login.
 */
export const UNAUTHORIZED_EVENT = 'tfpipas:unauthorized';

async function request(baseUrl: string, path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers ?? {});
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });

  if (response.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  }

  return response;
}

/** Chamada autenticada à API Laravel (com Bearer token). */
export function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  return request(API_URL, path, options);
}

/** Chamada ao microsserviço de IA (FastAPI). O serviço não exige token hoje. */
export function aiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  return request(AI_URL, path, options);
}
