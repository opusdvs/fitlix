export type Metric = "weightGrams" | "reps" | "durationMinutes" | "distanceMeters";
// Strings only represent invalid or incomplete input and stay in the local draft.
export type MetricDraft = number | string | null;

export function decimal(field: Metric) {
  return field === "weightGrams" || field === "distanceMeters";
}

export function validMetric(field: Metric, value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= (field === "weightGrams" ? 0 : 1) &&
      value <= 2147483647)
  );
}

export function parseValue(field: Metric, raw: string): MetricDraft {
  if (!raw) return null;
  let value: number;
  if (decimal(field)) {
    const parts = /^(\d+)(?:[.,](\d{1,3}))?$/.exec(raw);
    if (!parts) return raw;
    value = Number(parts[1]) * 1000 + Number((parts[2] ?? "").padEnd(3, "0"));
  } else {
    if (!/^\d+$/.test(raw)) return raw;
    value = Number(raw);
  }
  return validMetric(field, value) ? value : raw;
}

export function displayValue(field: Metric, value: MetricDraft): string {
  if (value === null) return "";
  if (typeof value === "string" || !decimal(field)) return String(value);
  return String(value / 1000).replace(".", ",");
}
