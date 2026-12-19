import type { components, paths } from "../../shared/api/schema";

type Codes = "/api/v1/auth/codes";
type Sessions = "/api/v1/auth/sessions";
type Body<Path extends Codes | Sessions> =
  paths[Path]["post"]["requestBody"]["content"]["application/json"];

type Failure =
  | { code: Exclude<components["schemas"]["AuthError"]["code"], "rate_limited"> }
  | { code: "rate_limited"; retryAfter: number };

export const codeCooldownSeconds = 60;

const sessionPath = "/api/v1/auth/session" satisfies keyof paths;
type LogoutHeaders = paths[typeof sessionPath]["delete"]["parameters"]["header"];

export async function logout(
  csrfToken: LogoutHeaders["X-CSRF-Token"],
): Promise<"forbidden" | "unavailable" | null> {
  try {
    const response = await fetch(sessionPath, {
      method: "DELETE",
      headers: { "X-CSRF-Token": csrfToken },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 204 || response.status === 401) return null;
    if (response.status === 403) return "forbidden";
  } catch {
    // The server may have revoked the session even if its response was lost.
  }
  return "unavailable";
}

export function retryAfter(response: Response) {
  const value = response.headers.get("Retry-After") ?? "";
  const seconds = Number(value);
  return /^\d+$/.test(value) && seconds > 0 && Number.isSafeInteger(seconds * 1000)
    ? seconds
    : codeCooldownSeconds;
}

export async function submit(
  ...[path, body]: [Codes, Body<Codes>] | [Sessions, Body<Sessions>]
): Promise<Failure | null> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 204) return null;
    if (path === "/api/v1/auth/codes" && response.status === 429) {
      return { code: "rate_limited", retryAfter: retryAfter(response) };
    }
    if (response.status === 400) return { code: "invalid_request" };
    if (path === "/api/v1/auth/sessions" && response.status === 401)
      return { code: "invalid_code" };
  } catch {
    // Network and protocol failures share the retry state.
  }
  return { code: "unavailable" };
}
