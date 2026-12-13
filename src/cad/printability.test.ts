import { expect, test } from "vitest";
import { bedFit, overhangs, thinWalls } from "./printability";
import { prism } from "../shapes/shade";
import { lampById } from "../lamps";
import { defaults } from "../lamps/types";

/** Cone shell standing on its narrow end: its outer faces lean out at `deg` from vertical. */
const cone = (deg: number) => {
  const h = 50, r0 = 20, r1 = r0 + h * Math.tan((deg * Math.PI) / 180);
  return prism(64, (_th, z) => r0 + ((r1 - r0) * z) / h, (_th, z) => r0 - 2 + ((r1 - r0) * z) / h, 0, h);
};

test("overhang: faces past 45° are flagged, steeper ones and the bed face are not", () => {
  expect(overhangs(cone(60).vertices, cone(60).triangles).area).toBeGreaterThan(1000);
  expect(overhangs(cone(30).vertices, cone(30).triangles).area).toBe(0);
  const flat = prism(64, () => 30, () => 10, 0, 5); // a washer: its bottom is on the bed, its top faces up
  expect(overhangs(flat.vertices, flat.triangles).area).toBe(0);
});

test("overhang: a ceiling (downward face above the bed) is flagged with its full area", () => {
  const raised = prism(256, () => 30, () => 10, 10, 15), floor = prism(256, () => 2, () => 1, 0, 1);
  const v = [...floor.vertices, ...raised.vertices], t = [...floor.triangles, ...raised.triangles.map((i) => i + floor.vertices.length / 3)];
  expect(overhangs(v, t).area).toBeCloseTo(Math.PI * (30 * 30 - 10 * 10), -1);
});

test("overhang: a narrow flat ceiling is a bridge, a wide one is not", () => {
  const ceiling = (ri: number, ro: number) => {
    const raised = prism(256, () => ro, () => ri, 10, 15), floor = prism(256, () => 2, () => 1, 0, 1);
    return overhangs([...floor.vertices, ...raised.vertices], [...floor.triangles, ...raised.triangles.map((i) => i + floor.vertices.length / 3)]).area;
  };
  expect(ceiling(26, 30)).toBe(0); // 4 mm ring: bridged
  expect(ceiling(10, 30)).toBeGreaterThan(1000); // 20 mm: too wide
});

test("thin walls are listed, others are not", () => {
  const t = lampById("table-lamp"), p = { ...defaults(t), shadeWall: 0.5 };
  expect(thinWalls(t, p)).toHaveLength(1);
  expect(thinWalls(t, defaults(t))).toEqual([]);
});

test("bed fit turns parts on the bed but not upright", () => {
  expect(bedFit([0, 0, 0, 200, 100, 240], [220, 220, 250]).fits).toBe(true);
  expect(bedFit([0, 0, 0, 100, 230, 10], [220, 240, 250]).fits).toBe(true);
  expect(bedFit([0, 0, 0, 100, 100, 260], [220, 220, 250]).fits).toBe(false);
});
