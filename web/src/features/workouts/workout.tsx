"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { Exercise } from "../exercises/api";

type Workout = {
  items: Exercise[];
  add: (item: Exercise) => void;
  update: (item: Exercise) => void;
  remove: (id: string) => void;
};

const WorkoutContext = createContext<Workout | null>(null);

// Mounted inside the session boundary so switching accounts clears the selection.
export function WorkoutProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Exercise[]>([]);

  function add(item: Exercise) {
    setItems((current) =>
      current.some(({ id }) => id === item.id) ? current : [...current, item],
    );
  }

  function update(item: Exercise) {
    setItems((current) => current.map((entry) => (entry.id === item.id ? item : entry)));
  }

  function remove(id: string) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  return <WorkoutContext value={{ items, add, update, remove }}>{children}</WorkoutContext>;
}

export function useWorkout() {
  const workout = useContext(WorkoutContext);
  if (!workout) throw new Error("Missing workout provider");
  return workout;
}
