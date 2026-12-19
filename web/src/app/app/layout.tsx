import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { readSession } from "../../features/auth/session";
import { SessionError } from "../../features/auth/session-error";
import { SessionSync } from "../../features/auth/session-sync";
import { WorkoutProvider } from "../../features/workouts/workout";
import DiaryShell from "./diary-shell";

export default async function DiaryLayout({ children }: { children: ReactNode }) {
  const session = await readSession();
  if (!session) redirect("/login");
  if (session === "unavailable") return <SessionError />;
  return (
    <SessionSync key={session.sessionKey} sessionKey={session.sessionKey}>
      <WorkoutProvider csrfToken={session.csrfToken}>
        <DiaryShell user={{ name: session.name, email: session.email }}>{children}</DiaryShell>
      </WorkoutProvider>
    </SessionSync>
  );
}
