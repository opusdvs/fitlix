"use client";

import { useEffect } from "react";
import { useCalendar } from "../../../../features/calendar/calendar";
import { ButtonLink } from "../../../../shared/ui";
import { localDateKey, shortDate } from "../../dates";
import { calendar, completedWorkout } from "../../sections";
import styles from "./results.module.css";

export function CompletedHeader({ date, name }: { date?: string; name?: string }) {
  const month = useCalendar();
  const selected = month && localDateKey(month.selected);
  const select = month?.select;
  // Direct links and reloads have no previous selection to return to.
  useEffect(() => {
    if (date && selected !== date) select?.(new Date(date + "T00:00:00"));
  }, [date, selected, select]);

  return (
    <header className={styles.header}>
      {date && (
        <div className={styles.meta}>
          <span>{shortDate(new Date(date + "T00:00:00"))}</span>
          <span>Дневник тренировок</span>
        </div>
      )}
      <div className={styles.title}>
        <h1>{name === undefined ? completedWorkout.title : name.trim() || "Без названия"}</h1>
        <ButtonLink className={styles.back} href={calendar.href} variant="secondary">
          Календарь
        </ButtonLink>
      </div>
    </header>
  );
}
