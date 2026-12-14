// Small fetch client for the Sayara Express API.
//
// API address, in order:
//   1. VITE_API_URL when set (explicit override, any environment);
//   2. local development: the Express API on port 4000;
//   3. production build: "" — same origin. On Vercel the frontend
//      and the /api/* function share one domain, so no address and
//      no CORS configuration are needed. Do NOT set VITE_API_URL on
//      Vercel (see docs/DEPLOYMENT.md).
// After login, the JWT returned by the API is kept in localStorage
// and sent as "Authorization: Bearer <token>". The API re-checks the
// role and agency from the database on every request: the token
// only proves who you are.

export function resolveApiUrl(
  envUrl: string | undefined,
  isDev: boolean,
): string {
  if (envUrl !== undefined) return envUrl.replace(/\/$/, "");
  return isDev ? "http://localhost:4000" : "";
}

const API_URL = resolveApiUrl(
  import.meta.env.VITE_API_URL as string | undefined,
  import.meta.env.DEV,
);

const TOKEN_KEY = "sayara_token";

export class ApiError extends Error {
  status: number;
  /** True when the API could not be reached at all (server stopped). */
  network: boolean;

  constructor(message: string, status = 0, network = false) {
    super(message);
    this.status = status;
    this.network = network;
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

interface ApiOptions {
  method?: string;
  body?: unknown;
  /** Send the stored JWT (default true when a token exists). */
  auth?: boolean;
}

export async function apiFetch<T>(
  path: string,
  { method = "GET", body, auth = true }: ApiOptions = {},
): Promise<T> {
  const token = auth ? getToken() : null;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      "Connexion au serveur impossible. Vérifiez que l'API est démarrée.",
      0,
      true,
    );
  }

  const data = (await response.json().catch(() => null)) as
    | { error?: string }
    | null;
  if (!response.ok) {
    throw new ApiError(
      data?.error ?? "Une erreur est survenue. Réessayez dans un instant.",
      response.status,
    );
  }
  return data as T;
}

/** True when the API answers its health endpoint. */
export async function checkApiReachable(): Promise<boolean> {
  try {
    await apiFetch("/api/health", { auth: false });
    return true;
  } catch {
    return false;
  }
}
