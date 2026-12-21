import { useState } from "react";
import { NumberField } from "../../shared/ui";
import { decimal, displayValue, parseValue, type Metric, type MetricDraft } from "./metrics";

const labels = {
  weightGrams: "Вес, кг",
  reps: "Повторения",
  durationMinutes: "Время, мин",
  distanceMeters: "Дистанция, км",
};

const errors = {
  weightGrams: "Вес от 0 кг, до трёх знаков после запятой.",
  reps: "Целое число от 1.",
  durationMinutes: "Целое число от 1.",
  distanceMeters: "От 0,001 км, до трёх знаков после запятой.",
};

export function MetricInput({
  field,
  label,
  extraWeightHintId,
  hintIds,
  value,
  completed = false,
  required = false,
  locked,
  onFocus,
  onBlur,
  change,
}: {
  field: Metric;
  label: string;
  extraWeightHintId?: string;
  hintIds?: string;
  value: MetricDraft;
  completed?: boolean;
  required?: boolean;
  locked: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  change: (value: MetricDraft) => void;
}) {
  // Keep the user's separator, trailing zeroes and caret while the field is active.
  const [input, setInput] = useState<string | null>(null);
  const title = extraWeightHintId ? "Дополнительный вес, кг" : labels[field];
  const cardio = field === "durationMinutes" || field === "distanceMeters";
  const placeholder = cardio
    ? field === "durationMinutes"
      ? "Минуты"
      : "По желанию"
    : extraWeightHintId
      ? "0"
      : "—";
  const error =
    required && value === null
      ? "Заполните поле."
      : typeof value !== "string" || (decimal(field) && input !== null && /^\d+[.,]$/.test(input))
        ? undefined
        : errors[field];
  return (
    <NumberField
      data-field={field}
      label={cardio ? title : undefined}
      aria-label={`${title}, ${label}`}
      aria-describedby={[hintIds, extraWeightHintId].filter(Boolean).join(" ") || undefined}
      inputMode={decimal(field) ? "decimal" : "numeric"}
      value={input ?? displayValue(field, value)}
      done={completed && !error}
      disabled={locked}
      required={required}
      placeholder={hintIds && !cardio && !extraWeightHintId ? undefined : placeholder}
      error={error}
      onFocus={onFocus}
      onChange={(event) => {
        const text = event.target.value;
        setInput(text);
        change(parseValue(field, text));
      }}
      onBlur={() => {
        setInput(null);
        onBlur?.();
      }}
    />
  );
}
