import { useRef, useState } from "react";
import { Button } from "../../shared/ui";
import { logout } from "../auth/api";
import { useSession } from "../auth/session-sync";
import { DeleteAccount } from "./delete-account";
import styles from "./profile.module.css";

export function AccountCard({
  email,
  csrfToken,
  disabled,
}: {
  email: string;
  csrfToken: string;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { endSession, checkSession } = useSession();
  const [status, setStatus] = useState<"idle" | "pending" | "forbidden" | "unavailable">("idle");
  const pending = status === "pending";

  async function confirmLogout() {
    if (disabled || pending) return;
    setStatus("pending");
    const error = await logout(csrfToken);
    if (error === "forbidden") checkSession();
    if (error) setStatus(error);
    else endSession();
  }

  return (
    <section className={styles.card}>
      <h2>Управление аккаунтом</h2>
      <p>На других устройствах вы останетесь в аккаунте.</p>
      <Button
        variant="secondary"
        disabled={disabled || pending}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        Выйти из аккаунта
      </Button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="logout-title"
        aria-describedby="logout-warning"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => setStatus("idle")}
      >
        <h2 id="logout-title">Выйти из аккаунта?</h2>
        <p id="logout-warning">
          Вы выйдете из аккаунта во всех вкладках этого браузера. Несохранённые изменения будут
          потеряны.
        </p>
        {status === "forbidden" && (
          <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
        )}
        {status === "unavailable" && (
          <p role="alert">Не удалось выйти. Проверьте подключение и попробуйте ещё раз.</p>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" disabled={pending} onClick={() => dialog.current?.close()}>
            Отмена
          </Button>
          <Button disabled={pending || disabled} onClick={confirmLogout}>
            {pending ? "Выходим…" : status === "unavailable" ? "Повторить выход" : "Выйти"}
          </Button>
        </div>
      </dialog>
      <DeleteAccount email={email} csrfToken={csrfToken} disabled={disabled || pending} />
    </section>
  );
}
