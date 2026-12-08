import { designer } from "./designer";
import { fitTest } from "./fitTest";
import { hangingLamp } from "./hangingLamp";
import { tableLamp } from "./tableLamp";
import { testCylinder } from "./testCylinder";
import type { LampType } from "./types";

export const lampTypes: LampType[] = [tableLamp, hangingLamp, designer, fitTest, testCylinder];
export const lampById = (id: string) => lampTypes.find((t) => t.id === id)!;
