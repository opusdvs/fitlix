import { SkeletonCard } from "../../shared/ui";
import styles from "./layout.module.css";

export default function Loading() {
  return (
    <div role="status" aria-label="Загрузка" aria-busy="true" className={styles.loading}>
      <SkeletonCard />
      <SkeletonCard rows={3} />
    </div>
  );
}
