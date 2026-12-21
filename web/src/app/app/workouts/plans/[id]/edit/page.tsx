import { notFound } from "next/navigation";
import { fetchWithSession, requireSession } from "../../../../../../features/auth/session";
import { SessionPage } from "../../../../../../features/auth/session-sync";
import { isPlan, isMissing, planPath } from "../../../../../../features/workouts/plans";
import { editPlan } from "../../../../sections";
import { PlanEditor } from "../../plan-editor";

export const metadata = { title: `${editPlan.title} — Fitlix` };

export default async function EditPlan({ params }: { params: Promise<{ id: string }> }) {
  const { sessionKey, csrfToken, name, email } = await requireSession();
  const { id } = await params;
  if (!/^[1-9][0-9]*$/.test(id)) notFound();
  const response = await fetchWithSession(planPath, id);
  const plan: unknown = await response.json();
  if ((response.status === 404 && isMissing(plan)) || response.status === 400) notFound();
  if (response.status !== 200 || !isPlan(plan) || plan.id !== id)
    throw new Error("Plan unavailable");
  return (
    <SessionPage sessionKey={sessionKey}>
      <PlanEditor
        key={plan.id + "-" + plan.version}
        plan={plan}
        csrfToken={csrfToken}
        user={{ name, email }}
      />
    </SessionPage>
  );
}
