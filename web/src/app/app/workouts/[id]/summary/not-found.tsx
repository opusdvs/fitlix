import { ButtonLink, EmptyState } from "../../../../../shared/ui";
import { calendar } from "../../../sections";

export default function SummaryNotFound() {
  return (
    <EmptyState
      title="Итоги недоступны"
      description="В вашем дневнике нет такой завершённой тренировки."
      action={<ButtonLink href={calendar.href}>Открыть календарь</ButtonLink>}
    />
  );
}
