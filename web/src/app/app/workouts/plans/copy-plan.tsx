"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useCalendar } from "../../../../features/calendar/calendar";
import { moveMonth, selectDate, selectedDate } from "../../../../features/calendar/selection";
import { recordName } from "../../../../features/workouts/details";
import type { RecordStart } from "../../../../features/workouts/start-from-record";
import { WorkoutDialog } from "../../../../features/workouts/workout-dialog";
import { Button } from "../../../../shared/ui";
import { MonthDays } from "../../calendar-days";
import grid from "../../date-grid.module.css";
import { dayMonth, localDateKey, longDate } from "../../dates";
import { newPlan } from "../../sections";

export function CopyPlanButton({ source }: { source: RecordStart }) {
  const today = useCalendar()?.today;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        disabled={!today}
        aria-haspopup="dialog"
        aria-description={recordName(source)}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        Копировать на дату
      </Button>
      {open && today && <CopyDialog source={source} today={today} close={() => setOpen(false)} />}
    </>
  );
}

function CopyDialog({
  source,
  today,
  close,
}: {
  source: RecordStart;
  today: Date;
  close: () => void;
}) {
  const router = useRouter();
  const title = useId();
  const description = useId();
  const [choice, setChoice] = useState(() => selectDate(today));
  const selection = selectedDate(choice) < today ? selectDate(today) : choice;
  const selected = selectedDate(selection);
  const planned = source.status === "planned";

  function move(step: -1 | 1) {
    const next = moveMonth(selection, step);
    if (next.year > 9999) return;
    setChoice(selectedDate(next) < today ? selectDate(today) : next);
  }

  return (
    <WorkoutDialog
      wide
      title="Дата копии"
      descriptionId={description}
      locked={false}
      close={close}
      closeLabel="Отмена"
    >
      <p id={description}>
        «{recordName(source)}» · {planned ? "план на" : "тренировка за"}{" "}
        {dayMonth.format(new Date(source.date + "T00:00:00"))}
      </p>
      <section className={grid.month} aria-labelledby={title}>
        <MonthDays
          id={title}
          today={today}
          selection={{
            selected,
            earliest: today,
            select: (date) => setChoice(selectDate(date)),
            move,
          }}
        />
      </section>
      <p aria-live="polite">
        <strong>{longDate(selected)}</strong>
        <br />
        {planned
          ? "В копии сохранятся упражнения и цели."
          : "Скопируются упражнения и подходы без результатов."}
      </p>
      <Button
        onClick={() => {
          close();
          router.push(
            `${newPlan.href}?date=${localDateKey(selected)}&copyFrom=${source.id}&version=${source.version}`,
          );
        }}
      >
        Редактировать копию
      </Button>
    </WorkoutDialog>
  );
}
