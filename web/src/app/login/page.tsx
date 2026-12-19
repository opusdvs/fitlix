import { redirect } from "next/navigation";
import { LoginForm } from "../../features/auth/login-form";
import { readSession } from "../../features/auth/session";
import { SessionError } from "../../features/auth/session-error";
import { Badge } from "../../shared/ui";
import styles from "./page.module.css";

export const metadata = { title: "Вход в Fitlix" };

export default async function Login() {
  const session = await readSession();
  if (session === "unavailable") return <SessionError />;
  if (session) redirect("/app");

  return (
    <main className={styles.page}>
      <aside className={styles.about}>
        <span className={styles.brand}>Fitlix</span>
        <div className={styles.example}>
          <h2>Дневник тренировок</h2>
          <p>
            Записывайте подходы, следите за регулярностью и сравнивайте результаты с прошлой
            тренировкой.
          </p>
          <div className={styles.card}>
            <div className={styles.meta}>
              <span>ЖИМ ШТАНГИ ЛЁЖА</span>18 ДЕК
            </div>
            <div>
              <strong>70 кг × 12</strong>
              <Badge tone="success">+2 повтора</Badge>
            </div>
            <div>
              15 декабря<span>70 кг × 10</span>
            </div>
          </div>
        </div>
        <span className={styles.footer}>{"FITLIX     /     СИЛОВЫЕ И КАРДИО"}</span>
      </aside>
      <div className={styles.entry}>
        <LoginForm />
      </div>
    </main>
  );
}
