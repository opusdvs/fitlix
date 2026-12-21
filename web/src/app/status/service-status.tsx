"use client";

import { useState } from "react";
import { checkHealth, type Health } from "../../shared/api/health";
import { Badge, Button } from "../../shared/ui";
import styles from "./page.module.css";

const titles = {
  ok: "Все сервисы доступны",
  unavailable: "Нет связи с базой данных",
  unreachable: "Нет связи с API",
};

function Service({ name, ready }: { name: string; ready: boolean | null }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <Badge tone={ready === null ? "neutral" : ready ? "success" : "error"}>
          {ready === null ? "Нет данных" : ready ? "Доступен" : "Недоступен"}
        </Badge>
      </dd>
    </div>
  );
}

export function ServiceStatus({ initial }: { initial: Health }) {
  const [health, setHealth] = useState(initial);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState("");

  async function refresh() {
    setChecking(true);
    setHealth(await checkHealth());
    setCheckedAt(new Date().toLocaleTimeString("ru-RU"));
    setChecking(false);
  }

  return (
    <section className={styles.status} aria-label="Состояние сервисов">
      <div role="status" aria-busy={checking}>
        <svg
          className={styles.pulse}
          data-failed={health !== "ok"}
          aria-hidden="true"
          viewBox="0 0 32 32"
        >
          <path d="M2 17h7l4-12 6 22 4-13 2 3h5" />
        </svg>
        <h1>{titles[health]}</h1>
        <p>{checkedAt ? `Проверка из браузера · ${checkedAt}` : "Проверено на сервере"}</p>
        <dl>
          <Service name="Next.js" ready />
          <Service name="Go API" ready={health !== "unreachable"} />
          <Service name="PostgreSQL" ready={health === "unreachable" ? null : health === "ok"} />
        </dl>
      </div>
      <Button className={styles.refresh} onClick={refresh} disabled={checking}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M20 6v5h-5m5 0a8 8 0 1 0-2 6" />
        </svg>
        {checking ? "Проверяем…" : "Проверить ещё раз"}
      </Button>
    </section>
  );
}
