import { useEffect, useRef } from "react";
import styles from "./login.module.css";

const key = "fitlix.account-deleted";

export function rememberDeletion() {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // Storage restrictions must not prevent leaving the diary.
  }
}

export function AccountDeletedNotice() {
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    try {
      if (notice.current && sessionStorage.getItem(key) === "1") {
        sessionStorage.removeItem(key);
        notice.current.hidden = false;
      }
    } catch {
      // The confirmation is optional when storage is disabled.
    }
  }, []);
  return (
    <p ref={notice} className={styles.deleted} role="status" hidden>
      Аккаунт удалён
    </p>
  );
}
