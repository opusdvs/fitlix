import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Button, ButtonLink, Checkbox, DayCell, EmptyState, NumberField, TextField } from ".";

it("only submits a form when the button opts in", () => {
  expect(renderToStaticMarkup(<Button>Повторить</Button>)).toContain('type="button"');
  expect(renderToStaticMarkup(<Button type="submit">Сохранить</Button>)).toContain('type="submit"');
});

it("links the label, hint and validation error to the same input", () => {
  const html = renderToStaticMarkup(
    <TextField id="code" label="Код из письма" aria-describedby="hint" error="Неверный код" />,
  );

  expect(html).toContain('for="code"');
  expect(html).toContain('id="code"');
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('aria-describedby="hint code-error"');
  expect(html).toContain('id="code-error">Неверный код');
});

it("keeps a decimal comma in the initial value and lets the form select the keyboard", () => {
  const weight = renderToStaticMarkup(<NumberField label="Вес" defaultValue="62,5" />);
  const reps = renderToStaticMarkup(<NumberField label="Повторы" inputMode="numeric" />);

  expect(weight).toContain('inputMode="decimal"');
  expect(weight).toContain('value="62,5"');
  expect(reps).toContain('inputMode="numeric"');
});

it("renders a native checkbox with its initial state", () => {
  const html = renderToStaticMarkup(<Checkbox aria-label="Готово" defaultChecked />);

  expect(html).toContain('type="checkbox"');
  expect(html).toContain('checked=""');
});

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])("keeps both markers on selected today (completed %s, planned %s)", (marked, planned) => {
  const html = renderToStaticMarkup(
    <DayCell aria-label="18 декабря" today marked={marked} planned={planned} selected>
      18
    </DayCell>,
  );

  expect(html).toContain('type="button"');
  expect(html).toContain('aria-current="date"');
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain(`data-marked="${marked}"`);
  expect(html).toContain(`data-planned="${planned}"`);
});

it("renders a non-interactive calendar date without a button", () => {
  const html = renderToStaticMarkup(
    <DayCell dateTime="2026-12-18" today selected aria-label="18 декабря, пятница">
      18
    </DayCell>,
  );
  expect(html).toContain("<time");
  expect(html).toContain('aria-current="date"');
  expect(html).not.toContain("button");
  expect(html).not.toContain("aria-pressed");
});

it("renders the optional empty state action as a real link", () => {
  const html = renderToStaticMarkup(
    <EmptyState
      title="Нет записей"
      description="Здесь появятся записи."
      action={<ButtonLink href="/app">На главную</ButtonLink>}
    />,
  );
  expect(html).toContain("<h2>Нет записей</h2>");
  expect(html).toContain('href="/app"');
  expect(html).toContain("На главную</a>");
});
