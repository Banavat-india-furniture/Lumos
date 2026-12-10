import { expect, test } from "vitest";
import { analyze, toLampParams } from "./analyze";
import { parse3MF, parseMeshFile, parseSTL } from "./parse";
import { shadeMesh, type ShadeParams } from "../shapes/shade";
import { toSTL } from "../export/stl";
import { to3MF } from "../export/threemf";

const base: ShadeParams = { height: 180, bottomD: 150, topD: 110, bulge: 15, ribs: 24, ribDepth: 3, twist: 45, style: 0, wall: 1.6 };
const cases: [string, Partial<ShadeParams>][] = [
  ["vase, twisted ribs", {}],
  ["walled", { style: 1, wall: 2 }],
  ["smooth", { ribs: 0, ribDepth: 0, twist: 0 }],
  ["negative twist, waist", { twist: -90, bulge: -20, bottomD: 120, topD: 160 }],
  ["many deep ribs", { ribs: 40, ribDepth: 6, twist: 30 }],
];

test.each(cases)("round trip: %s", (_name, over) => {
  const want = { ...base, ...over };
  const { params: got, rms } = analyze(parseSTL(toSTL(shadeMesh(want))));
  expect(got.height).toBeCloseTo(want.height, 0);
  expect(Math.abs(got.bottomD - want.bottomD)).toBeLessThan(0.5);
  expect(Math.abs(got.topD - want.topD)).toBeLessThan(0.5);
  expect(Math.abs(got.bulge - want.bulge)).toBeLessThan(1);
  expect(got.ribs).toBe(want.ribs);
  expect(Math.abs(got.ribDepth - want.ribDepth)).toBeLessThan(0.3);
  if (want.ribs) expect(Math.abs(got.twist - want.twist)).toBeLessThan(3);
  // Lumos shades are open shells, so they read back as walled; with deep ribs the eroded inside no longer looks like an offset of the outside
  if (want.ribDepth <= 3) { expect(got.style).toBe(1); expect(Math.abs(got.wall - want.wall)).toBeLessThan(0.2); }
  expect(rms).toBeLessThan(0.5);
});

test("Y-up sample read with up = Y matches; upside-down read with flip matches", () => {
  const m = shadeMesh(base), v = m.vertices;
  const yUp = { vertices: v.map((_, i) => v[i - (i % 3) + [1, 2, 0][i % 3]]), triangles: m.triangles }; // (x,y,z) → (y,z,x): z goes to Y
  const a = analyze(yUp, "y").params;
  expect(Math.abs(a.bottomD - base.bottomD)).toBeLessThan(0.5);
  expect(Math.abs(a.twist - base.twist)).toBeLessThan(3);
  const down = { vertices: v.map((x, i) => (i % 3 === 0 ? x : -x)), triangles: m.triangles }; // 180° about X
  const b = analyze(down, "z", true).params;
  expect(Math.abs(b.bottomD - base.bottomD)).toBeLessThan(0.5);
  expect(Math.abs(b.twist - base.twist)).toBeLessThan(3);
});

test("3MF parses back to the same mesh", () => {
  const m = shadeMesh(base);
  const back = parse3MF(to3MF([{ name: "s", ...m }]));
  expect(back.triangles).toEqual(m.triangles);
  back.vertices.forEach((x, i) => expect(x).toBeCloseTo(m.vertices[i], 4));
});

test("ASCII STL parses", () => {
  const stl = "solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t";
  expect(parseSTL(new TextEncoder().encode(stl)).vertices).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
});

test("bad files fail with readable messages", () => {
  expect(() => parseMeshFile("a.stl", new Uint8Array())).toThrow(/empty/);
  expect(() => parseMeshFile("a.3mf", new TextEncoder().encode("not a zip"))).toThrow(/zip/);
  expect(() => parseMeshFile("a.stl", new TextEncoder().encode("hello world"))).toThrow(/No triangles/);
  expect(() => parseMeshFile("a.obj", new Uint8Array(10))).toThrow(/STL, 3MF or STEP/);
  const flat = { vertices: [0, 0, 0, 10, 0, 0, 0, 10, 0], triangles: [0, 1, 2] };
  expect(() => analyze(flat)).toThrow(/flatter/);
});

test("lamp params mapping keeps wall only for walled prints", () => {
  expect(toLampParams({ ...base, style: 0 })).not.toHaveProperty("shadeWall");
  expect(toLampParams({ ...base, style: 1, wall: 2 }).shadeWall).toBe(2);
});
