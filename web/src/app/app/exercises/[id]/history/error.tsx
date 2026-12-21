"use client";

import { useTransition } from "react";
import { ErrorState } from "../../../../../shared/ui";
import { exerciseHistory } from "../../../sections";
import { HistoryActions } from "./history-actions";
import HistoryLoading from "./loading";

export default function HistoryError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();
  if (pending) return <HistoryLoading />;
  return (
    <>
      <ErrorState title={exerciseHistory.error} onRetry={() => startTransition(retry)} />
      <HistoryActions />
    </>
  );
}
