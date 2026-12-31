"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { validDate } from "../workouts/validation";
import { moveMonth, selectDate, selectedDate, type CalendarSelection } from "./selection";

type PlanMove = { id: string; from: string };
type Calendar = {
  resume: (workoutId: string) => void;
  movedPlan: PlanMove | null;
  today: Date;
  selected: Date;
  refresh: () => void;
  select: (date: Date, plan?: PlanMove) => void;
  move: (offset: -1 | 1) => void;
  goToToday: () => void;
};

type CalendarState = {
  resumedId: string | null;
  revision: number;
  month: Calendar | null;
  showDate: (date: Date) => void;
};

const CalendarContext = createContext<CalendarState | null>(null);

export function useCalendar() {
  return useContext(CalendarContext)?.month ?? null;
}

export function useCalendarRevision() {
  return useContext(CalendarContext)?.revision ?? 0;
}

export function useResumedFromCalendar(workoutId?: string) {
  const state = useContext(CalendarContext);
  return !!workoutId && state?.resumedId === workoutId;
}

// A recording can return to the plan's date before the calendar knows today's date.
export function useShowCalendarDate() {
  return useContext(CalendarContext)?.showDate;
}

export function CalendarProvider({
  today,
  active = true,
  requestedDate = null,
  children,
}: {
  today: Date | null;
  active?: boolean;
  requestedDate?: string | null;
  children: ReactNode;
}) {
  const [revision, setRevision] = useState(0);
  const [resumedId, resume] = useState<string | null>(null);
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const [movedPlan, setMovedPlan] = useState<PlanMove | null>(null);
  const select = useCallback((date: Date, plan?: PlanMove) => {
    setMovedPlan(plan ?? null);
    setSelection(selectDate(date));
  }, []);
  const selected = selection && selectedDate(selection);
  const day = today?.toDateString();
  const [previousDay, setPreviousDay] = useState(day);
  const [previousRequest, setPreviousRequest] = useState<string | null>(null);

  // Back from a plan or record restores the same URL with a possibly newer selection.
  if (active && requestedDate && requestedDate !== previousRequest) {
    setPreviousRequest(requestedDate);
    if (validDate(requestedDate)) select(new Date(requestedDate + "T00:00:00"));
  }

  // Keep late save notifications across routes, but reopen the calendar on today.
  if (!active && (selection || movedPlan || previousRequest || resumedId)) {
    resume(null);
    setPreviousRequest(null);
    setSelection(null);
    setMovedPlan(null);
  }

  // Compare the visible day at midnight. February can show today while remembering the 31st.
  if (previousDay !== day) {
    setPreviousDay(day);
    if (selected && selected.toDateString() === previousDay) setSelection(null);
  }

  const refresh = () => setRevision((value) => value + 1);
  function showDate(date: Date) {
    select(date);
    refresh();
  }

  const calendar: Calendar | null = today && {
    resume,
    today,
    movedPlan,
    refresh,
    selected: selected ?? today,
    select,
    move(offset) {
      setMovedPlan(null);
      setSelection((current) => moveMonth(current ?? selectDate(today), offset));
    },
    goToToday() {
      setMovedPlan(null);
      setSelection(null);
    },
  };
  const month = active ? calendar : null;
  return (
    <CalendarContext value={{ month, showDate, revision, resumedId }}>{children}</CalendarContext>
  );
}
