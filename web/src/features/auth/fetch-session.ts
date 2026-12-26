import type { paths } from "../../shared/api/schema";
import { isProfile } from "../profile/api";

const endpoint = "/api/v1/auth/session" satisfies keyof paths;
type Session = paths[typeof endpoint]["get"]["responses"][200]["content"]["application/json"];

export function serverClockOffset(serverTime: number | undefined, now: number) {
  // HTTP dates have second precision. Ignore truncation and ordinary transit time.
  const difference = serverTime === undefined ? 0 : serverTime - now;
  return Math.abs(difference) > 2000 ? difference : 0;
}

export async function fetchSession(
  origin = "",
  headers?: HeadersInit,
): Promise<(Session & { serverTime?: number }) | null | "unavailable"> {
  try {
    const response = await fetch(origin + endpoint, {
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (response.status === 401) return null;
    if (response.status === 200) {
      const session: unknown = await response.json();
      if (
        isProfile(session) &&
        "userId" in session &&
        typeof session.userId === "string" &&
        /^[1-9][0-9]*$/.test(session.userId) &&
        "csrfToken" in session &&
        typeof session.csrfToken === "string" &&
        /^[A-Za-z0-9_-]{43}$/.test(session.csrfToken)
      ) {
        const { userId, name, email, csrfToken } = session;
        const serverTime = Date.parse(response.headers.get("Date") ?? "");
        return {
          userId,
          name,
          email,
          csrfToken,
          serverTime: Number.isFinite(serverTime) ? serverTime : undefined,
        };
      }
    }
  } catch {
    // An unreachable API does not invalidate the user's cookie.
  }
  return "unavailable";
}
