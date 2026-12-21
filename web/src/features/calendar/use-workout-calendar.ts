"use client";

import { useEffect, useState } from "react";
import { useSession } from "../auth/session-sync";
import { readCalendar, type WorkoutCalendar } from "./api";

type MonthState = {
  month: string | null;
  revision: number;
  result: WorkoutCalendar | "unavailable" | null;
};

export function useWorkoutCalendar(month: string | null, revision = 0) {
  const { checkSession } = useSession();
  const [state, setState] = useState<MonthState>({ month, revision, result: null });
  if (state.month !== month || state.revision !== revision)
    setState({ month, revision, result: null });

  const loading = state.result === null;
  useEffect(() => {
    if (!month || !loading) return;
    const controller = new AbortController();
    void readCalendar(month, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result === "unauthorized") {
        checkSession();
        setState({ month, revision, result: "unavailable" });
      } else {
        setState({ month, revision, result });
      }
    });
    return () => controller.abort();
  }, [month, revision, loading, checkSession]);

  return { result: state.result, retry: () => setState({ month, revision, result: null }) };
}
