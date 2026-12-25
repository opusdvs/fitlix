import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { readSession } from "../features/auth/session";
import { SessionError } from "../features/auth/session-error";
import { Badge } from "../shared/ui";
import { FeedbackLink } from "./feedback-link";
import styles from "./public-page.module.css";

function ResultExample() {
  return (
    <section className={styles.card} aria-label="Пример сравнения результатов">
      <div className={styles.meta}>
        <span>ЖИМ ШТАНГИ ЛЁЖА</span>
        <time dateTime="2026-12-18">18 ДЕК</time>
      </div>
      <div>
        <strong>70 кг × 12</strong>
        <Badge tone="success">+2 повтора</Badge>
      </div>
      <div>
        <time dateTime="2026-12-15">15 декабря</time>
        <span>70 кг × 10</span>
      </div>
    </section>
  );
}

export async function PublicPage({
  variant,
  children,
}: {
  variant: "home" | "login";
  children: ReactNode;
}) {
  const session = await readSession();
  if (session === "unavailable") return <SessionError />;
  if (session) redirect("/app");

  const Heading = variant === "home" ? "h1" : "h2";
  return (
    <main className={styles.page} data-variant={variant}>
      <div className={styles.about}>
        <span className={styles.brand}>Fitlix</span>
        <div className={styles.example}>
          <Heading>Дневник тренировок</Heading>
          <p>
            Записывайте подходы, следите за регулярностью и сравнивайте результаты
            <span> с прошлой тренировкой</span>.
          </p>
          <ResultExample />
        </div>
        <span className={styles.footer}>{"FITLIX     /     СИЛОВЫЕ И КАРДИО"}</span>
      </div>
      <div className={styles.entry}>
        {children}
        <FeedbackLink />
      </div>
    </main>
  );
}
