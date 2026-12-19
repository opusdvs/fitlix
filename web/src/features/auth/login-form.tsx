"use client";

import Link from "next/link";
import { useRef, useState, type SubmitEvent } from "react";
import { Button, TextField } from "../../shared/ui";
import { CodeField } from "./code-field";
import { AccountDeletedNotice } from "./account-deleted-notice";
import { submit } from "./api";
import { notifyLogin } from "./session-sync";
import styles from "./login.module.css";
import { useCodeCooldown } from "./use-code-cooldown";

type Notice =
  "resent" | "send_failed" | "verify_failed" | "invalid_request" | "invalid_code" | "rate_limited";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [checking, setChecking] = useState(false);
  const [code, setCode] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [action, setAction] = useState<"send" | "verify" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const address = email.trim();
  const { start, countdown, sameEmail } = useCodeCooldown(address);
  const pending = action !== null;
  const canSend = !pending && address.length > 0 && !countdown;
  const canVerify = !pending && code.length === 6;
  const wrongCode = notice === "invalid_code";
  const sendFailed = notice === "send_failed";

  function sendLabel() {
    if (action === "send") return "Отправляем…";
    if (countdown) return `Отправить ещё раз через ${countdown}`;
    if (checking) return "Отправить код ещё раз";
    return sendFailed ? "Повторить отправку" : "Получить код";
  }

  function changeCode(value: string) {
    setCode(value);
    setNotice(null);
  }

  async function sendCode() {
    if (!canSend) return;
    setAction("send");
    setNotice(null);
    const error = await submit("/api/v1/auth/codes", { email: address });
    setAction(null);
    if (error?.code === "rate_limited") {
      start(error.retryAfter);
      setNotice("rate_limited");
    } else if (error) {
      setNotice(!checking && error.code === "invalid_request" ? "invalid_request" : "send_failed");
    } else {
      start();
      setChecking(true);
      if (checking) {
        changeCode("");
        setNotice("resent");
        input.current?.focus();
      }
    }
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checking) return sendCode();
    if (!canVerify) return;
    setAction("verify");
    setNotice(null);
    const error = await submit("/api/v1/auth/sessions", { email: address, code });
    if (!error) {
      notifyLogin();
      window.location.replace("/app");
      return;
    }
    setAction(null);
    if (error.code === "invalid_code") {
      setNotice("invalid_code");
      input.current?.focus();
      input.current?.select();
    } else {
      setNotice("verify_failed");
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} aria-busy={pending}>
      <h1>{checking ? "Проверьте почту" : "Вход в Fitlix"}</h1>
      {checking ? (
        <>
          <p role="status">
            {notice === "resent"
              ? `Новый код отправлен на ${address}.`
              : `Введите код из письма для ${address}.`}
          </p>
          <CodeField
            ref={input}
            code={code}
            pending={pending}
            onChange={changeCode}
            error={wrongCode ? "Неверный код. Попробуйте ещё раз." : undefined}
          />
        </>
      ) : (
        <>
          <AccountDeletedNotice />
          <p>Отправим на почту одноразовый код. При первом входе создадим аккаунт.</p>
          <TextField
            label="Электронная почта"
            placeholder="name@example.com"
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            autoCapitalize="none"
            readOnly={pending}
            value={email}
            error={notice === "invalid_request" ? "Проверьте адрес электронной почты." : undefined}
            onChange={(event) => {
              setEmail(event.target.value);
              setNotice(null);
            }}
          />
        </>
      )}
      {(sendFailed || notice === "verify_failed") && (
        <div className={styles.error} role="alert">
          <strong>{sendFailed ? "Не удалось отправить код" : "Не удалось проверить код"}</strong>
          {checking && sendFailed
            ? "Можно ввести код из предыдущего письма или повторить отправку."
            : "Проверьте соединение и попробуйте ещё раз."}
        </div>
      )}
      {notice === "rate_limited" && countdown && (
        <div className={styles.error} role="alert">
          Слишком много запросов. Если письмо уже пришло, введите код из него.
        </div>
      )}
      {checking ? (
        <>
          <Button type="submit" disabled={!canVerify} aria-live="polite">
            {action === "verify" ? "Проверяем…" : "Войти"}
          </Button>
          <Button variant="secondary" disabled={!canSend} onClick={sendCode}>
            {sendLabel()}
          </Button>
          <button
            type="button"
            className={styles.back}
            disabled={pending}
            onClick={() => {
              setChecking(false);
              changeCode("");
            }}
          >
            Изменить почту
          </button>
        </>
      ) : (
        <>
          <Button type="submit" disabled={!canSend}>
            {sendLabel()}
          </Button>
          {sameEmail && (
            <Button variant="secondary" disabled={pending} onClick={() => setChecking(true)}>
              Ввести полученный код
            </Button>
          )}
          <Link className={styles.back} href="/">
            Назад
          </Link>
        </>
      )}
    </form>
  );
}
