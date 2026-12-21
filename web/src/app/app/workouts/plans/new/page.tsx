import { redirect } from "next/navigation";
import { requireSession } from "../../../../../features/auth/session";
import { SessionPage } from "../../../../../features/auth/session-sync";
import { validDate } from "../../../../../features/workouts/api";
import { calendar, newPlan } from "../../../sections";
import { PlanForm } from "./plan-form";

export const metadata = { title: `${newPlan.title} — Fitlix` };

export default async function NewPlan({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const { sessionKey, csrfToken, name, email } = await requireSession();
  const { date } = await searchParams;
  if (typeof date !== "string" || !validDate(date)) redirect(calendar.href);

  return (
    <SessionPage sessionKey={sessionKey}>
      <PlanForm key={date} initialDate={date} csrfToken={csrfToken} user={{ name, email }} />
    </SessionPage>
  );
}
