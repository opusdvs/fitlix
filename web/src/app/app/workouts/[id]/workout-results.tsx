import Link from "next/link";
import { historyHref } from "../../../../features/exercises/history";
import { ResultMetrics } from "../../../../features/workouts/result-metrics";
import {
  comparisonAnchor,
  type ExerciseRecords,
  type WorkoutSummary,
  exerciseLabels,
  type SummaryExercise,
} from "../../../../features/workouts/summary";
import { Badge } from "../../../../shared/ui";
import { ComparisonTable } from "./comparison-table";
import styles from "./results.module.css";

function ExerciseCard({
  item,
  records,
  name,
  comparisonDate,
}: {
  item: SummaryExercise;
  records?: ExerciseRecords;
  name: string;
  comparisonDate?: string;
}) {
  return (
    <section
      id={comparisonDate && item.comparison ? comparisonAnchor(item) : undefined}
      className={styles.card}
      aria-label={name}
    >
      <div className={styles.row}>
        <h2>
          {comparisonDate ? (
            name
          ) : (
            <Link href={historyHref(item.exerciseId)} prefetch={false} title="История упражнения">
              {name}
            </Link>
          )}
        </h2>
        <Badge>{"cardio" in item ? "Кардио" : item.isBodyweight ? "Свой вес" : "Силовое"}</Badge>
      </div>
      {comparisonDate && item.comparison ? (
        <ComparisonTable item={item} name={name} date={comparisonDate} records={records} />
      ) : (
        <ResultMetrics
          records={records}
          result={item}
          label={name}
          bodyweight={"isBodyweight" in item && item.isBodyweight}
        />
      )}
    </section>
  );
}

export function WorkoutResults({
  result: { exercises, personalRecords },
  comparisonDate,
}: {
  result: WorkoutSummary;
  comparisonDate?: string;
}) {
  const labels = exerciseLabels(exercises);
  return exercises.map((item, index) => (
    <ExerciseCard
      key={item.position}
      item={item}
      records={personalRecords?.[item.exerciseId]}
      name={labels[index]}
      comparisonDate={comparisonDate}
    />
  ));
}
