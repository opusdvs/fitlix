"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { useSession } from "../../features/auth/session-sync";
import {
  CalendarProvider,
  useCalendar,
  useResumedFromCalendar,
} from "../../features/calendar/calendar";
import type { Profile } from "../../features/profile/api";
import { Avatar } from "../../features/profile/avatar";
import { readActiveWorkout, type ActiveWorkout } from "../../features/workouts/api";
import { formatWorkoutDate } from "../../features/workouts/details";
import { useWorkout } from "../../features/workouts/workout";
import { WorkoutClock } from "../../features/workouts/workout-clock";
import { WorkoutProgress } from "../../features/workouts/workout-progress";
import { Button, ButtonLink } from "../../shared/ui";
import { ThemeToggle } from "../../shared/ui/theme";
import { StartWorkoutButton, StartWorkoutError } from "./start-workout";
import {
  calendar,
  completedWorkout,
  editCompleted,
  editPlan,
  exerciseHistory,
  exercises,
  home,
  newPlan,
  profile,
  sectionFor,
  summary,
  workout,
  workoutTitle,
  type Section,
} from "./sections";
import { dayMonth, shortDate, monthYear } from "./dates";
import { useToday } from "./use-today";
import styles from "./layout.module.css";

function Brand({ reload = false }: { reload?: boolean }) {
  const BrandLink = reload ? "a" : Link;
  return (
    <BrandLink className={styles.brand} href={home.href}>
      Fitlix
    </BrandLink>
  );
}

export function WorkoutHeader({
  active,
  children,
}: {
  active?: ActiveWorkout | null;
  children?: ReactNode;
}) {
  const today = useToday();
  const date = active && formatWorkoutDate(active.date);
  const fromCalendar = useResumedFromCalendar(active?.id);
  return (
    <header className={styles.header} data-active={!!active}>
      <div className={styles.top}>
        <Brand />
        {children}
        <Link className={styles.collapse} href={fromCalendar ? calendar.href : home.href}>
          Свернуть
        </Link>
      </div>
      <div className={styles.meta}>
        {active ? (
          <span>
            {active.sourceWorkout && <span className={styles.planLabel}>Повтор</span>}
            {active.planGoals && <span className={styles.planLabel}>По плану</span>}
            {date}
          </span>
        ) : (
          <span>{today ? shortDate(today) : ""}</span>
        )}
      </div>
      <div className={styles.title}>
        <div>
          <h1>
            {workoutTitle(
              active?.name,
              fromCalendar ? active?.exercises.map(({ exercise }) => exercise.name) : undefined,
            )}
          </h1>
          {active?.sourceWorkout && (
            <time
              className={styles.sourceDate}
              dateTime={active.sourceWorkout.date}
              title={formatWorkoutDate(active.sourceWorkout.date)}
            >
              По записи от {dayMonth.format(new Date(active.sourceWorkout.date + "T00:00:00"))}
            </time>
          )}
        </div>
      </div>
      {active && <WorkoutProgress exercises={active.exercises} />}
      {active && <WorkoutClock startedAt={active.startedAt} date={active.date} header />}
    </header>
  );
}

export function PlanHeader({
  copying,
  date,
  name,
  onBack,
}: {
  copying?: boolean;
  date?: string;
  name?: string;
  onBack?: () => void;
}) {
  return (
    <header className={styles.header} data-plan>
      <div className={styles.top}>
        <Brand />
        {onBack ? (
          <button type="button" className={styles.collapse} onClick={onBack}>
            Назад
          </button>
        ) : (
          <Link className={styles.collapse} href={calendar.href} replace>
            Назад
          </Link>
        )}
      </div>
      <div className={styles.meta}>
        <span className={styles.planDate}>
          {copying ? "Копия плана" : "План"}
          {date && (
            <>
              <span>/</span>
              <time dateTime={date}>{shortDate(new Date(date + "T00:00:00"))}</time>
            </>
          )}
        </span>
      </div>
      <div className={styles.title}>
        <h1>{name?.trim() || newPlan.title}</h1>
      </div>
    </header>
  );
}

function ProfilePanel({ active, user }: { active: boolean; user: Profile | null }) {
  if (!user) {
    return (
      <span className={styles.profilePanel}>
        <span className={styles.profile}>
          <Avatar name={null} />
          <span className={styles.account}>{profile.title}</span>
        </span>
      </span>
    );
  }
  return (
    <div className={styles.profilePanel}>
      <ThemeToggle className={styles.theme} />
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
    </div>
  );
}

export function PlanCatalogHeader({ user, close }: { user: Profile; close: () => void }) {
  return (
    <header className={styles.catalogHeader}>
      <div className={styles.top}>
        <Brand />
        <ProfilePanel active={false} user={user} />
      </div>
      <div className={styles.meta}>
        <span>Планирование</span>
        <span>Дневник тренировок</span>
      </div>
      <div className={styles.title}>
        <h1>{exercises.title}</h1>
        <div id="catalog-create" className={styles.createSlot} />
        <button type="button" className={styles.close} onClick={close}>
          Закрыть
        </button>
      </div>
    </header>
  );
}

function useWorkoutPicker() {
  const params = useSearchParams();
  const from = params.getAll("from");
  return from.length === 1 && from[0] === "workout" ? params : null;
}

function CatalogTitle() {
  return useWorkoutPicker()?.has("replace") ? "Выбор замены" : exercises.title;
}

function PageHeader({
  section,
  user,
  today,
}: {
  section: Section;
  user: Profile | null;
  today: Date | null;
}) {
  const month = useCalendar();
  const date = today ? shortDate(today) : "";
  const caption = month ? monthYear(month.selected) : (section.caption ?? date);

  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <Brand reload={!user} />
        {section === home && (
          <Link className={styles.item} href={exercises.href}>
            Упражнения
          </Link>
        )}
        <ProfilePanel active={section === profile} user={user} />
      </div>
      <div className={styles.meta}>
        <span>{caption}</span>
        <span>Дневник тренировок</span>
      </div>
      <div className={styles.title} data-profile={section === profile}>
        <h1>{section === exercises ? <CatalogTitle /> : section.title}</h1>
        {section === exercises && <div id="catalog-create" className={styles.createSlot} />}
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

// The overview, recorder and exercise picker already read the active workout.
// On other entry routes share one check between both navigation bars.
function WorkoutLookup({ section }: { section: Section }) {
  const { canResume, reportActivity, status } = useWorkout();
  const { sessionSignal, checkSession } = useSession();
  const picker = !!useWorkoutPicker() && section === exercises;

  useEffect(() => {
    if (picker || canResume !== undefined || status === "starting") return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, sessionSignal]);
    void readActiveWorkout(signal).then((result) => {
      if (signal.aborted) return;
      if (result === "unauthorized" || result === "forbidden") checkSession();
      if (typeof result === "string") reportActivity(result === "missing" ? null : "unavailable");
      else reportActivity(result);
    });
    return () => controller.abort();
  }, [picker, canResume, status, sessionSignal, checkSession, reportActivity]);
  return null;
}

function WorkoutNavigation({
  className,
  label,
  current,
}: {
  className: string;
  label: string;
  current: boolean;
}) {
  const month = useCalendar();
  const { canResume, status, resumable } = useWorkout();
  const pathname = usePathname();
  if (pathname === calendar.href && resumable) return null;
  if (current || canResume) {
    return (
      <ButtonLink
        className={className}
        href={workout.href}
        prefetch={false}
        aria-current={current ? "page" : undefined}
      >
        {current ? (canResume ? "Идёт тренировка" : workout.title) : "Продолжить"}
      </ButtonLink>
    );
  }
  const text = month && month.selected > month.today ? "Начать сегодня" : label;
  if (canResume === undefined && status !== "starting")
    return (
      <Button className={className} disabled>
        {text}
      </Button>
    );
  return <StartWorkoutButton className={className}>{text}</StartWorkoutButton>;
}

function DiaryCalendar({
  section,
  ...props
}: ComponentProps<typeof CalendarProvider> & { section: Section }) {
  const params = useSearchParams();
  const dates = section === calendar ? params.getAll("date") : [];
  return <CalendarProvider {...props} requestedDate={dates.length === 1 ? dates[0] : null} />;
}

export default function DiaryShell({
  children,
  user,
}: {
  children: ReactNode;
  user: Profile | null;
}) {
  const section = sectionFor(usePathname());
  const historyScreen = section === exerciseHistory;
  const recordScreen = section === completedWorkout || section === editCompleted;
  const resultsScreen = section === summary || recordScreen;
  const planScreen = section === newPlan || section === editPlan;
  const workoutScreen = section === workout || planScreen;
  const canStart = !workoutScreen || section === editPlan;
  // The recorder has its own date. Updating the shell clock during hydration
  // can interrupt the streamed editor before it has attached to the form.
  const today = useToday(section !== workout);
  const NavLink = user ? Link : "a";

  function workoutAction(className: string, label: string) {
    return user ? (
      <WorkoutNavigation className={className} label={label} current={section === workout} />
    ) : (
      <Button className={className} disabled>
        {label}
      </Button>
    );
  }

  function navigationLink(target: Section, label = target.title) {
    return (
      <NavLink
        href={target.href}
        className={styles.item}
        aria-current={
          section === target
            ? "page"
            : ((resultsScreen || planScreen) && target === calendar) ||
                (historyScreen && target === exercises)
              ? "location"
              : undefined
        }
      >
        {label}
      </NavLink>
    );
  }

  const shell = (
    <div
      className={styles.shell}
      data-workout={workoutScreen}
      data-results={resultsScreen}
      data-history={historyScreen}
    >
      {user && canStart && section !== home && <WorkoutLookup section={section} />}
      <nav className={styles.sidebar} aria-label="Основная навигация">
        <Brand reload={!user} />
        {(section === workout || canStart) &&
          workoutAction(styles.workoutLink, "Начать тренировку")}
        {navigationLink(home, "Главная")}
        {navigationLink(calendar)}
        {navigationLink(exercises)}
        <ProfilePanel active={section === profile} user={user} />
      </nav>
      <main className={styles.main}>
        {resultsScreen ? (
          <div className={styles.top}>
            <Brand reload={!user} />
            <ProfilePanel active={false} user={user} />
          </div>
        ) : (
          !workoutScreen && <PageHeader section={section} user={user} today={today} />
        )}
        <div className={styles.content}>
          {user && canStart && <StartWorkoutError homeDate={section === home ? today : null} />}
          {children}
        </div>
      </main>
      {!workoutScreen && section !== exercises && !historyScreen && !resultsScreen && (
        <nav className={styles.bottom} aria-label="Основная навигация">
          {navigationLink(home, "Главная")}
          {workoutAction(styles.start, "Начать")}
          {navigationLink(calendar)}
        </nav>
      )}
    </div>
  );
  // The profile placeholder renders before the session and URL parameters are available.
  if (!user) return shell;
  return (
    <DiaryCalendar
      section={section}
      today={today}
      active={section === calendar || recordScreen || workoutScreen}
    >
      {shell}
    </DiaryCalendar>
  );
}
