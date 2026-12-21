import { expect, it } from "vitest";
import type { ActiveWorkout, WorkoutExercise } from "./api";
import { compareWorkouts } from "./compare-workouts";

const first = { id: "s1", weightGrams: 60000, reps: 12, completed: true };
const second = { ...first, id: "s2", weightGrams: 70000 };
const press: WorkoutExercise = {
  id: "a",
  exercise: {
    id: "1",
    type: "strength",
    name: "Жим штанги лёжа",
    muscleGroup: "chest",
    isPersonal: false,
  },
  sets: [first, second],
};

function workout(...exercises: WorkoutExercise[]): ActiveWorkout {
  return {
    id: "1",
    name: "",
    notes: "",
    status: "active",
    date: "2026-12-18",
    version: 1,
    startedAt: "2026-12-18T10:00:00Z",
    exercises,
  };
}

it("shows only the changed set and keeps the weight beside the differing counts", () => {
  const account = { ...press, sets: [first, { ...second, reps: 10 }] };
  const diff = compareWorkouts(workout(press), workout(account));
  expect(diff.blocks.get("a")).toEqual([
    {
      title: "Жим штанги лёжа, подход 2",
      device: ["70 кг", " × ", "12", " (выполнен)"],
      account: ["70 кг", " × ", "10", " (выполнен)"],
    },
  ]);
});

it("keeps an empty weight distinct from zero and preserves unfinished extra weight and marks", () => {
  const block = { ...press, exercise: { ...press.exercise, isBodyweight: true } };
  const draft = {
    ...block,
    sets: [
      { ...first, weightGrams: 0 },
      { ...second, weightGrams: "2," },
      { ...second, id: "s3", completed: false },
    ],
  };
  const saved = {
    ...block,
    sets: [
      { ...first, weightGrams: null },
      { ...second, weightGrams: 2500 },
      { ...second, id: "s3" },
    ],
  };
  const rows = compareWorkouts(workout(draft), workout(saved)).blocks.get("a")!;
  expect(rows.map((row) => row.device.join(""))).toEqual([
    "+0 кг × 12 (выполнен)",
    "+2, кг × 12 (выполнен)",
    "+70 кг × 12 (не выполнен)",
  ]);
  expect(rows.map((row) => row.account.join(""))).toEqual([
    "— × 12 (выполнен)",
    "+2,5 кг × 12 (выполнен)",
    "+70 кг × 12 (выполнен)",
  ]);
});

it("matches sets by id within each occurrence and skips renumbering after a deletion", () => {
  const b = { ...press, id: "b" };
  const draft = { ...b, sets: [second, { ...first, id: "new", completed: false }] };
  const diff = compareWorkouts(workout(press, draft), workout(press, b));
  expect([...diff.blocks.keys()]).toEqual(["b"]);
  expect(diff.blocks.get("b")).toEqual([
    {
      title: "Жим штанги лёжа (позиция 2), подход 2",
      device: ["60 кг", " × ", "12"],
      account: ["Нет подхода"],
    },
    {
      title: "Жим штанги лёжа (позиция 2), подход 1",
      device: ["Нет подхода"],
      account: ["60 кг", " × ", "12", " (выполнен)"],
    },
  ]);
});

const run: WorkoutExercise = {
  id: "run",
  exercise: { id: "2", type: "cardio", name: "Бег", isPersonal: false },
  sets: [],
  cardio: { durationMinutes: 21, distanceMeters: 3200, completed: true },
};
it("keeps the only available results when a block exists on one side", () => {
  const empty = { ...press, id: "c", sets: [] };
  const diff = compareWorkouts(workout(press, empty), workout(run, press));
  expect([...diff.blocks.keys()]).toEqual(["c"]);
  expect(diff.blocks.get("c")![0].account).toEqual(["Нет упражнения"]);
  expect(diff.blocks.get("c")![0].device.join("")).toContain("Нет подходов");
  expect(diff.accountOnly).toEqual([
    {
      title: "Бег",
      device: ["Нет упражнения"],
      account: ["Позиция 1 · 21 мин, 3,2 км (выполнено)"],
    },
  ]);
});

it("shows changes of order among matching blocks and sets without flagging simple shifts", () => {
  expect(compareWorkouts(workout(press), workout(run, press)).blocks.size).toBe(0);
  const local = { ...press, sets: [second, first] };
  const diff = compareWorkouts(workout(local, run), workout(run, press));
  expect(diff.blocks.get("run")).toEqual([
    { title: "Бег", device: ["Позиция 2"], account: ["Позиция 1"] },
  ]);
  const rows = diff.blocks.get("a")!;
  expect(rows[0]).toEqual({
    title: "Жим штанги лёжа",
    device: ["Позиция 1"],
    account: ["Позиция 2"],
  });
  expect(rows[1].device.join("")).toBe("Подход 1 · 70 кг × 12 (выполнен)");
  expect(rows[1].account.join("")).toBe("Подход 2 · 70 кг × 12 (выполнен)");
});

it("compares cardio metrics and marks, even when only the mark changed", () => {
  const account = {
    ...run,
    cardio: { durationMinutes: 22, distanceMeters: null, completed: false },
  };
  const [row] = compareWorkouts(workout(run), workout(account)).blocks.get("run")!;
  expect(row.device.join("")).toBe("21 мин, 3,2 км (выполнено)");
  expect(row.account.join("")).toBe("22 мин, — км (не выполнено)");
  const marked = { ...run, cardio: { ...account.cardio, completed: true } };
  const marks = compareWorkouts(workout(marked), workout(account)).blocks.get("run")!;
  expect(marks[0].device.join("")).toBe("22 мин (выполнено)");
});

it("compares changed details even with an empty list and ignores server version changes", () => {
  const local = { ...workout(), name: "Утро", notes: "Дома", date: "" };
  expect(compareWorkouts(local, workout()).details).toEqual([
    { title: "Название тренировки", device: ["Утро"], account: ["Без названия"] },
    { title: "Дата", device: ["Не указана"], account: ["18 декабря 2026"] },
    { title: "Заметки", device: ["Дома"], account: ["Нет заметок"] },
  ]);
  expect(compareWorkouts(workout(press, run), { ...workout(press, run), version: 2 })).toEqual({
    details: [],
    blocks: new Map(),
    accountOnly: [],
  });
});

it("keeps both results visible after a personal exercise changed type on another device", () => {
  const cardio = {
    ...run,
    id: press.id,
    exercise: { ...run.exercise, id: press.exercise.id, isPersonal: true },
  };
  const strength = { ...press, exercise: { ...press.exercise, isPersonal: true } };
  const empty = { ...strength, sets: [] };
  const row = compareWorkouts(workout(cardio), workout(empty)).blocks.get("a")![0];
  expect(row.device.join("")).toContain("Бег · Кардио · 21 мин, 3,2 км (выполнено)");
  expect(row.account.join("")).toContain("Жим штанги лёжа · Силовое · Нет подходов");
  const reversed = compareWorkouts(workout(strength), workout(cardio)).blocks.get("a")![0];
  expect(reversed.device.join("")).toContain("2. 70 кг × 12 (выполнен)");
  expect(reversed.account.join("")).toBe(row.device.join(""));
});

it("keeps matching completion marks visible when comparing different metrics", () => {
  const localRun = { ...run, cardio: { ...run.cardio!, durationMinutes: 22 } };
  const draft = { ...press, sets: [first, { ...second, reps: 10 }] };
  const diff = compareWorkouts(workout(draft, localRun), workout(press, run));
  for (const side of ["device", "account"] as const) {
    expect(diff.blocks.get("a")![0][side].join("")).toContain("(выполнен)");
    expect(diff.blocks.get("run")![0][side].join("")).toContain("(выполнено)");
  }
});

it("identifies each occurrence on both sides when another identical exercise was removed", () => {
  const b = { ...run, id: "b" };
  const c = { ...run, id: "c" };
  const changed = { ...b, cardio: { ...run.cardio!, durationMinutes: 45 } };
  const diff = compareWorkouts(workout(run, changed, c), workout(b, c));
  expect(diff.blocks.has("c")).toBe(false);
  const [row] = diff.blocks.get("b")!;
  expect(row.device.join("")).toContain("Позиция 2 · 45 мин");
  expect(row.account.join("")).toContain("Позиция 1 · 21 мин");
});

it("distinguishes an empty detail from a note or name containing its placeholder", () => {
  const local = { ...workout(), name: "Без названия", notes: "Нет заметок" };
  const diff = compareWorkouts(local, workout());
  expect(diff.details.map((row) => row.device.join(""))).toEqual([
    "«Без названия»",
    "«Нет заметок»",
  ]);
});
