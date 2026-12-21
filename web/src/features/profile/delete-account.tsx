import { useRef, useState } from "react";
import { Button } from "../../shared/ui";
import { rememberDeletion } from "../auth/account-deleted-notice";
import { CodeField } from "../auth/code-field";
import { useWorkout } from "../workouts/workout";
import { useSession } from "../auth/session-sync";
import { useCodeCooldown } from "../auth/use-code-cooldown";
import { submitDeletion } from "./api";
import styles from "./profile.module.css";

type Status =
  | "idle"
  | "sending"
  | "deleting"
  | "invalid_code"
  | "forbidden"
  | "rate_limited"
  | "send_failed"
  | "delete_failed";

type Props = { email: string; csrfToken: string; disabled: boolean };

export function DeleteAccount({ email, csrfToken, disabled }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { endSession, checkSession } = useSession();
  const { discardDrafts } = useWorkout();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const { start, countdown } = useCodeCooldown(email);
  const pending = status === "sending" || status === "deleting";
  const canSend = !disabled && !pending && !countdown;
  const canDelete = !disabled && !pending && code.length === 6;

  async function sendCode() {
    if (!canSend) return;
    setStatus("sending");
    const error = await submitDeletion(csrfToken, "/api/v1/account/deletion-codes");
    if (error?.code === "unauthorized") return endSession();
    if (error?.code === "forbidden") checkSession();
    if (error?.code === "rate_limited") {
      start(error.retryAfter);
      setChecking(true);
      setStatus("rate_limited");
    } else if (error) {
      setStatus(error.code === "forbidden" ? "forbidden" : "send_failed");
    } else {
      start();
      setChecking(true);
      setCode("");
      setStatus("idle");
      input.current?.focus();
    }
  }

  async function confirmDeletion() {
    if (!canDelete) return;
    setStatus("deleting");
    const error = await submitDeletion(csrfToken, "/api/v1/account/deletion", { code });
    if (!error) {
      discardDrafts();
      rememberDeletion();
      return endSession();
    }
    if (error.code === "unauthorized") return endSession();
    if (error.code === "forbidden") checkSession();
    if (error.code === "invalid_code") {
      setStatus("invalid_code");
      input.current?.focus();
      input.current?.select();
    } else {
      setStatus(error.code === "forbidden" ? "forbidden" : "delete_failed");
    }
  }

  function sendLabel() {
    if (status === "sending") return "Отправляем…";
    if (countdown) return `Отправить ещё раз через ${countdown}`;
    if (status === "send_failed") return "Повторить отправку";
    return checking ? "Отправить код ещё раз" : "Получить код";
  }

  return (
    <div className={styles.deletion}>
      <p>Удаление аккаунта и всех данных нельзя отменить.</p>
      <Button
        className={styles.deleteButton}
        disabled={disabled || pending}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        Удалить аккаунт
      </Button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="delete-title"
        aria-describedby="delete-warning"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          setCode("");
          setStatus("idle");
        }}
      >
        <h2 id="delete-title">Удалить аккаунт?</h2>
        <p id="delete-warning">
          Аккаунт и все данные дневника будут удалены навсегда. Вы выйдете из аккаунта на всех
          устройствах.
        </p>
        {checking ? (
          <>
            <p role="status">Введите код удаления из письма для {email}. Код действует 10 минут.</p>
            <CodeField
              ref={input}
              code={code}
              pending={pending}
              onChange={(value) => {
                setCode(value);
                if (status === "invalid_code" || status === "delete_failed") setStatus("idle");
              }}
              error={
                status === "invalid_code"
                  ? "Код неверен или больше не действует. Проверьте код или запросите новый."
                  : undefined
              }
            />
          </>
        ) : (
          <p>Для подтверждения отправим отдельный код на {email}.</p>
        )}
        {status === "forbidden" && (
          <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
        )}
        {status === "rate_limited" && countdown && (
          <p role="alert">Слишком много запросов. Если код уже пришёл, его можно ввести сейчас.</p>
        )}
        {status === "send_failed" && (
          <p role="alert">Не удалось отправить код. Проверьте подключение и повторите отправку.</p>
        )}
        {status === "delete_failed" && (
          <p role="alert">
            Не удалось подтвердить удаление. Проверьте подключение и попробуйте ещё раз.
          </p>
        )}
        <Button variant="secondary" disabled={!canSend} onClick={sendCode}>
          {sendLabel()}
        </Button>
        {checking && (
          <Button
            className={styles.confirmDeletion}
            disabled={!canDelete}
            onClick={confirmDeletion}
          >
            {status === "deleting" ? "Удаляем…" : "Удалить навсегда"}
          </Button>
        )}
        <Button variant="secondary" disabled={pending} onClick={() => dialog.current?.close()}>
          Отмена
        </Button>
      </dialog>
    </div>
  );
}
