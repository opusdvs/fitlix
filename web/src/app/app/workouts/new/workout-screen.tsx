"use client";

import type { ActiveWorkout } from "../../../../features/workouts/api";
import { useWorkout } from "../../../../features/workouts/workout";
import { WorkoutList } from "../../../../features/workouts/workout-list";
import { WorkoutHeader } from "../../diary-shell";
import { exercises } from "../../sections";
import { StartWorkoutButton, StartWorkoutError } from "../../start-workout";

export function WorkoutScreen({ initial }: { initial: ActiveWorkout | null }) {
  // A page cached before the click can still have an empty initial state.
  const active = useWorkout().active ?? initial;
  return (
    <>
      <WorkoutHeader active={active} />
      {!active && <StartWorkoutError />}
      <WorkoutList
        catalogHref={`${exercises.href}?from=workout`}
        startAction={active ? null : <StartWorkoutButton />}
      />
    </>
  );
}
