import { SessionPage } from "../../../../features/auth/session-sync";
import { requireSession } from "../../../../features/auth/session";
import { ButtonLink, EmptyState } from "../../../../shared/ui";
import { exercises, workout } from "../../sections";

export const metadata = { title: `${workout.title} — Fitlix` };

export default async function NewWorkout() {
  const { sessionKey } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <EmptyState
        title="Пока нет упражнений"
        description="Здесь появятся упражнения и подходы этой тренировки."
        action={<ButtonLink href={exercises.href}>Открыть каталог</ButtonLink>}
      />
    </SessionPage>
  );
}
