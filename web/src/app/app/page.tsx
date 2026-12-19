import { SessionPage } from "../../features/auth/session-sync";
import { requireSession } from "../../features/auth/session";
import { ButtonLink, EmptyState } from "../../shared/ui";
import { WeekOverview } from "./date-grid";
import { home, workout } from "./sections";

export const metadata = { title: `${home.title} — Fitlix` };

export default async function Diary() {
  const { sessionKey } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <WeekOverview />
      <EmptyState
        variant="hero"
        eyebrow="Первая запись"
        title="Начните тренировку"
        description="Добавьте упражнение и запишите первый подход. Результаты появятся в календаре."
        action={
          <ButtonLink href={workout.href} variant="highlight">
            Начать тренировку
          </ButtonLink>
        }
      />
    </SessionPage>
  );
}
