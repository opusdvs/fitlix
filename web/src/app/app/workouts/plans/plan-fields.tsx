import type { ReactNode } from "react";
import { TextArea, TextField } from "../../../../shared/ui";

type Fields = { name: string; notes: string };
type Props = {
  details: Fields;
  errors: Partial<Fields>;
  edit: (field: keyof Fields, value: string) => void;
  children: ReactNode;
};

export function PlanFields({ details, errors, edit, children }: Props) {
  return (
    <>
      <TextField
        label="Название тренировки"
        placeholder="Например, грудь и кардио"
        value={details.name}
        onChange={(event) => edit("name", event.target.value)}
        error={errors.name}
      />
      {children}
      <TextArea
        label="Заметки"
        placeholder="По желанию"
        rows={1}
        value={details.notes}
        onChange={(event) => edit("notes", event.target.value)}
        error={errors.notes}
      />
    </>
  );
}
