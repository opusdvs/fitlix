"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Profile } from "../../features/profile/api";
import { Avatar } from "../../features/profile/avatar";
import { ButtonLink } from "../../shared/ui";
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

function PageHeader({ section, user }: { section: Section; user: Profile }) {
  const today = useToday();
  const date = today ? shortDate(today) : "";
  const caption = section === calendar && today ? monthYear(today) : (section.caption ?? date);

  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <Brand />
        {section === home && <NavigationLink href={exercises.href}>Упражнения</NavigationLink>}
        {section === workout ? (
          <Link className={styles.collapse} href={home.href}>
            Свернуть
          </Link>
        ) : (
          <ProfileLink active={section === profile} user={user} />
        )}
      </div>
      <div className={styles.meta}>
        <span>{caption}</span>
        <span>Дневник тренировок</span>
      </div>
      <div className={styles.title} data-profile={section === profile}>
        <h1>{section.title}</h1>
        {section === home && <span>{date}</span>}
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
  return (
    <div className={styles.shell} data-workout={section === workout}>
      <nav className={styles.sidebar} aria-label="Основная навигация">
        <Brand />
        <ButtonLink
          className={styles.workoutLink}
          href={workout.href}
          aria-current={section === workout ? "page" : undefined}
        >
          {section === workout ? workout.title : "Начать тренировку"}
        </ButtonLink>
        <NavigationLink href={home.href}>Главная</NavigationLink>
        <NavigationLink href={calendar.href}>Календарь</NavigationLink>
        <NavigationLink href={exercises.href}>Упражнения</NavigationLink>
        <ProfileLink active={section === profile} user={user} />
      </nav>
      <main className={styles.main}>
        <PageHeader section={section} user={user} />
        <div className={styles.content}>{children}</div>
      </main>
      {section !== workout && section !== exercises && (
        <nav className={styles.bottom} aria-label="Основная навигация">
          <NavigationLink href={home.href}>Главная</NavigationLink>
          <Link href={workout.href} className={styles.start}>
            Начать
          </Link>
          <NavigationLink href={calendar.href}>Календарь</NavigationLink>
        </nav>
      )}
    </div>
  );
}
