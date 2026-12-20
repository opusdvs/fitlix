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
  // Without an explicit selection the calendar follows the device's local day.
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const calendar: Calendar | null = today && {
    today,
    selected: selection ? selectedDate(selection) : today,
    select(date) {
      setSelection(date.getTime() === today.getTime() ? null : selectDate(date));
    },
    move(offset) {
      setSelection((current) => {
        const next = moveMonth(current ?? selectDate(today), offset);
        // A shorter month can show today while the preferred day is still the 31st.
        const backToToday =
          next.year === today.getFullYear() &&
          next.month === today.getMonth() &&
          next.preferredDay === today.getDate();
        return backToToday ? null : next;
      });
    },
    goToToday() {
      setSelection(null);
    },
  };
  return <CalendarContext value={calendar}>{children}</CalendarContext>;
}
