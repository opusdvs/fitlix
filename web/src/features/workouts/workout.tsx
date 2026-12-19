"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useSession } from "../auth/session-sync";
import type { Exercise } from "../exercises/api";
import { startWorkout, type ActiveWorkout } from "./api";

type Workout = {
  active: ActiveWorkout | null;
  status: "idle" | "starting" | "forbidden" | "unavailable";
  start: () => Promise<boolean>;
  items: Exercise[];
  add: (item: Exercise) => void;
  update: (item: Exercise) => void;
  remove: (id: string) => void;
};

const WorkoutContext = createContext<Workout | null>(null);

// Mounted inside the session boundary so switching accounts clears the selection.
export function WorkoutProvider({
  children,
  csrfToken,
}: {
  children: ReactNode;
  csrfToken: string;
}) {
  const { endSession, checkSession } = useSession();
  const pathname = usePathname();
  const [active, setActive] = useState<ActiveWorkout | null>(null);
  const [attempt, setAttempt] = useState<{ pathname: string; status: Workout["status"] } | null>(
    null,
  );
  const [items, setItems] = useState<Exercise[]>([]);
  const status = attempt?.status ?? "idle";

  // Keep the pending lock across navigation, but leave the error on its original page.
  if (attempt && status !== "starting" && attempt.pathname !== pathname) {
    setAttempt(null);
  }

  async function start() {
    if (status === "starting") return false;
    setAttempt({ pathname, status: "starting" });
    const result = await startWorkout(csrfToken);
    if (result === "unauthorized") {
      endSession();
      return false;
    }
    if (typeof result === "string") {
      setAttempt({ pathname, status: result });
      if (result === "forbidden") checkSession();
      return false;
    }
    setActive(result);
    setAttempt(null);
    return true;
  }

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

  return (
    <WorkoutContext value={{ active, status, start, items, add, update, remove }}>
      {children}
    </WorkoutContext>
  );
}

export function useWorkout() {
  const workout = useContext(WorkoutContext);
  if (!workout) throw new Error("Missing workout provider");
  return workout;
}
