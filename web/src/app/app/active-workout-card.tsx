import { activeProgress, type OverviewActive } from "../../features/workouts/overview";
import { exerciseLabels } from "../../features/workouts/summary";
import { ButtonLink } from "../../shared/ui";
import { OverviewCard } from "./overview-card";
import { workout, workoutTitle } from "./sections";

export function ContinueWorkoutLink() {
  return (
    <ButtonLink variant="highlight" href={workout.href} prefetch={false}>
      Продолжить тренировку
    </ButtonLink>
  );
}

export function ActiveWorkoutCard({ record }: { record: OverviewActive }) {
  return (
    <OverviewCard
      title="Тренировка идёт"
      date={record.date}
      heading={<h3>{workoutTitle(record.name)}</h3>}
      exercises={record.exercises}
      labels={exerciseLabels(record.exercises)}
      formatMetric={activeProgress}
    >
      <ContinueWorkoutLink />
    </OverviewCard>
  );
}
