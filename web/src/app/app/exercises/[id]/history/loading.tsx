import { SkeletonCard } from "../../../../../shared/ui";
import { HistoryActions } from "./history-actions";

export default function HistoryLoading() {
  return (
    <>
      <div role="status" aria-label="Загрузка истории упражнения" aria-busy="true">
        <SkeletonCard rows={3} />
      </div>
      <HistoryActions />
    </>
  );
}
