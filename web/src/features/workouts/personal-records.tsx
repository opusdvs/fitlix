import { formatWorkoutDate, previousDate } from "./details";
import { displayValue } from "./metrics";
import type { ExerciseRecords, WorkoutSummary } from "./summary";
import styles from "./personal-records.module.css";

const metrics = ["weightGrams", "reps"] as const;

export function RecordRows({
  records,
  position,
  number,
  columns,
}: {
  records?: ExerciseRecords;
  position: number;
  number: number;
  columns: number;
}) {
  if (!records) return null;
  return metrics.map((metric) => {
    const record = records[metric];
    const best = record?.improvement;
    if (!best || best.position !== position || best.number !== number) return null;
    const weight = metric === "weightGrams";
    const label = weight ? "Рекорд по весу" : "Рекорд по повторениям";
    const values =
      displayValue(metric, record.previousValue) +
      " → " +
      displayValue(metric, best.value) +
      (weight ? " кг" : "");
    return (
      <tr key={metric}>
        <td colSpan={columns} aria-label={`Подход № ${number}. ${label}. ${values}`}>
          <div className={styles.mark}>
            <span>{label}</span>
            <b>{values}</b>
          </div>
        </td>
      </tr>
    );
  });
}

export function RecordDetails({ result }: { result: WorkoutSummary }) {
  const { personalRecords, exercises } = result;
  if (!personalRecords) return null;
  const groups = new Map<string, { name: string; repeated: boolean; bodyweight: boolean }>();
  for (const block of exercises) {
    if ("sets" in block && personalRecords[block.exerciseId]) {
      groups.set(block.exerciseId, {
        name: block.name,
        repeated: groups.has(block.exerciseId),
        bodyweight: block.isBodyweight,
      });
    }
  }
  if (!groups.size) return null;
  const count = Object.values(personalRecords).reduce(
    (sum, entry) => sum + metrics.filter((key) => entry[key]?.improvement).length,
    0,
  );
  return (
    <details className={styles.details}>
      <summary>
        Личные рекорды <span>{count ? `Новых · ${count}` : "Без изменений"}</span>
      </summary>
      {Array.from(groups, ([id, group]) => (
        <table key={id}>
          <caption>{group.name}</caption>
          <thead>
            <tr>
              <th scope="col">За подход</th>
              <th scope="col">До занятия</th>
              <th scope="col">После</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((metric) => {
              const record = personalRecords[id][metric];
              if (!record) return null;
              const { previousDate: day, previousValue: before, improvement: best } = record;
              const weight = metric === "weightGrams";
              const amount = (n: number) => displayValue(metric, n) + (weight ? " кг" : "");
              const date = (
                <time dateTime={day} title={formatWorkoutDate(day)}>
                  {day.slice(0, 4) === result.date.slice(0, 4)
                    ? previousDate(day, "long")
                    : formatWorkoutDate(day)}
                </time>
              );
              return (
                <tr key={metric}>
                  <th scope="row">
                    {weight ? (group.bodyweight ? "Доп. вес" : "Вес") : "Повторы"}
                    <small>{best ? "+" + amount(best.value - before) : "Без изм."}</small>
                  </th>
                  <td>
                    {amount(before)}
                    <small>{date}</small>
                  </td>
                  <td>
                    {amount(best?.value ?? before)}
                    <small>
                      {best
                        ? (group.repeated ? `Позиция ${best.position} · ` : "") +
                          `Подход № ${best.number}`
                        : date}
                    </small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
    </details>
  );
}
