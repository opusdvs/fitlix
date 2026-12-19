import { cardio } from "./cardio";
import { lower } from "./lower";
import type { Motion } from "./pose";
import { upper } from "./upper";

export const motions = new Map<string, Motion>(Object.entries({ ...lower, ...upper, ...cardio }));
