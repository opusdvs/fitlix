import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { readSession } from "../../features/auth/session";
import { SessionSync } from "../../features/auth/session-sync";
import { WorkoutProvider } from "../../features/workouts/workout";
import DiaryShell from "./diary-shell";
import { SessionBoundary, SessionUnavailable } from "./session-boundary";
import { workout } from "./sections";

async function AuthenticatedDiary({ children }: { children: ReactNode }) {
  const session = await readSession();
  if (!session) redirect("/login");
  if (session === "unavailable") return <SessionUnavailable />;
  return (
    <SessionSync
      key={session.sessionKey}
      sessionKey={session.sessionKey}
      serverTime={session.serverTime}
    >
      <WorkoutProvider
        userId={session.userId}
        csrfToken={session.csrfToken}
        workoutHref={workout.href}
      >
        <DiaryShell user={{ name: session.name, email: session.email }}>{children}</DiaryShell>
      </WorkoutProvider>
    </SessionSync>
  );
}

export default function DiaryLayout({ children }: { children: ReactNode }) {
  return (
    <SessionBoundary>
      <AuthenticatedDiary>{children}</AuthenticatedDiary>
    </SessionBoundary>
  );
}
