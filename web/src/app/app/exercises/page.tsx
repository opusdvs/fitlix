import { SessionPage } from "../../../features/auth/session-sync";
import { requireSession } from "../../../features/auth/session";
import { ButtonLink, EmptyState } from "../../../shared/ui";
import { exercises, workout } from "../sections";

export const metadata = { title: `${exercises.title} — Fitlix` };

export default async function Exercises() {
  const { sessionKey } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <EmptyState
        title="Каталог пока пуст"
        description="Здесь появятся силовые и кардиоупражнения для ваших тренировок."
        action={
          <ButtonLink href={workout.href} variant="secondary">
            Вернуться к тренировке
          </ButtonLink>
        }
      />
    </SessionPage>
  );
}
