"use client";

import { useTransition } from "react";
import { ErrorState } from "../../../../shared/ui";
import { completedWorkout } from "../../sections";
import { CompletedHeader } from "./completed-header";
import CompletedLoading from "./loading";

export default function CompletedError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();
  if (pending) return <CompletedLoading />;
  return (
    <>
      <CompletedHeader />
      <ErrorState title={completedWorkout.error} onRetry={() => startTransition(retry)} />
    </>
  );
}
