import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";
import styles from "./ui.module.css";

function classes(base: string, extra?: string) {
  return extra ? `${base} ${extra}` : base;
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "highlight";
};

export function Button({ variant = "primary", type = "button", className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={classes(styles.button, className)}
      data-variant={variant}
    />
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & Pick<ButtonProps, "variant">;

export function ButtonLink({ variant = "primary", className, ...props }: ButtonLinkProps) {
  return <Link {...props} className={classes(styles.button, className)} data-variant={variant} />;
}

type BadgeProps = ComponentProps<"span"> & {
  tone?: "neutral" | "success" | "error";
};

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return <span {...props} className={classes(styles.badge, className)} data-tone={tone} />;
}

type InputProps = Omit<ComponentProps<"input">, "type" | "children">;

type FieldProps = InputProps & {
  label?: string;
  error?: string;
};

type TextFieldProps = FieldProps & {
  type?: "text" | "email" | "search" | "tel" | "url" | "password";
};

type NumberFieldProps = Omit<FieldProps, "inputMode"> & {
  inputMode?: "numeric" | "decimal";
  done?: boolean;
};

function Field({ label, error, className, id, ...props }: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const description = props["aria-describedby"];

  return (
    <div className={classes(styles.field, className)}>
      {label && <label htmlFor={inputId}>{label}</label>}
      <input
        {...props}
        id={inputId}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={error ? [description, errorId].filter(Boolean).join(" ") : description}
      />
      {error && (
        <span className={styles.error} id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}

export function TextField({ type = "text", ...props }: TextFieldProps) {
  return <Field {...props} type={type} />;
}

export function NumberField({ inputMode = "decimal", done = false, ...props }: NumberFieldProps) {
  // Сохраняем запятую и незавершённый ввод до обработки значения в форме.
  return (
    <Field
      pattern={inputMode === "numeric" ? "[0-9]+" : "-?[0-9]+([.,][0-9]+)?"}
      {...props}
      type="text"
      inputMode={inputMode}
      data-number
      data-done={done}
    />
  );
}

export function Checkbox({ className, ...props }: InputProps) {
  return <input {...props} type="checkbox" className={classes(styles.checkbox, className)} />;
}

type DayCellProps = {
  "aria-label": string;
  today?: boolean;
  future?: boolean;
  selected?: boolean;
  marked?: boolean;
  planned?: boolean;
} & (
  | (Omit<ComponentProps<"button">, "type"> & { dateTime?: never })
  | (ComponentProps<"time"> & { dateTime: string })
);

export function DayCell({
  today = false,
  future = false,
  selected = false,
  marked = false,
  planned = false,
  className,
  ...props
}: DayCellProps) {
  if (props.dateTime !== undefined) {
    return (
      <time
        {...props}
        className={classes(styles.day, className)}
        aria-current={today ? "date" : undefined}
        data-future={future}
        data-selected={selected}
        data-marked={marked}
        data-planned={planned}
      />
    );
  }

  return (
    <button
      {...props}
      type="button"
      className={classes(styles.day, className)}
      aria-current={today ? "date" : undefined}
      aria-pressed={selected}
      data-future={future}
      data-marked={marked}
      data-planned={planned}
    />
  );
}

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
  eyebrow?: string;
  variant?: "default" | "hero";
};

export function EmptyState({
  title,
  description,
  action,
  eyebrow,
  variant = "default",
}: EmptyStateProps) {
  return (
    <section className={styles.state} data-variant={variant}>
      {eyebrow && <span>{eyebrow}</span>}
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </section>
  );
}

export function ErrorState({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <section className={styles.state} role="alert">
      <Badge tone="error">Ошибка</Badge>
      <h2>{title}</h2>
      <p>Проверьте подключение к интернету и попробуйте ещё раз.</p>
      <Button variant="secondary" onClick={onRetry}>
        Повторить
      </Button>
    </section>
  );
}

export function SkeletonCard({ rows = 2 }: { rows?: number }) {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} />
      ))}
    </div>
  );
}
