import type { components, paths } from "../../shared/api/schema";
import { retryAfter } from "../auth/api";

export type Profile = components["schemas"]["Profile"];
const endpoint = "/api/v1/profile" satisfies keyof paths;
type Update = paths[typeof endpoint]["patch"]["requestBody"]["content"]["application/json"];

export function isProfile(value: unknown): value is Profile {
  return (
    !!value &&
    typeof value === "object" &&
    "email" in value &&
    typeof value.email === "string" &&
    value.email.length > 0 &&
    "name" in value &&
    (value.name === null || typeof value.name === "string")
  );
}

export async function updateProfile(
  body: Update,
  csrfToken: string,
): Promise<Profile | "invalid" | "unauthorized" | "forbidden" | "unavailable"> {
  try {
    const response = await fetch(endpoint, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 400) return "invalid";
    if (response.status === 401) return "unauthorized";
    if (response.status === 403) return "forbidden";
    if (response.status === 200) {
      const profile: unknown = await response.json();
      if (isProfile(profile)) return profile;
    }
  } catch {
    // Keep the draft available for a retry.
  }
  return "unavailable";
}

const codes = "/api/v1/account/deletion-codes" satisfies keyof paths;
const deletion = "/api/v1/account/deletion" satisfies keyof paths;
type Confirmation = paths[typeof deletion]["post"]["requestBody"]["content"]["application/json"];
type DeletionError =
  | { code: "unauthorized" | "forbidden" | "invalid_code" | "unavailable" }
  | { code: "rate_limited"; retryAfter: number };

export async function submitDeletion(
  csrfToken: string,
  ...[path, body]: [typeof codes] | [typeof deletion, Confirmation]
): Promise<DeletionError | null> {
  try {
    const headers = new Headers({ "X-CSRF-Token": csrfToken });
    if (body) headers.set("Content-Type", "application/json");
    const response = await fetch(path, {
      method: "POST",
      headers,
      body: body && JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 204) return null;
    if (response.status === 401) return { code: "unauthorized" };
    if (response.status === 403) return { code: "forbidden" };
    if (path === deletion && response.status === 422) return { code: "invalid_code" };
    if (path === codes && response.status === 429) {
      return { code: "rate_limited", retryAfter: retryAfter(response) };
    }
  } catch {
    // Only a confirmed 204 means the account was deleted.
  }
  return { code: "unavailable" };
}
