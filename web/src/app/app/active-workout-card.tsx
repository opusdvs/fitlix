import { activeProgress, type OverviewActive } from "../../features/workouts/overview";
import { exerciseLabels } from "../../features/workouts/summary";
import { WorkoutClock } from "../../features/workouts/workout-clock";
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
      heading={
        <>
          <h3>{workoutTitle(record.name)}</h3>
          <WorkoutClock startedAt={record.startedAt} date={record.date} />
        </>
      }
      exercises={record.exercises}
      labels={exerciseLabels(record.exercises)}
      formatMetric={activeProgress}
    >
      <ContinueWorkoutLink />
    </OverviewCard>
  );
}
