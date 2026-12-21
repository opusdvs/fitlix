import { notFound } from "next/navigation";
import { requireSession } from "../../../../../features/auth/session";
import { SessionPage } from "../../../../../features/auth/session-sync";
import { fetchWorkoutSummary } from "../../../../../features/workouts/fetch-summary";
import { editCompleted } from "../../../sections";
import { SummaryEditor } from "./summary-editor";

export const metadata = { title: `${editCompleted.title} — Fitlix` };

export default async function EditCompletedPage({ params }: { params: Promise<{ id: string }> }) {
  const { sessionKey, csrfToken } = await requireSession();
  const { id } = await params;
  const summary = await fetchWorkoutSummary(id);
  if (!summary) notFound();

  return (
    <SessionPage sessionKey={sessionKey}>
      <SummaryEditor key={id + "-" + summary.version} summary={summary} csrfToken={csrfToken} />
    </SessionPage>
  );
}
