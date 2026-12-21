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

type TextFieldProps = FieldProps &
  (
    | { type?: "text" | "email" | "search" | "tel" | "url" | "password" }
    | { type: "date"; dateLabel: string }
  );

type NumberFieldProps = Omit<FieldProps, "inputMode"> & {
  inputMode?: "numeric" | "decimal";
  done?: boolean;
};

type TextAreaProps = Omit<ComponentProps<"textarea">, "children"> & {
  label: string;
  error?: string;
};

function Field({
  label,
  error,
  className,
  id,
  ...props
}:
  | TextFieldProps
  | (Pick<TextAreaProps, "label" | "error" | "className" | "id"> & {
      area: ComponentProps<"textarea">;
    })) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const field = "area" in props ? props.area : props;
  const description = field["aria-describedby"];

  const attributes = {
    id: inputId,
    "aria-invalid": error ? (true as const) : field["aria-invalid"],
    "aria-describedby": error ? [description, errorId].filter(Boolean).join(" ") : description,
  };
  let control;
  if ("area" in props) {
    control = <textarea {...props.area} {...attributes} />;
  } else if (props.type === "date") {
    const { dateLabel, ...input } = props;
    control = (
      <div className={styles.date}>
        <input {...input} {...attributes} />
        {dateLabel && <span aria-hidden="true">{dateLabel}</span>}
      </div>
    );
  } else {
    control = <input {...props} {...attributes} />;
  }
  return (
    <div className={classes(styles.field, className)}>
      {label && <label htmlFor={inputId}>{label}</label>}
      {control}
      {error && (
        <span className={styles.error} id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}

export function TextField(props: TextFieldProps) {
  return <Field type="text" {...props} />;
}

export function TextArea({ label, error, id, className, ...area }: TextAreaProps) {
  return <Field label={label} error={error} id={id} className={className} area={area} />;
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
  className?: string;
  title: string;
  description: string;
  action?: ReactNode;
  eyebrow?: string;
  variant?: "default" | "hero";
};

export function EmptyState({
  className,
  title,
  description,
  action,
  eyebrow,
  variant = "default",
}: EmptyStateProps) {
  return (
    <section className={classes(styles.state, className)} data-variant={variant}>
      {eyebrow && <span>{eyebrow}</span>}
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </section>
  );
}

type ErrorStateProps = {
  className?: string;
  title: string;
  description?: string;
  onRetry: () => void;
};

export function ErrorState({
  className,
  title,
  description = "Проверьте подключение к интернету и попробуйте ещё раз.",
  onRetry,
}: ErrorStateProps) {
  return (
    <section className={classes(styles.state, className)} role="alert">
      <Badge tone="error">Ошибка</Badge>
      <h2>{title}</h2>
      <p>{description}</p>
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

export function PencilIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 16 16.5 3.5a2.83 2.83 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14M12 5v14" />
    </svg>
  );
}
