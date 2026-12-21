"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";
import { useCalendar } from "../../features/calendar/calendar";
import { validInputs } from "../../features/workouts/api";
import { formatWorkoutDate, recordName } from "../../features/workouts/details";
import type { PlanStart, RecordStart } from "../../features/workouts/start-from-record";
import { useWorkout } from "../../features/workouts/workout";
import { Button, ButtonLink, ErrorState } from "../../shared/ui";
import { editPlan, workout } from "./sections";
import { localDateKey } from "./dates";
import styles from "./layout.module.css";

export function useStartWorkout() {
  const router = useRouter();
  const pathname = usePathname();
  const calendar = useCalendar();
  const { start, startTarget, status, selection } = useWorkout();

  async function onStart(target?: string | RecordStart) {
    if (typeof target !== "object" && !validInputs(selection)) {
      if (pathname !== workout.href) router.push(workout.href);
      else
        document
          .querySelector<HTMLInputElement>('input[data-number][aria-invalid="true"]')
          ?.focus();
      return;
    }
    const result = await start(target);
    if (
      typeof target === "object" &&
      target.status === "planned" &&
      (result === "started" || result === "plan_changed" || result === "missing")
    )
      calendar?.refresh();
    if (
      result === "started" &&
      pathname !== workout.href &&
      window.location.pathname === pathname
    ) {
      router.push(workout.href);
    }
    return result;
  }

  return { onStart, status, startTarget };
}

type Props = Pick<
  ComponentProps<typeof Button>,
  "className" | "variant" | "children" | "aria-description"
> & {
  date?: string;
  plan?: PlanStart;
};

export function StartWorkoutButton({
  children = "Начать тренировку",
  date,
  plan,
  ...props
}: Props) {
  const { onStart, status, startTarget } = useStartWorkout();
  const pending = status === "starting";
  const busy = pending && (typeof startTarget === "object" ? startTarget.id === plan?.id : !plan);
  return (
    <Button {...props} onClick={() => onStart(plan ?? date)} disabled={pending} aria-busy={busy}>
      {busy ? "Начинаем…" : children}
    </Button>
  );
}

export function StartWorkoutError({ homeDate }: { homeDate?: Date | null }) {
  const { onStart, status, startTarget } = useStartWorkout();
  const { clearStartError } = useWorkout();
  const calendar = useCalendar();
  const plan =
    typeof startTarget === "object" && startTarget.status === "planned" ? startTarget : undefined;
  const selected = homeDate ?? calendar?.selected;
  const changedDay = plan && selected && plan.date !== localDateKey(selected);
  const error = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (changedDay && status !== "starting") clearStartError();
  }, [changedDay, status, clearStartError]);

  useEffect(() => {
    error.current?.scrollIntoView({ block: "nearest" });
  }, [status]);

  // Repeat errors belong to the confirmation dialog.
  if (
    (typeof startTarget === "object" && startTarget.status === "completed") ||
    status === "workout_changed" ||
    status === "workout_exercise_changed" ||
    changedDay ||
    status === "idle" ||
    status === "starting"
  )
    return null;
  const date = typeof startTarget === "string" ? startTarget : undefined;
  const messages = {
    workout_active: "Уже идёт другая тренировка. Выбранный план сохранён.",
    missing: homeDate ? "План больше недоступен." : "План больше недоступен. Календарь обновлён.",
    plan_changed: homeDate
      ? "План изменился. Проверьте его перед стартом."
      : "План изменился. Проверьте его в календаре и начните заново.",
    plan_exercise_changed: "Тип упражнения изменился. Уберите его из плана или добавьте заново.",
    forbidden: "Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.",
    invalid: plan
      ? "План можно начать только в назначенный день или позже. Проверьте дату."
      : date
        ? "Не удалось добавить тренировку. Проверьте дату и список упражнений."
        : "Одно из упражнений недоступно. Проверьте список перед началом тренировки.",
  };
  return (
    <div ref={error} className={styles.startError}>
      {status === "unavailable" ? (
        <ErrorState
          title={
            plan
              ? `Не удалось начать тренировку по плану «${recordName(plan)}»`
              : date
                ? `Не удалось добавить тренировку за ${formatWorkoutDate(date)}`
                : "Не удалось начать тренировку"
          }
          onRetry={() => onStart(startTarget)}
        />
      ) : (
        <p role="alert">{messages[status]}</p>
      )}
      {status === "workout_active" && !homeDate && (
        <ButtonLink href={workout.href} prefetch={false}>
          Продолжить тренировку
        </ButtonLink>
      )}
      {status === "plan_exercise_changed" && plan && (
        <ButtonLink
          variant="secondary"
          prefetch={false}
          href={editPlan.href.replace("[id]", plan.id)}
        >
          Изменить план
        </ButtonLink>
      )}
    </div>
  );
}
