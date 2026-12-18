"use client";

import { useState } from "react";
import { checkHealth, type Health } from "../shared/api/health";

const titles = {
  ok: "Все сервисы доступны",
  unavailable: "Нет связи с базой данных",
  unreachable: "Нет связи с API",
};

function Service({ name, ready }: { name: string; ready: boolean | null }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd className={ready === null ? "unknown" : ready ? "ready" : "failed"}>
        {ready === null ? "Нет данных" : ready ? "Доступен" : "Недоступен"}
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
    <section aria-label="Состояние сервисов">
      <div role="status" aria-busy={checking}>
        <svg
          className={health === "ok" ? "pulse" : "pulse failed"}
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
      <button type="button" onClick={refresh} disabled={checking}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M20 6v5h-5m5 0a8 8 0 1 0-2 6" />
        </svg>
        {checking ? "Проверяем…" : "Проверить ещё раз"}
      </button>
    </section>
  );
}
