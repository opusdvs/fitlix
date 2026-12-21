import { SkeletonCard } from "../../../shared/ui";

export default function ExercisesLoading() {
  return (
    <div role="status" aria-label="Загрузка упражнений" aria-busy="true">
      <SkeletonCard rows={3} />
    </div>
  );
}
