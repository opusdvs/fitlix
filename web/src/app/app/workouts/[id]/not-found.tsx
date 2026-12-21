import { EmptyState } from "../../../../shared/ui";
import { CompletedHeader } from "./completed-header";

export default function CompletedNotFound() {
  return (
    <>
      <CompletedHeader />
      <EmptyState
        title="Тренировка недоступна"
        description="В вашем дневнике нет такой завершённой тренировки."
      />
    </>
  );
}
