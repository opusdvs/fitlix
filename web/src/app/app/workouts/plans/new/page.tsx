import { redirect } from "next/navigation";
import { fetchWithSession, requireSession } from "../../../../../features/auth/session";
import { SessionPage } from "../../../../../features/auth/session-sync";
import { validDate } from "../../../../../features/workouts/api";
import { isPlanCopy, type PlanCopy } from "../../../../../features/workouts/plans";
import { ButtonLink } from "../../../../../shared/ui";
import { calendar, newPlan } from "../../../sections";
import { PlanForm } from "./plan-form";

export const metadata = { title: `${newPlan.title} — Fitlix` };

export default async function NewPlan({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string | string[];
    copyFrom?: string | string[];
    version?: string | string[];
  }>;
}) {
  const { sessionKey, csrfToken, name, email } = await requireSession();
  const { date, copyFrom, version } = await searchParams;
  if (typeof date !== "string" || !validDate(date)) redirect(calendar.href);
  let source: (PlanCopy & { id: string }) | undefined;
  if (copyFrom !== undefined) {
    if (
      typeof copyFrom !== "string" ||
      !/^[1-9][0-9]*$/.test(copyFrom) ||
      typeof version !== "string"
    )
      redirect(calendar.href);
    const response = await fetchWithSession("/api/v1/workouts/{id}/plan-copy", copyFrom);
    if (response.ok) {
      const data: unknown = await response.json();
      if (!isPlanCopy(data)) throw new Error("Invalid plan copy");
      if (String(data.version) === version) source = { ...data, id: copyFrom };
    } else if (![400, 404, 409].includes(response.status)) throw new Error("Plan copy unavailable");
    if (!source) {
      return (
        <SessionPage sessionKey={sessionKey}>
          <section role="alert">
            <h1>Не удалось создать копию</h1>
            <p>
              {response.status === 409
                ? "Тип упражнения изменился."
                : "Исходная запись изменилась или больше недоступна."}
            </p>
            <ButtonLink href={calendar.href}>Вернуться в календарь</ButtonLink>
          </section>
        </SessionPage>
      );
    }
  }

  return (
    <SessionPage sessionKey={sessionKey}>
      <PlanForm
        key={source ? `${date}-${copyFrom}-${source.version}` : date}
        source={source}
        initialDate={date}
        csrfToken={csrfToken}
        user={{ name, email }}
      />
    </SessionPage>
  );
}
