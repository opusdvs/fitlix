import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../shared/ui";
import { logout } from "../auth/api";
import { useWorkout } from "../workouts/workout";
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
  const cancel = useRef<HTMLButtonElement>(null);
  const { endSession, checkSession } = useSession();
  const { hasPendingDraft, returnToWorkout, discardDrafts } = useWorkout();
  const [mode, setMode] = useState<"regular" | "draft" | null>(null);
  const withDraft = mode === "draft";
  const [status, setStatus] = useState<"idle" | "pending" | "forbidden" | "unavailable">("idle");
  const pending = status === "pending";

  useLayoutEffect(() => {
    if (!mode) return;
    if (dialog.current?.open) cancel.current?.focus();
    else dialog.current?.showModal();
  }, [mode]);

  function logoutLabel() {
    if (pending) return "Выходим…";
    if (status === "unavailable") return "Повторить выход";
    return withDraft ? "Выйти без сохранения" : "Выйти";
  }

  async function confirmLogout() {
    if (disabled || pending) return;
    // A different tab may have started editing while the dialog was open.
    if (!withDraft && hasPendingDraft()) {
      setMode("draft");
      setStatus("idle");
      return;
    }
    setStatus("pending");
    const error = await logout(csrfToken);
    if (error === "forbidden") checkSession();
    if (error) setStatus(error);
    else {
      discardDrafts();
      endSession();
    }
  }

  return (
    <section className={styles.card}>
      <h2>Управление аккаунтом</h2>
      <p>На других устройствах вы останетесь в аккаунте.</p>
      <Button
        variant="secondary"
        disabled={disabled || pending}
        aria-haspopup="dialog"
        onClick={() => setMode(hasPendingDraft() ? "draft" : "regular")}
      >
        Выйти из аккаунта
      </Button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        data-draft={withDraft}
        aria-labelledby="logout-title"
        aria-describedby="logout-warning"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          setMode(null);
          setStatus("idle");
        }}
      >
        <h2 id="logout-title">Выйти из аккаунта?</h2>
        <p id="logout-warning">
          {withDraft
            ? "Есть несохранённые изменения тренировки. Если выйти сейчас, правки на этом устройстве будут потеряны."
            : "Вы выйдете из аккаунта во всех вкладках этого браузера. Несохранённые изменения и черновики тренировок этого аккаунта будут удалены с устройства."}
        </p>
        {status === "forbidden" && (
          <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
        )}
        {status === "unavailable" && (
          <p role="alert">Не удалось выйти. Проверьте подключение и попробуйте ещё раз.</p>
        )}
        <div className={styles.actions}>
          <Button
            ref={cancel}
            variant={withDraft ? "primary" : "secondary"}
            disabled={pending}
            onClick={() => {
              dialog.current?.close();
              if (withDraft) returnToWorkout();
            }}
          >
            {withDraft ? "Вернуться к тренировке" : "Отмена"}
          </Button>
          <Button
            variant={withDraft ? "secondary" : "primary"}
            disabled={pending || disabled}
            onClick={confirmLogout}
          >
            {logoutLabel()}
          </Button>
        </div>
      </dialog>
      <DeleteAccount email={email} csrfToken={csrfToken} disabled={disabled || pending} />
    </section>
  );
}
