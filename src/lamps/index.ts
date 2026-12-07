import { testCylinder } from "./testCylinder";
import type { LampType } from "./types";

export const lampTypes: LampType[] = [testCylinder];
export const lampById = (id: string) => lampTypes.find((t) => t.id === id)!;
