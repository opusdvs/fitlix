import { SkeletonCard } from "../../../../shared/ui";
import { CompletedHeader } from "./completed-header";

export default function CompletedLoading() {
  return (
    <>
      <CompletedHeader />
      <div role="status" aria-label="Загрузка тренировки" aria-busy="true">
        <SkeletonCard rows={4} />
      </div>
    </>
  );
}
