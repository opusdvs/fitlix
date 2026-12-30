"use client";

import { useState, type ReactNode } from "react";
import { cardioMetrics } from "../../../../features/workouts/cardio";
import { formatWorkoutDate, previousDate } from "../../../../features/workouts/details";
import { displayValue } from "../../../../features/workouts/metrics";
import { setLabels } from "../../../../features/workouts/sets";
import { exerciseLabels, type WorkoutSummary } from "../../../../features/workouts/summary";
import { repetitionUnit } from "../../../../features/workouts/summary-changes";
import { WorkoutDuration } from "../../../../features/workouts/workout-duration";
import styles from "./results.module.css";

const integer = new Intl.NumberFormat("ru-RU", { useGrouping: "always" });

function kilograms(grams: string) {
  const value = BigInt(grams);
  const fraction = String(value % 1000n)
    .padStart(3, "0")
    .replace(/0+$/, "");
  return integer.format(value / 1000n) + (fraction ? "," + fraction : "") + " кг";
}

type Volume = NonNullable<WorkoutSummary["volume"]>;

function countLabel(
  { countedSets, completedSets, skippedSets }: Volume,
  exercises: WorkoutSummary["exercises"],
) {
  if (!completedSets) return "Объём считаем по силовым подходам.";
  if (!countedSets) {
    const reps = exercises.reduce(
      (sum, item) => ("sets" in item ? item.sets.reduce((n, set) => n + set.reps, sum) : sum),
      0,
    );
    return `${completedSets} ${setLabels(completedSets).label} · ${reps} ${repetitionUnit(reps)}`;
  }
  const total = completedSets + skippedSets;
  const verb = new Intl.PluralRules("ru").select(countedSets) === "one" ? "Учтён" : "Учтено";
  const count =
    countedSets === total
      ? countedSets + " " + setLabels(countedSets).label
      : countedSets + " из " + total + " " + setLabels(total).unit;
  return verb + " " + count;
}

function volumeChange(grams?: string | null) {
  if (grams == null) return null;
  if (grams === "0") return { direction: "unchanged", label: "Без изменений" };
  if (grams.startsWith("-"))
    return { direction: "decrease", label: "−" + kilograms(grams.slice(1)) };
  return { direction: "increase", label: "+" + kilograms(grams) };
}

function fullDate(previous: string, current: string) {
  return previous.slice(0, 4) === current.slice(0, 4)
    ? previousDate(previous, "long")
    : formatWorkoutDate(previous);
}

function volumeNote(volume: Volume, current: string) {
  if (!volume.completedSets) return null;
  if (volume.countedSets > 0 && volume.countedSets < volume.completedSets)
    return "Неполный объём. Вес указан не во всех подходах.";
  const previous = volume.comparison;
  if (!previous) return volume.grams === null ? null : "Предыдущих тренировок пока нет.";
  const date = fullDate(previous.date, current);
  if (!previous.completedSets) return date + " было только кардио.";
  if (previous.grams === null) return date + " вы записали только повторы.";
  if (previous.countedSets < previous.completedSets)
    return date + " вес указан не во всех подходах.";
  if (volume.grams === null)
    return `${date} — ${kilograms(previous.grams)}. Сравнить объём нельзя.`;
  return null;
}

function VolumeOverview({ volume, date }: { volume: Volume; date: string }) {
  const previous = volume.comparison;
  const change = volumeChange(previous?.deltaGrams);
  const note = volumeNote(volume, date);
  const maximum = Math.max(Number(volume.grams), Number(previous?.grams ?? 0), 1);
  const showYear = previous && date.slice(0, 4) !== previous.date.slice(0, 4);
  const label = (day: string) =>
    previousDate(day, "short") + (showYear ? " " + day.slice(0, 4) : "");
  const width = (grams: string) => (Number(grams) / maximum) * 100 + "%";
  return (
    <>
      <div className={styles.volumeHeading}>
        <h2>Тренировочный объём</h2>
        {change && (
          <span className={styles.delta} data-change={change.direction}>
            {change.label}
          </span>
        )}
      </div>
      {change && previous?.grams != null && volume.grams !== null ? (
        <div className={styles.volumeComparison}>
          <span>{date === previous.date ? "Сейчас" : label(date)}</span>
          <div aria-hidden="true">
            <div style={{ width: width(volume.grams) }} />
          </div>
          <strong>{kilograms(volume.grams)}</strong>
          <span>{date === previous.date ? "Ранее" : label(previous.date)}</span>
          <div aria-hidden="true">
            <div style={{ width: width(previous.grams) }} />
          </div>
          <b>{kilograms(previous.grams)}</b>
        </div>
      ) : volume.grams !== null ? (
        <strong>{kilograms(volume.grams)}</strong>
      ) : (
        <b>{volume.completedSets ? "Нет данных о весе" : "Только кардио"}</b>
      )}
      {note && <span>{note}</span>}
    </>
  );
}

export function WorkoutStats({
  result,
  children,
}: {
  result: WorkoutSummary;
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const { volume, exercises } = result;
  const bodyweight = exercises.some((item) => "sets" in item && item.isBodyweight);
  return (
    <>
      <WorkoutDuration
        startedAt={result.startedAt}
        seconds={result.durationSeconds}
        footer={
          volume && (
            <section aria-label="Тренировочный объём" className={styles.volume}>
              <VolumeOverview volume={volume} date={result.date} />
              {bodyweight && <span>Для упражнений со своим весом учтено только отягощение.</span>}
              <div className={styles.row}>
                <span>{countLabel(volume, exercises)}</span>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? "Скрыть расчёт" : "Как считали"}
                </button>
              </div>
            </section>
          )
        }
      >
        {children}
      </WorkoutDuration>
      {expanded && volume && (
        <VolumeBreakdown exercises={exercises} volume={volume} date={result.date} />
      )}
    </>
  );
}

function VolumeBreakdown({
  exercises,
  volume,
  date,
}: {
  exercises: WorkoutSummary["exercises"];
  volume: Volume;
  date: string;
}) {
  const labels = exerciseLabels(exercises);
  const previous = volume.comparison;
  const change = volumeChange(previous?.deltaGrams);
  const partial = volume.countedSets > 0 && volume.countedSets < volume.completedSets;
  return (
    <section className={`${styles.card} ${styles.breakdown}`} aria-label="Расчёт объёма">
      <h2>Расчёт объёма</h2>
      {exercises.map((item, index) =>
        "cardio" in item ? (
          <div key={item.position} className={styles.row}>
            <span>{[labels[index], ...cardioMetrics(item.cardio)].join(" · ")}</span>
            <span>Не входит</span>
          </div>
        ) : (
          <div key={item.position} className={styles.contributions}>
            <strong>{labels[index]}</strong>
            {item.sets.map(({ number, weightGrams, reps }) => {
              const grams = item.volumeGramsBySet?.[number];
              const weight =
                weightGrams === null ? "—" : displayValue("weightGrams", weightGrams) + " кг";
              return (
                <div className={styles.row} key={number}>
                  <span>№ {number}</span>
                  <span>
                    {weight} × {reps}
                  </span>
                  <b>{grams === undefined ? "Вес не указан" : kilograms(grams)}</b>
                </div>
              );
            })}
          </div>
        ),
      )}
      {volume.skippedSets > 0 && <span>Пропущено подходов — {volume.skippedSets}</span>}
      <div className={styles.total}>
        <span>{partial ? "Неполный объём" : "Итого"}</span>
        <strong>
          {volume.grams !== null
            ? kilograms(volume.grams)
            : volume.completedSets
              ? "Нет данных"
              : "Не рассчитывается"}
        </strong>
      </div>
      {change && previous?.grams != null && (
        <>
          <div className={styles.row}>
            <span>{fullDate(previous.date, date)}</span>
            <b>{kilograms(previous.grams)}</b>
          </div>
          <div className={styles.difference} data-change={change.direction}>
            <span>Разница</span>
            <strong>{change.label}</strong>
          </div>
        </>
      )}
    </section>
  );
}
