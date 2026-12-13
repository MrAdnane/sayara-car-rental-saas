// Small fetch client for the Sayara Express API.
//
// The API address comes from VITE_API_URL (default: the local API on
// port 4000). After login, the JWT returned by the API is kept in
// localStorage and sent as "Authorization: Bearer <token>".
// The API re-checks the role and agency from the database on every
// request: the token only proves who you are.

const API_URL = (
  import.meta.env.VITE_API_URL as string | undefined
)?.replace(/\/$/, "") ?? "http://localhost:4000";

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
