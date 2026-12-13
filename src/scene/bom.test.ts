import { expect, test } from "vitest";
import { cableLength, grams, hardwareList, meshVolume } from "./bom";

// unit cube, faces wound outward
const v = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
const t = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];

test("volume and weight", () => {
  expect(meshVolume(v, t)).toBeCloseTo(1, 9);
  expect(grams(1000)).toBeCloseTo(1.24, 9);
});

test("cable = drawn path + lead; plug-in lamps get a plug", () => {
  const a = { seat: [0, 0, 100] as [number, number, number], dir: [0, 0, 1] as [number, number, number], wire: [[0, 0, 100], [0, 0, 0], [50, 0, 0]] as [number, number, number][], lead: 1800 };
  expect(cableLength(a)).toBe(1950);
  const h = hardwareList(a, {}, "E27");
  expect(h.find(([n]) => /cable/.test(n))![1]).toBe("2.0 m");
  expect(h.some(([n]) => /Plug/.test(n))).toBe(true);
  expect(hardwareList({ ...a, lead: 150 }, { screwD: 4 }, "E27").some(([n]) => /Ceiling bracket/.test(n))).toBe(true);
  expect(hardwareList(undefined, {}, "E27")).toEqual([]);
});
