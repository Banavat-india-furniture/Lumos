import { fitTest } from "./fitTest";
import { testCylinder } from "./testCylinder";
import type { LampType } from "./types";

export const lampTypes: LampType[] = [fitTest, testCylinder];
export const lampById = (id: string) => lampTypes.find((t) => t.id === id)!;
