import { designer } from "./designer";
import { floorLamp } from "./floorLamp";
import { totemLamp } from "./totemLamp";
import { wallLight } from "./wallLight";
import { wallSconce } from "./wallSconce";
import { fitTest } from "./fitTest";
import { hangingLamp } from "./hangingLamp";
import { tableLamp } from "./tableLamp";
import { testCylinder } from "./testCylinder";
import type { LampType } from "./types";

export const lampTypes: LampType[] = [tableLamp, hangingLamp, floorLamp, totemLamp, wallSconce, wallLight, designer, fitTest, testCylinder];
export const lampById = (id: string) => lampTypes.find((t) => t.id === id)!;
