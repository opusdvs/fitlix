import { Fragment } from "react";
import { formatWorkoutDate, previousDate } from "../../../../features/workouts/details";
import { displayValue, type Metric } from "../../../../features/workouts/metrics";
import metrics from "../../../../features/workouts/result-metrics.module.css";
import { RecordRows } from "../../../../features/workouts/personal-records";
import type { ExerciseRecords, SummaryExercise } from "../../../../features/workouts/summary";
import { repetitionUnit } from "../../../../features/workouts/summary-changes";
import styles from "./results.module.css";

type Strength = Extract<SummaryExercise, { sets: unknown }>;
type SetResult = Strength["sets"][number];
type SetChange = NonNullable<Strength["comparison"]>["sets"][number];

function signed(field: Metric, delta: number) {
  return (delta > 0 ? "+" : "−") + displayValue(field, Math.abs(delta));
}

function Change({ text, short }: { text: string; short?: string }) {
  if (!short) return <td>{text}</td>;
  return (
    <td aria-label={text}>
      <span className={styles.full}>{text}</span>
      <span className={styles.short}>{short}</span>
    </td>
  );
}

function Unchanged() {
  return <Change text="Без изменений" short="Без изм." />;
}

function SetDifference({ change, current }: { change?: SetChange; current: SetResult }) {
  if (!change) return <td>—</td>;
  const { previous, weightGramsDelta: weight, repsDelta: reps } = change;
  const kg = weight ? signed("weightGrams", weight) + " кг" : "";
  if (reps) {
    const delta = (kg ? kg + ", " : "") + signed("reps", reps);
    return <Change text={delta + " " + repetitionUnit(reps)} short={delta + " повт."} />;
  }
  if (kg) return <td>{kg}</td>;
  return previous.weightGrams === current.weightGrams ? <Unchanged /> : <td>—</td>;
}

function setLabel(set: SetResult, extra: boolean) {
  const kg = displayValue("weightGrams", set.weightGrams);
  return (kg ? (extra ? "+" : "") + kg : "—") + " × " + set.reps;
}

function distance(meters: number | null) {
  return meters === null ? "—" : displayValue("distanceMeters", meters) + " км";
}

function CardioRows({ item }: { item: Extract<SummaryExercise, { cardio: unknown }> }) {
  if (!item.comparison) return null;
  const {
    previous,
    durationMinutesDelta: minutes,
    distanceMetersDelta: meters,
  } = item.comparison.cardio;
  const current = item.cardio;
  return (
    <tbody>
      <tr>
        <th scope="row">Время</th>
        <td>{previous.durationMinutes} мин</td>
        <td>{current.durationMinutes} мин</td>
        {minutes ? <td>{signed("durationMinutes", minutes)} мин</td> : <Unchanged />}
      </tr>
      {(previous.distanceMeters !== null || current.distanceMeters !== null) && (
        <tr>
          <th scope="row">Дистанция</th>
          <td>{distance(previous.distanceMeters)}</td>
          <td>{distance(current.distanceMeters)}</td>
          {meters === 0 ? (
            <Unchanged />
          ) : (
            <td>{meters === null ? "—" : signed("distanceMeters", meters) + " км"}</td>
          )}
        </tr>
      )}
    </tbody>
  );
}

function StrengthRows({ item, records }: { item: Strength; records?: ExerciseRecords }) {
  const changes = new Map(item.comparison?.sets.map((change) => [change.previous.number, change]));
  return (
    <tbody>
      {item.sets.map((set) => {
        const change = changes.get(set.number);
        return (
          <Fragment key={set.number}>
            <tr>
              <th scope="row">{set.number}</th>
              <td>{change ? setLabel(change.previous, item.isBodyweight) : "—"}</td>
              <td>{setLabel(set, item.isBodyweight)}</td>
              <SetDifference change={change} current={set} />
            </tr>
            <RecordRows
              records={records}
              position={item.position}
              number={set.number}
              columns={4}
            />
          </Fragment>
        );
      })}
    </tbody>
  );
}

export function ComparisonTable({
  item,
  records,
  name,
  date,
}: {
  item: SummaryExercise;
  records?: ExerciseRecords;
  name: string;
  date: string;
}) {
  if (!item.comparison) return null;
  const earlier = item.comparison.date;
  const showYear = earlier.slice(0, 4) !== date.slice(0, 4);
  const cardio = "cardio" in item;
  return (
    <>
      <table
        className={`${metrics.table} ${styles.comparison}`}
        data-cardio={cardio}
        aria-label={name}
      >
        <thead>
          <tr>
            <th scope="col" aria-label={cardio ? "Показатель" : "Подход"}>
              {!cardio && "№"}
            </th>
            {[earlier, date].map((day, i) => {
              const role = i === 0 ? "Ранее" : "Сейчас";
              const full = formatWorkoutDate(day);
              return (
                <th scope="col" key={role} aria-label={role + ", " + full}>
                  {earlier === date && <div>{role}</div>}
                  <time dateTime={day} title={full}>
                    {previousDate(day, "short")}
                    {showYear && " " + day.slice(0, 4)}
                  </time>
                </th>
              );
            })}
            <th scope="col">Разница</th>
          </tr>
        </thead>
        {cardio ? <CardioRows item={item} /> : <StrengthRows item={item} records={records} />}
      </table>
      {!cardio && (
        <span className={styles.legend}>
          {item.isBodyweight ? "Доп. вес" : "Вес"} в кг × повторения
        </span>
      )}
    </>
  );
}
