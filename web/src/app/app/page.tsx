import { SessionPage } from "../../features/auth/session-sync";
import { requireSession } from "../../features/auth/session";
import { DiaryOverview } from "./diary-overview";
import { home } from "./sections";

export const metadata = { title: `${home.title} — Fitlix` };

export default async function Diary() {
  const { sessionKey } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <DiaryOverview />
    </SessionPage>
  );
}
