import { Fragment } from "react";
import { displayValue } from "./metrics";
import { RecordRows } from "./personal-records";
import type { ExerciseRecords, WorkoutBlockResult } from "./summary";
import styles from "./result-metrics.module.css";

const minutes = new Intl.PluralRules("ru");

function duration(value: number) {
  const form = minutes.select(value);
  return value + " " + (form === "one" ? "минута" : form === "few" ? "минуты" : "минут");
}

export function ResultMetrics({
  result,
  label,
  bodyweight,
  records,
}: {
  result: WorkoutBlockResult;
  label: string;
  bodyweight?: boolean;
  records?: ExerciseRecords;
}) {
  if ("cardio" in result) {
    return (
      <dl className={styles.cardio} aria-label={label}>
        <div>
          <dt>Длительность</dt>
          <dd>{duration(result.cardio.durationMinutes)}</dd>
        </div>
        {result.cardio.distanceMeters !== null && (
          <div>
            <dt>Дистанция</dt>
            <dd>{displayValue("distanceMeters", result.cardio.distanceMeters)} км</dd>
          </div>
        )}
      </dl>
    );
  }
  return (
    <table className={styles.table} aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Подход</th>
          <th scope="col">{bodyweight ? "Доп. вес, кг" : "Вес, кг"}</th>
          <th scope="col">Повторы</th>
        </tr>
      </thead>
      <tbody>
        {result.sets.map((set) => (
          <Fragment key={set.number}>
            <tr>
              <th scope="row">{set.number}</th>
              <td>{displayValue("weightGrams", set.weightGrams) || "—"}</td>
              <td>{set.reps}</td>
            </tr>
            <RecordRows
              records={records}
              position={result.position}
              number={set.number}
              columns={3}
            />
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
