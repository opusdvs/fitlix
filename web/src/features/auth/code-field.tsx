import { useId, useState, type Ref } from "react";
import styles from "./login.module.css";

type CodeFieldProps = {
  ref: Ref<HTMLInputElement>;
  code: string;
  onChange: (digits: string) => void;
  pending: boolean;
  error?: string;
};

export function CodeField({ ref, code, onChange, pending, error }: CodeFieldProps) {
  const id = useId();
  const errorId = id + "-error";
  const [cursor, setCursor] = useState(0);

  function changeCode(value: string) {
    const digits = value.replace(/[^0-9]/g, "").slice(0, 6);
    setCursor(digits.length);
    onChange(digits);
  }

  return (
    <div className={styles.code}>
      <label htmlFor={id}>Одноразовый код</label>
      <div className={styles.digits}>
        <input
          ref={ref}
          id={id}
          name="code"
          type="text"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
          autoFocus
          required
          readOnly={pending}
          value={code}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => changeCode(event.target.value)}
          onSelect={(event) => setCursor(event.currentTarget.selectionStart ?? code.length)}
          onClick={(event) => {
            const field = event.currentTarget;
            const bounds = field.getBoundingClientRect();
            const index = Math.floor(((event.clientX - bounds.left) * 6) / bounds.width);
            field.setSelectionRange(index, index + 1);
          }}
          onPaste={(event) => {
            const text = event.clipboardData.getData("text");
            if (text.replace(/[^0-9]/g, "").length === 6) {
              event.preventDefault();
              if (!pending) changeCode(text);
            }
          }}
        />
        {Array.from({ length: 6 }, (_, index) => (
          <span
            key={index}
            aria-hidden="true"
            data-active={index === Math.min(cursor, code.length, 5)}
          >
            {code[index] ?? "·"}
          </span>
        ))}
      </div>
      {error && (
        <span id={errorId} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
