"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "../../shared/ui";
import styles from "./workout-dialog.module.css";

type Props = {
  title: string;
  descriptionId: string;
  locked: boolean;
  close: () => void;
  closeLabel?: string;
  wide?: boolean;
  onContinue?: () => void;
  children: ReactNode;
};

export function WorkoutDialog({
  title,
  descriptionId,
  locked,
  close,
  wide,
  closeLabel = "Продолжить запись",
  onContinue,
  children,
}: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    dialog.current?.showModal();
    heading.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      data-wide={wide}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClose={close}
      onCancel={(event) => {
        if (locked) event.preventDefault();
        else onContinue?.();
      }}
    >
      <h2 id={titleId} ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
      <Button
        className={styles.secondary}
        variant="secondary"
        disabled={locked}
        onClick={(event) => {
          // A second click on the trigger can land here as the dialog opens.
          if (event.detail > 1) return;
          onContinue?.();
          dialog.current?.close();
        }}
      >
        {closeLabel}
      </Button>
    </dialog>
  );
}
