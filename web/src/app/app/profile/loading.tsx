import { SkeletonCard } from "../../../shared/ui";
import styles from "../layout.module.css";

export default function ProfileLoading() {
  return (
    <div
      role="status"
      aria-label="Загрузка профиля"
      aria-busy="true"
      className={styles.profileLoading}
    >
      <SkeletonCard rows={3} />
      <SkeletonCard rows={2} />
    </div>
  );
}
