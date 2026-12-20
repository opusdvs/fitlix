"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarProvider, useCalendar } from "../../features/calendar/calendar";
import type { Profile } from "../../features/profile/api";
import { Avatar } from "../../features/profile/avatar";
import type { ActiveWorkout } from "../../features/workouts/api";
import { Button, ButtonLink } from "../../shared/ui";
import { StartWorkoutButton, StartWorkoutError } from "./start-workout";
import { calendar, exercises, home, profile, sectionFor, workout, type Section } from "./sections";
import { shortDate, monthYear } from "./dates";
import { useToday } from "./use-today";
import styles from "./layout.module.css";

function Brand() {
  return (
    <Link className={styles.brand} href={home.href}>
      Fitlix
    </Link>
  );
}

// Keep the date and clock time from the original offset, even on another device.
const workoutDate = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function WorkoutHeader({ active }: { active?: ActiveWorkout | null }) {
  const today = useToday();
  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <Brand />
        <Link className={styles.collapse} href={home.href}>
          Свернуть
        </Link>
      </div>
      <div className={styles.meta}>
        {active ? (
          <time dateTime={active.startedAt}>
            {workoutDate.format(new Date(active.date))} · {active.startedAt.slice(11, 16)}
          </time>
        ) : (
          <span>{today ? shortDate(today) : ""}</span>
        )}
      </div>
      <div className={styles.title}>
        <h1>{active ? "Активная тренировка" : workout.title}</h1>
      </div>
    </header>
  );
}

function ProfileLink({ active, user }: { active: boolean; user: Profile }) {
  return (
    <Link
      href={profile.href}
      className={styles.profile}
      aria-label="Профиль"
      aria-current={active ? "page" : undefined}
    >
      <Avatar name={user.name} />
      <span className={styles.account}>
        <span>{user.name ?? "Профиль"}</span>
        <span>{user.email}</span>
      </span>
    </Link>
  );
}

function NavigationLink({ href, children }: { href: string; children: string }) {
  const active = usePathname() === href;
  return (
    <Link href={href} className={styles.item} aria-current={active ? "page" : undefined}>
      {children}
    </Link>
  );
}

function PageHeader({
  section,
  user,
  today,
}: {
  section: Section;
  user: Profile;
  today: Date | null;
}) {
  const month = useCalendar();
  const date = today ? shortDate(today) : "";
  const caption = month ? monthYear(month.selected) : (section.caption ?? date);

  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <Brand />
        {section === home && <NavigationLink href={exercises.href}>Упражнения</NavigationLink>}
        <ProfileLink active={section === profile} user={user} />
      </div>
      <div className={styles.meta}>
        <span>{caption}</span>
        <span>Дневник тренировок</span>
      </div>
      <div className={styles.title} data-profile={section === profile}>
        <h1>{section.title}</h1>
        {section === home && <span>{date}</span>}
        {section === calendar && (
          <Button
            variant="secondary"
            className={styles.today}
            onClick={month?.goToToday}
            disabled={!month}
          >
            Сегодня
          </Button>
        )}
        {section === exercises && (
          <Link
            href={workout.href}
            className={styles.close}
            aria-label="Закрыть и вернуться к тренировке"
          >
            Закрыть
          </Link>
        )}
      </div>
    </header>
  );
}

export default function DiaryShell({ children, user }: { children: ReactNode; user: Profile }) {
  const section = sectionFor(usePathname());
  const today = useToday();

  const content = (
    <>
      {section !== workout && <PageHeader section={section} user={user} today={today} />}
      <div className={styles.content}>
        {section !== workout && <StartWorkoutError />}
        {children}
      </div>
    </>
  );

  return (
    <div className={styles.shell} data-workout={section === workout}>
      <nav className={styles.sidebar} aria-label="Основная навигация">
        <Brand />
        {section === workout ? (
          <ButtonLink className={styles.workoutLink} href={workout.href} aria-current="page">
            {workout.title}
          </ButtonLink>
        ) : (
          <StartWorkoutButton className={styles.workoutLink} />
        )}
        <NavigationLink href={home.href}>Главная</NavigationLink>
        <NavigationLink href={calendar.href}>Календарь</NavigationLink>
        <NavigationLink href={exercises.href}>Упражнения</NavigationLink>
        <ProfileLink active={section === profile} user={user} />
      </nav>
      <main className={styles.main}>
        {section === calendar ? (
          <CalendarProvider today={today}>{content}</CalendarProvider>
        ) : (
          content
        )}
      </main>
      {section !== workout && section !== exercises && (
        <nav className={styles.bottom} aria-label="Основная навигация">
          <NavigationLink href={home.href}>Главная</NavigationLink>
          <StartWorkoutButton className={styles.start}>Начать</StartWorkoutButton>
          <NavigationLink href={calendar.href}>Календарь</NavigationLink>
        </nav>
      )}
    </div>
  );
}
