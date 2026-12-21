"use client";

import Link from "next/link";
import { useTransition } from "react";
import { ErrorState } from "../../../shared/ui";
import { home, profile } from "../sections";
import styles from "../layout.module.css";
import ProfileLoading from "./loading";

export function ProfileError({ onRetry }: { onRetry?: () => void }) {
  const [pending, startTransition] = useTransition();
  if (pending) return <ProfileLoading />;

  // A failed session check requires a fresh layout, including on the way home.
  const HomeLink = onRetry ? Link : "a";
  function retry() {
    if (onRetry) startTransition(onRetry);
    else window.location.reload();
  }

  return (
    <div className={styles.profileError}>
      <ErrorState title={profile.error} onRetry={retry} />
      <HomeLink className={styles.backHome} href={home.href}>
        На главную
      </HomeLink>
    </div>
  );
}
