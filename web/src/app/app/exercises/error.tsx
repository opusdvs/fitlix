"use client";

import { useTransition } from "react";
import { ErrorState } from "../../../shared/ui";
import { exercises } from "../sections";
import ExercisesLoading from "./loading";

export default function ExercisesError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();
  if (pending) return <ExercisesLoading />;

  return <ErrorState title={exercises.error} onRetry={() => startTransition(retry)} />;
}
