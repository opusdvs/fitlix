"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { moveMonth, selectDate, selectedDate, type CalendarSelection } from "./selection";

type PlanMove = { id: string; from: string };
type Calendar = {
  movedPlan: PlanMove | null;
  today: Date;
  selected: Date;
  revision: number;
  refresh: () => void;
  select: (date: Date, plan?: PlanMove) => void;
  move: (offset: -1 | 1) => void;
  goToToday: () => void;
};

type CalendarState = {
  month: Calendar | null;
  showDate: (date: Date) => void;
};

const CalendarContext = createContext<CalendarState | null>(null);

export function useCalendar() {
  return useContext(CalendarContext)?.month ?? null;
}

// A recording can return to the plan's date before the calendar knows today's date.
export function useShowCalendarDate() {
  return useContext(CalendarContext)?.showDate;
}

export function CalendarProvider({ today, children }: { today: Date | null; children: ReactNode }) {
  const [revision, setRevision] = useState(0);
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const [movedPlan, setMovedPlan] = useState<PlanMove | null>(null);
  const select = useCallback((date: Date, plan?: PlanMove) => {
    setMovedPlan(plan ?? null);
    setSelection(selectDate(date));
  }, []);
  const selected = selection && selectedDate(selection);
  const day = today?.toDateString();
  const [previousDay, setPreviousDay] = useState(day);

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
    today,
    revision,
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
  return <CalendarContext value={{ month: calendar, showDate }}>{children}</CalendarContext>;
}
