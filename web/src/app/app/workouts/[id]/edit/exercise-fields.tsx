import { useId, useLayoutEffect, useRef, useState } from "react";
import { MetricInput } from "../../../../../features/workouts/metric-input";
import { validResults, type ResultDraft } from "../../../../../features/workouts/summary-edit";
import { Button } from "../../../../../shared/ui";
import styles from "./edit.module.css";

type Props = {
  label: string;
  bodyweight: boolean;
  result: ResultDraft;
  locked: boolean;
  change: (value: ResultDraft) => void;
};

export function ExerciseFields({ label, bodyweight, result, locked, change }: Props) {
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (open) section.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const fields = useId();
  const hint = useId();
  return (
    <section ref={section} aria-label={label}>
      <div className={styles.row}>
        <h2>{label}</h2>
        <Button
          variant="secondary"
          aria-label={`${open ? "Свернуть" : "Изменить"} результаты упражнения «${label}»`}
          aria-expanded={open}
          aria-controls={fields}
          onClick={() => setOpen(!open)}
        >
          {open ? "Свернуть" : "Изменить"}
        </Button>
      </div>
      {!open && !validResults([result]) && (
        <p role="alert" className={styles.invalid}>
          Проверьте результаты упражнения.
        </p>
      )}
      <div id={fields} hidden={!open}>
        {"cardio" in result ? (
          <div className={styles.cardio}>
            {(["durationMinutes", "distanceMeters"] as const).map((field) => (
              <MetricInput
                key={field}
                field={field}
                label={label}
                value={result.cardio[field]}
                locked={locked}
                required={field === "durationMinutes"}
                change={(value) =>
                  change({ ...result, cardio: { ...result.cardio, [field]: value } })
                }
              />
            ))}
          </div>
        ) : (
          <div className={styles.sets}>
            {bodyweight && (
              <p id={hint} className={styles.hint}>
                Укажите только дополнительный вес.
              </p>
            )}
            <div className={styles.heading} aria-hidden="true">
              <span>№</span>
              <span>{bodyweight ? "+ кг" : "Вес, кг"}</span>
              <span>Повторы</span>
            </div>
            {result.sets.map((set) => (
              <div className={styles.set} key={set.number}>
                <span>{set.number}</span>
                {(["weightGrams", "reps"] as const).map((field) => (
                  <MetricInput
                    key={field}
                    field={field}
                    label={`${label}, подход ${set.number}`}
                    value={set[field]}
                    locked={locked}
                    required={field === "reps"}
                    extraWeightHintId={field === "weightGrams" && bodyweight ? hint : undefined}
                    change={(value) =>
                      change({
                        ...result,
                        sets: result.sets.map((other) =>
                          other.number === set.number ? { ...other, [field]: value } : other,
                        ),
                      })
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
