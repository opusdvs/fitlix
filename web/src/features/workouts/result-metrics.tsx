import { displayValue } from "./metrics";
import type { WorkoutBlockResult } from "./summary";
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
}: {
  result: WorkoutBlockResult;
  label: string;
  bodyweight?: boolean;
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
          <tr key={set.number}>
            <th scope="row">{set.number}</th>
            <td>{displayValue("weightGrams", set.weightGrams) || "—"}</td>
            <td>{set.reps}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
