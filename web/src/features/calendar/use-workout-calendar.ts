"use client";

import { useEffect, useState } from "react";
import { useSession } from "../auth/session-sync";
import { readCalendar, type WorkoutCalendar } from "./api";

type MonthState = {
  month: string | null;
  result: WorkoutCalendar | "unavailable" | null;
};

export function useWorkoutCalendar(month: string | null) {
  const { checkSession } = useSession();
  const [state, setState] = useState<MonthState>({ month, result: null });
  if (state.month !== month) setState({ month, result: null });

  const loading = state.result === null;
  useEffect(() => {
    if (!month || !loading) return;
    const controller = new AbortController();
    void readCalendar(month, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result === "unauthorized") {
        checkSession();
        setState({ month, result: "unavailable" });
      } else {
        setState({ month, result });
      }
    });
    return () => controller.abort();
  }, [month, loading, checkSession]);

  return { result: state.result, retry: () => setState({ month, result: null }) };
}
