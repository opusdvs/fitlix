import { checkHealth } from "../../shared/api/health";
import { ButtonLink } from "../../shared/ui";
import { ServiceStatus } from "./service-status";
import styles from "./page.module.css";

export default async function Status() {
  const health = await checkHealth(process.env.API_ORIGIN);
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>Fitlix</span>
        {process.env.NODE_ENV === "development" && <span>Окружение разработки</span>}
      </header>
      <ServiceStatus initial={health} />
      <ButtonLink className={styles.diary} href="/app" variant="secondary">
        Открыть дневник
      </ButtonLink>
    </main>
  );
}
