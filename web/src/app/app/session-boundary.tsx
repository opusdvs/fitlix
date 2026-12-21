"use client";

import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { SessionError } from "../../features/auth/session-error";
import DiaryShell from "./diary-shell";
import ProfileLoading from "./profile/loading";
import { ProfileError } from "./profile/profile-error";
import { profile } from "./sections";

export function SessionBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Keep the boundary stable across navigation so the workout provider stays mounted.
  const [profileEntry] = useState(pathname === profile.href);
  if (!profileEntry) return children;
  return (
    <Suspense
      fallback={
        <DiaryShell user={null}>
          <ProfileLoading />
        </DiaryShell>
      }
    >
      {children}
    </Suspense>
  );
}

export function SessionUnavailable() {
  if (usePathname() !== profile.href) return <SessionError />;
  return (
    <DiaryShell user={null}>
      <ProfileError />
    </DiaryShell>
  );
}
