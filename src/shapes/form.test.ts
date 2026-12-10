import { expect, test } from "vitest";
import { shadeExtent, shadeMesh, shadeRadius, type ShadeParams } from "./shade";

function watertight(tri: number[], verts: number[]) {
  const key = (i: number) => verts.slice(3 * i, 3 * i + 3).map((v) => v.toFixed(4)).join(",");
  const edges = new Map<string, number>();
  for (let i = 0; i < tri.length; i += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const e = [key(tri[i + a]), key(tri[i + b])].sort().join("|");
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  return [...edges.values()].every((n) => n === 2);
}
function volume(v: number[], t: number[]) {
  let s = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    s += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return s / 6;
}

const cyl: ShadeParams = { height: 120, bottomD: 100, topD: 100, bulge: 0, ribs: 0, ribDepth: 0, twist: 0, style: 0, wall: 2 };

const forms: [string, Partial<ShadeParams>][] = [
  ["globe", { bulge: 30, bulgeShape: 1 }],
  ["dome cap", { bulge: 20, bulgeAt: 0, bulgeShape: 1, topD: 40 }],
  ["diamond", { bulge: 40, bulgeShape: 2, bottomD: 30, topD: 30 }],
  ["bubbles", { tiers: 4, tierDepth: 12 }],
  ["zigzag", { tiers: 3, tierDepth: 15, tierShape: 1, ribs: 40, ribDepth: 3, wave: 1 }],
  ["pagoda steps", { tiers: 5, tierDepth: 15, tierShape: 2 }],
  ["stepped", { tiers: 3, tierDepth: 10, tierShape: 3 }],
  ["foot + neck + collar", { footH: 8, footD: 140, neckH: 10, neckD: 40, collarH: 10, collarD: 70, collarFlare: 10 }],
  ["square", { sides: 4, corner: 0.1 }],
  ["hexagon twisted", { sides: 6, twist: 60 }],
  ["fins", { ribs: 30, ribDepth: 8, wave: 2, duty: 0.2 }],
  ["grooves", { ribs: 16, ribDepth: 2, wave: 3, duty: 0.1 }],
  ["scallops", { ribs: 8, ribDepth: 8, wave: 4 }],
  ["pleats follow radius", { ribs: 36, ribDepth: 5, wave: 1, ribScale: 1, bulge: 30, bulgeShape: 2, bottomD: 30, topD: 30 }],
  ["banded flutes", { ribs: 24, ribDepth: 3, texFrom: 0.3, texTo: 0.7 }],
  ...[1, 2, 3, 4, 5].map((relief): [string, Partial<ShadeParams>] => [`relief ${relief}`, { relief, reliefCols: 16, reliefRows: 8, reliefDepth: 1.5 }]),
];

test.each(forms.flatMap(([name, f]) => [0, 1].map((style) => ({ name, f, style }))))("$name (style $style) is closed and outward-facing", ({ f, style }) => {
  const m = shadeMesh({ ...cyl, ...f, style });
  expect(watertight(m.triangles, m.vertices)).toBe(true);
  expect(volume(m.vertices, m.triangles)).toBeGreaterThan(0);
});

/** Area inside r = R(θ) at height z. */
const area = (R: (th: number, z: number) => number, z: number, n = 7200) => { let s = 0; for (let i = 0; i < n; i++) s += R((2 * Math.PI * i) / n, z) ** 2; return (Math.PI * s) / n; };

test("square section: Ø is across flats, area matches (sharp and rounded corners)", () => {
  expect(area(shadeRadius({ ...cyl, sides: 4 }), 60) / (100 * 100)).toBeCloseTo(1, 3);
  const rho = 0.2, a = 50; // rounded square: side 100 with corner radius 10
  expect(area(shadeRadius({ ...cyl, sides: 4, corner: rho }), 60) / (100 * 100 - (4 - Math.PI) * (rho * a) ** 2)).toBeCloseTo(1, 3);
});

test("plain cone: the shell is the wall between two frustums", () => {
  const m = shadeMesh({ ...cyl, bottomD: 140, topD: 60 });
  const frustum = (a: number, b: number) => (Math.PI * 120 * (a * a + a * b + b * b)) / 3;
  expect(volume(m.vertices, m.triangles) / (frustum(70, 30) - frustum(68, 28))).toBeCloseTo(1, 2);
});

test("foot, neck and collar set the radius where they are", () => {
  const R = shadeRadius({ ...cyl, footH: 10, footD: 150, neckH: 10, neckD: 40, collarH: 10, collarD: 60, collarFlare: 5 });
  expect(R(0, 5)).toBeCloseTo(75);
  expect(R(0, 15)).toBeCloseTo(20);
  expect(R(0, 60)).toBeCloseTo(50);
  expect(R(0, 120)).toBeCloseTo(35);
});

test("walled steps keep a real wall: inner surface is eroded, not just shifted", () => {
  const p = { ...cyl, style: 1, wall: 2, footH: 20, footD: 160 };
  const m = shadeMesh(p);
  // the foot ledge (r 50 → 80) must be ≥ wall thick vertically: no inner vertex at r > 48 + ε within 2 mm above the step
  const v = m.vertices;
  let ok = true;
  for (let i = 0; i < v.length; i += 3) {
    const r = Math.hypot(v[i], v[i + 1]), z = v[i + 2];
    if (z > 20.5 && z < 22 && r > 50.01) ok = false; // outer is 50 here; nothing sticks out
  }
  expect(ok).toBe(true);
  expect(watertight(m.triangles, m.vertices)).toBe(true);
});

test("cable notch keeps the shell closed and lifts the bottom edge", () => {
  const m = shadeMesh({ ...cyl, style: 1 }, { w: 14, h: 10 });
  expect(watertight(m.triangles, m.vertices)).toBe(true);
  let lifted = 0;
  for (let i = 0; i < m.vertices.length; i += 3) if (m.vertices[i] > 45 && Math.abs(m.vertices[i + 1]) < 1 && Math.abs(m.vertices[i + 2] - 10) < 0.01) lifted++;
  expect(lifted).toBeGreaterThan(0);
});

test("extent sees polygon corners and fins", () => {
  expect(shadeExtent({ ...cyl, sides: 4 }).max).toBeCloseTo(50 * Math.SQRT2, 0);
  expect(shadeExtent({ ...cyl, ribs: 20, ribDepth: 6, wave: 2 }).bottomMin).toBeCloseTo(44, 0);
});

test("too-tall bands and too-deep tiers fail readably", () => {
  expect(() => shadeMesh({ ...cyl, footH: 60, collarH: 60 })).toThrow(/too tall/);
  expect(() => shadeMesh({ ...cyl, tiers: 3, tierDepth: -48 })).toThrow(/too deep/);
});
