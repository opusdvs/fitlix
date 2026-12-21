import { useState } from "react";
import { useSession } from "../../../features/auth/session-sync";
import { useCalendar } from "../../../features/calendar/calendar";
import type { PlanSummary } from "../../../features/calendar/api";
import { changePlan, readPlanForMove } from "../../../features/workouts/plans";
import { PlanConfirmation } from "../workouts/plans/plan-confirmation";

type Props = {
  source: PlanSummary & { date: string };
  csrfToken: string;
  close: () => void;
};

export function MovePlan({ source, csrfToken, close }: Props) {
  const month = useCalendar();
  const { sessionSignal, checkSession, endSession } = useSession();
  // Keep the original payload for changePlan's version and content checks on retry.
  const [original, setOriginal] =
    useState<Exclude<Awaited<ReturnType<typeof readPlanForMove>>, string>>();
  const [status, setStatus] = useState<"idle" | "moving" | Awaited<ReturnType<typeof changePlan>>>(
    "idle",
  );
  if (!month) return null;
  const stale = status === "conflict" || status === "missing";
  const retry = status === "unavailable" || status === "forbidden";
  const error = stale
    ? "План изменён или больше недоступен. Закройте окно, чтобы обновить календарь."
    : retry
      ? "Не удалось подтвердить перенос. Повторите попытку."
      : status === "invalid"
        ? "Проверьте новую дату и попробуйте ещё раз."
        : "";

  async function confirm(target?: string) {
    if (!target || !month || status === "moving" || stale) return;
    setStatus("moving");
    const plan = original ?? (await readPlanForMove(source, sessionSignal));
    if (sessionSignal.aborted) return;
    if (typeof plan !== "string") setOriginal(plan);
    const result =
      typeof plan === "string"
        ? plan
        : await changePlan(
            source.id,
            {
              method: "PUT",
              input: { ...plan, date: target, utcOffsetMinutes: -new Date().getTimezoneOffset() },
            },
            csrfToken,
            sessionSignal,
          );
    if (sessionSignal.aborted) return;
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (result === "saved") {
      month.select(new Date(target + "T00:00:00"), { id: source.id, from: source.date });
      month.refresh();
      close();
      return;
    }
    setStatus(result);
  }

  return (
    <PlanConfirmation
      plan={source}
      action="move"
      today={month.today}
      dirty={false}
      valid
      busy={status === "moving"}
      error={error}
      retry={retry}
      stale={stale}
      close={() => {
        if (stale) month.refresh();
        close();
      }}
      confirm={confirm}
    />
  );
}
