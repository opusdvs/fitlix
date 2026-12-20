"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { moveMonth, selectDate, selectedDate, type CalendarSelection } from "./selection";

type Calendar = {
  today: Date;
  selected: Date;
  select: (date: Date) => void;
  move: (offset: -1 | 1) => void;
  goToToday: () => void;
};

const CalendarContext = createContext<Calendar | null>(null);

export function useCalendar() {
  return useContext(CalendarContext);
}

export function CalendarProvider({ today, children }: { today: Date | null; children: ReactNode }) {
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const selected = selection && selectedDate(selection);
  const day = today?.toDateString();
  const [previousDay, setPreviousDay] = useState(day);

  // Compare the visible day at midnight. February can show today while remembering the 31st.
  if (previousDay !== day) {
    setPreviousDay(day);
    if (selected && selected.toDateString() === previousDay) setSelection(null);
  }

  const calendar: Calendar | null = today && {
    today,
    selected: selected ?? today,
    select(date) {
      setSelection(selectDate(date));
    },
    move(offset) {
      setSelection((current) => moveMonth(current ?? selectDate(today), offset));
    },
    goToToday() {
      setSelection(null);
    },
  };
  return <CalendarContext value={calendar}>{children}</CalendarContext>;
}
