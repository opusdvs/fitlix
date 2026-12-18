import type { paths } from "./schema";

const endpoint = "/api/v1/health" satisfies keyof paths;
type Responses = paths[typeof endpoint]["get"]["responses"];
type Status = Responses[keyof Responses]["content"]["application/json"]["status"];
export type Health = Status | "unreachable";

export async function checkHealth(origin = ""): Promise<Health> {
  try {
    const response = await fetch(origin + endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "status" in body) {
      if (response.status === 200 && body.status === "ok") return "ok";
      if (response.status === 503 && body.status === "unavailable") return "unavailable";
    }
  } catch {
    // The API or the reverse proxy may be starting up.
  }
  return "unreachable";
}
