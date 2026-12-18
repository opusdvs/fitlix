import { checkHealth } from "../shared/api/health";
import { ServiceStatus } from "./service-status";

export default async function Home() {
  const health = await checkHealth(process.env.API_ORIGIN);
  return (
    <main>
      <header>
        <span className="brand">Fitlix</span>
        {process.env.NODE_ENV === "development" && <span>Окружение разработки</span>}
      </header>
      <ServiceStatus initial={health} />
    </main>
  );
}
