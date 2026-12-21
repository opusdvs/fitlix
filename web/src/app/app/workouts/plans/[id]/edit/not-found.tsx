import { ButtonLink, EmptyState } from "../../../../../../shared/ui";
import { calendar } from "../../../../sections";

export default function PlanNotFound() {
  return (
    <EmptyState
      title="План недоступен"
      description="В вашем дневнике нет такого плана."
      action={<ButtonLink href={calendar.href}>Открыть календарь</ButtonLink>}
    />
  );
}
