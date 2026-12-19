"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";
import { useWorkout } from "../../features/workouts/workout";
import { Button, ErrorState } from "../../shared/ui";
import { workout } from "./sections";
import styles from "./layout.module.css";

function useStartWorkout() {
  const router = useRouter();
  const pathname = usePathname();
  const { start, status } = useWorkout();

  async function onStart() {
    if ((await start()) && pathname !== workout.href && window.location.pathname === pathname) {
      router.push(workout.href);
    }
  }

  return { onStart, status };
}

type Props = Pick<ComponentProps<typeof Button>, "className" | "variant" | "children">;

export function StartWorkoutButton({ children = "Начать тренировку", ...props }: Props) {
  const { onStart, status } = useStartWorkout();
  const pending = status === "starting";
  return (
    <Button {...props} onClick={onStart} disabled={pending} aria-busy={pending}>
      {pending ? "Начинаем…" : children}
    </Button>
  );
}

export function StartWorkoutError() {
  const { onStart, status } = useStartWorkout();
  const error = useRef<HTMLDivElement>(null);

  useEffect(() => {
    error.current?.scrollIntoView({ block: "nearest" });
  }, [status]);

  if (status !== "unavailable" && status !== "forbidden") return null;
  return (
    <div ref={error} className={styles.startError}>
      {status === "forbidden" ? (
        <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
      ) : (
        <ErrorState title="Не удалось начать тренировку" onRetry={onStart} />
      )}
    </div>
  );
}
