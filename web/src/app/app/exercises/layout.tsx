"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ExerciseFilters } from "../../../features/exercises/exercise-filters";
import { exerciseHistory, sectionFor } from "../sections";

export default function ExercisesLayout({ children }: { children: ReactNode }) {
  const inHistory = sectionFor(usePathname()) === exerciseHistory;
  return <ExerciseFilters hidden={inHistory}>{children}</ExerciseFilters>;
}
