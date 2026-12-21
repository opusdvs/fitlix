import type { ReactNode } from "react";
import { ButtonLink } from "../../../../../shared/ui";
import { exercises } from "../../../sections";
import styles from "./history.module.css";

export function HistoryActions({ children }: { children?: ReactNode }) {
  return (
    <div className={styles.actions}>
      {children}
      <ButtonLink variant="secondary" className={styles.back} href={exercises.href}>
        Назад к упражнениям
      </ButtonLink>
    </div>
  );
}
