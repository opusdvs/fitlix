import { SkeletonCard } from "../../../shared/ui";
import styles from "../date-grid.module.css";
import { weekdays } from "../dates";
import layout from "../layout.module.css";

export default function CalendarLoading() {
  return (
    <div role="status" aria-label="Загрузка календаря" aria-busy="true" className={layout.loading}>
      <div className={styles.month} aria-hidden="true">
        <div className={styles.navigation}>
          <span className={styles.placeholder} />
          <span className={styles.placeholder} />
          <span className={styles.placeholder} />
        </div>
        <div className={styles.days}>
          {weekdays.map((name) => (
            <span key={name}>{name}</span>
          ))}
          {Array.from({ length: 35 }, (_, index) => (
            <div className={styles.placeholder} key={index} />
          ))}
        </div>
        <div className={styles.total}>
          <span>За месяц</span>
          <span className={styles.placeholder} />
        </div>
      </div>
      <SkeletonCard />
    </div>
  );
}
