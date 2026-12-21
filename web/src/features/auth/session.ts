import { hash } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { paths } from "../../shared/api/schema";
import { fetchSession } from "./fetch-session";

const cookieName = "__Host-fitlix_session";

async function sessionHeaders() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[A-Z2-7]+$/.test(token)) return null;
  return { Cookie: cookieName + "=" + token };
}

export async function fetchWithSession(endpoint: keyof paths, id?: string) {
  const headers = await sessionHeaders();
  if (!headers) redirect("/login");
  const path = id === undefined ? endpoint : endpoint.replace("{id}", encodeURIComponent(id));
  const response = await fetch(process.env.API_ORIGIN + path, {
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (response.status === 401) redirect("/login");
  return response;
}

// Layouts persist during navigation. Each page checks again, sharing only this render's result.
export const readSession = cache(async () => {
  const headers = await sessionHeaders();
  if (!headers) return null;
  const session = await fetchSession(process.env.API_ORIGIN, headers);
  if (!session || session === "unavailable") return session;
  return { ...session, sessionKey: hash("sha256", session.csrfToken) };
});

export async function requireSession() {
  const session = await readSession();
  if (!session) redirect("/login");
  if (session === "unavailable") throw new Error("Session service unavailable");
  return session;
}
