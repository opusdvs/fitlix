"use client";

import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { useSession } from "../auth/session-sync";
import { Button, TextField } from "../../shared/ui";
import { updateProfile, type Profile } from "./api";
import { Avatar } from "./avatar";
import { AccountCard } from "./account-card";
import styles from "./profile.module.css";

type Status = "idle" | "saving" | "saved" | "invalid" | "forbidden" | "unavailable";

export function ProfileForm({ name, email, csrfToken }: Profile & { csrfToken: string }) {
  const router = useRouter();
  const { endSession, checkSession } = useSession();
  const [savedName, setSavedName] = useState(name);
  const [draft, setDraft] = useState(name ?? "");
  const [status, setStatus] = useState<Status>("idle");
  const pending = status === "saving";
  const value = draft.trim() || null;
  const error =
    Array.from(draft).length > 80
      ? "Имя не должно быть длиннее 80 символов."
      : status === "invalid"
        ? "Проверьте имя и удалите управляющие символы."
        : undefined;
  const canSave = !pending && !error && value !== savedName;

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setStatus("saving");
    const result = await updateProfile({ name: value }, csrfToken);
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (typeof result === "string") {
      setStatus(result);
      return;
    }
    setSavedName(result.name);
    setDraft(result.name ?? "");
    setStatus("saved");
    // Refresh the persistent diary layout with the confirmed profile.
    router.refresh();
  }

  return (
    <>
      <form className={styles.card} onSubmit={onSubmit} aria-busy={pending}>
        <h2>
          <Avatar name={savedName} />
          Личные данные
        </h2>
        <TextField
          label="Имя"
          name="name"
          autoComplete="name"
          placeholder="Введите имя"
          value={draft}
          readOnly={pending}
          error={error}
          onChange={(event) => {
            setDraft(event.target.value);
            setStatus("idle");
          }}
        />
        <dl>
          <dt>Электронная почта</dt>
          <dd>{email}</dd>
        </dl>
        {status === "unavailable" && (
          <p role="alert">Не удалось сохранить имя. Проверьте подключение и попробуйте ещё раз.</p>
        )}
        {status === "forbidden" && (
          <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
        )}
        <Button type="submit" variant="secondary" disabled={!canSave}>
          {pending
            ? "Сохраняем…"
            : status === "unavailable"
              ? "Повторить сохранение"
              : "Сохранить изменения"}
        </Button>
        {status === "saved" && <p role="status">Изменения сохранены</p>}
      </form>
      <AccountCard email={email} csrfToken={csrfToken} disabled={pending} />
    </>
  );
}
