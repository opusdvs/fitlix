import { SessionPage } from "../../../features/auth/session-sync";
import { requireSession } from "../../../features/auth/session";
import { MonthOverview } from "../date-grid";
import { calendar } from "../sections";

export const metadata = { title: `${calendar.title} — Fitlix` };

export default async function Calendar() {
  const { sessionKey, csrfToken } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <MonthOverview csrfToken={csrfToken} />
    </SessionPage>
  );
}
