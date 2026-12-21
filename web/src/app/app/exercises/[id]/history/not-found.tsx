import { EmptyState } from "../../../../../shared/ui";
import { HistoryActions } from "./history-actions";

export default function HistoryNotFound() {
  return (
    <>
      <EmptyState
        title="Упражнение недоступно"
        description="В вашем дневнике нет такого упражнения."
      />
      <HistoryActions />
    </>
  );
}
