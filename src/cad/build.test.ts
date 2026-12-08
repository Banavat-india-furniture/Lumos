import { beforeAll, expect, test } from "vitest";
import opencascade from "replicad-opencascadejs";
import { importSTEP, measureVolume, setOC } from "replicad";
import { unzipSync, strFromU8 } from "fflate";
import { buildLamp, exportMeshParts } from "./build";
import { shadeMesh, type ShadeParams } from "../shapes/shade";
import { toSTL } from "../export/stl";
import { lampTypes } from "../lamps";
import { defaults, type LampType, type Params } from "../lamps/types";
import { to3MF } from "../export/threemf";
import { HOLDERS, PRINTERS, defaultCtx, type FitCtx } from "../hardware/library";

beforeAll(async () => setOC((await opencascade()) as never), 60_000);

const variants = (t: LampType): Params[] => [
  defaults(t),
  Object.fromEntries(t.params.map((p) => [p.key, p.min])),
  Object.fromEntries(t.params.map((p) => [p.key, p.max])),
];

// Every edge of a closed mesh is shared by exactly two triangles.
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

const allMounts: FitCtx[] = HOLDERS.flatMap((holder) => holder.mounts.map((mount) => ({ holder, mount, printer: PRINTERS[0] })));
const cases = lampTypes.flatMap((t) => [
  ...variants(t).map((params, i) => ({ name: `${t.id} params#${i}`, t, params, ctx: defaultCtx() })),
  ...allMounts.map((ctx) => ({ name: `${t.id} ${ctx.holder.id}/${ctx.mount}`, t, params: defaults(t), ctx })),
]);

test.each(cases)("$name builds valid parts", async ({ t, params, ctx }) => {
    let parts;
    try {
      parts = buildLamp(t.id, params, ctx);
    } catch (e) {
      // Extreme slider combinations may be impossible; they must fail with a readable sizing message, never a kernel crash.
      expect(params).not.toEqual(defaults(t));
      expect((e as Error).message).toMatch(/at least|too/);
      return;
    }
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) {
      expect(watertight(p.triangles, p.vertices)).toBe(true);
      const back = await importSTEP(p.step);
      expect(measureVolume(back as never)).toBeGreaterThan(0); // re-imports as a real solid
      expect(p.stl.size).toBe(84 + 50 * (p.triangles.length / 3)); // binary STL
    }
    const model = strFromU8(unzipSync(to3MF(parts))["3D/3dmodel.model"]);
    expect(model.match(/<object /g)?.length).toBe(parts.length);
  }, 60_000);

const vol = async (step: Blob) => measureVolume((await importSTEP(step)) as never);
const ctxOf = (holder: string, mount: FitCtx["mount"]): FitCtx => ({ holder: HOLDERS.find((h) => h.id === holder)!, mount, printer: PRINTERS[0] });

test("shade-ring hole = skirt + hole compensation (E27, FDM 0.4)", async () => {
  const [p] = buildLamp("fit-test", { plate: 4, margin: 6 }, ctxOf("E27", "shade-ring"));
  const r = (40 + 0.2) / 2, side = 2 * (r + 6);
  expect(await vol(p.step)).toBeCloseTo(side * side * 4 - Math.PI * r * r * 4, 0);
});

test("nipple hole + hex nut pocket sized from tube Ø and nut across-flats", async () => {
  const [p] = buildLamp("fit-test", { plate: 4, margin: 6 }, ctxOf("E27", "nipple"));
  const R = 14.2 / Math.sqrt(3), side = 2 * (R + 6), rh = 10.2 / 2;
  const hex = (3 * Math.sqrt(3) / 2) * R * R;
  expect(await vol(p.step)).toBeCloseTo(side * side * 4 - hex * 3 - Math.PI * rh * rh * 1, 0);
});

test("snap cup: outer Ø and height follow body Ø, interference and length", () => {
  const [p] = buildLamp("fit-test", { plate: 4, margin: 6 }, ctxOf("E27", "snap-cup"));
  const outer = 40 - 0.2 + 2 * 2;
  expect(p.bbox[1][2] - p.bbox[0][2]).toBeCloseTo(4 + 30, 3);
  expect(p.bbox[1][0] - p.bbox[0][0]).toBeCloseTo(outer + 12, 3);
});

test("test cylinder with E27 shade-ring has exact volume", async () => {
  const [p] = buildLamp("test-cylinder", { diameter: 100, height: 150, wall: 2, floor: 4 }, ctxOf("E27", "shade-ring"));
  const rh = 20.1;
  expect(await vol(p.step)).toBeCloseTo(Math.PI * (50 * 50 * 150 - 48 * 48 * 146 - rh * rh * 4), 0);
});

test("test cylinder too narrow for the mount gives a clear error", () => {
  expect(() => buildLamp("test-cylinder", { diameter: 60, height: 100, wall: 2, floor: 4 }, ctxOf("GU10", "bosses"))).toThrow(/at least \d+ mm/);
});

// Signed volume of a closed, outward-wound mesh (divergence theorem).
function meshVolume(v: number[], t: number[]) {
  let s = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    s += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return s / 6;
}

const shade: ShadeParams = { height: 180, bottomD: 150, topD: 110, bulge: 15, ribs: 24, ribDepth: 3, twist: 45, style: 0, wall: 1.6 };

test.each([0, 1])("shade mesh style %i is closed, outward-facing, and STL-encodable", (style) => {
  const m = shadeMesh({ ...shade, style });
  expect(watertight(m.triangles, m.vertices)).toBe(true);
  expect(meshVolume(m.vertices, m.triangles)).toBeGreaterThan(0);
  expect(toSTL(m).length).toBe(84 + 50 * (m.triangles.length / 3));
});

test("walled shade volume ≈ wall × surface (plain cylinder)", () => {
  const m = shadeMesh({ ...shade, bottomD: 100, topD: 100, bulge: 0, ribs: 0, style: 1, wall: 2 });
  const exact = Math.PI * (50 * 50 - 48 * 48) * 180;
  expect(meshVolume(m.vertices, m.triangles) / exact).toBeCloseTo(1, 2);
});

test("shade STEP (exact loft) matches the preview mesh volume within 1%", async () => {
  const [ex] = exportMeshParts("table-lamp", { ...defaults(lampTypes.find((t) => t.id === "table-lamp")!) }, defaultCtx());
  const m = shadeMesh(shade);
  expect((await vol(ex.step)) / meshVolume(m.vertices, m.triangles)).toBeCloseTo(1, 2);
}, 60_000);

test("too-deep ribs give a readable error", () => {
  expect(() => shadeMesh({ ...shade, bottomD: 60, topD: 60, bulge: -25, ribDepth: 10 })).toThrow(/too deep/);
});

test("joint sleeve: outer = bore − (hole comp / 2 + 0.1), exact volume", async () => {
  const { sleeve } = await import("../shapes/joint");
  const ctx = defaultCtx(), ro = 13 - (0.2 / 2 + 0.1), ri = ro - 1.6;
  expect(measureVolume(sleeve(13, 0, ctx))).toBeCloseTo(Math.PI * (ro * ro - ri * ri) * 12, 1);
});

test("floor-lamp stem pieces each fit the printer's max height", () => {
  const t = lampTypes.find((x) => x.id === "floor-lamp")!;
  const parts = buildLamp(t.id, { ...defaults(t), stemH: 1200, maxSeg: 250 }, defaultCtx());
  const stems = parts.filter((p) => p.name.startsWith("stem-"));
  expect(stems.length).toBe(6);
  for (const s of stems) expect(s.bbox[1][2] - s.bbox[0][2]).toBeLessThanOrEqual(250 + 1e-6);
});

test("outdoor wall light: O-ring groove and drain remove material", async () => {
  const t = lampTypes.find((x) => x.id === "wall-light")!;
  const p = { ...defaults(t), bodyWall: 4 };
  const [indoor] = buildLamp(t.id, p, defaultCtx()), [outdoor] = buildLamp(t.id, { ...p, outdoor: 1 }, defaultCtx());
  const groove = 2 + 0.2 + 0.2, rm = 75 - 2, depth = 1.5;
  const expected = Math.PI * ((rm + groove / 2) ** 2 - (rm - groove / 2) ** 2) * depth;
  const diff = (await vol(indoor.step)) - (await vol(outdoor.step));
  expect(diff).toBeGreaterThan(expected); // groove plus the drain hole
  expect(diff).toBeLessThan(expected + Math.PI * 2.1 ** 2 * 5);

  // default thin wall: the rim top is thickened for the groove instead of failing
  for (const part of buildLamp(t.id, { ...defaults(t), outdoor: 1 }, defaultCtx())) expect(watertight(part.triangles, part.vertices)).toBe(true);
});

test("STEP sample: smooth shade loft → mesh → analysis recovers the diameters", async () => {
  const { meshStep } = await import("./build");
  const { shadeLoft } = await import("../shapes/solids");
  const { analyze } = await import("../sample/analyze");
  const want: ShadeParams = { height: 160, bottomD: 140, topD: 100, bulge: 10, ribs: 0, ribDepth: 0, twist: 0, style: 0, wall: 1.6 };
  const got = analyze(await meshStep(shadeLoft(want).blobSTEP())).params;
  expect(Math.abs(got.bottomD - want.bottomD)).toBeLessThan(1);
  expect(Math.abs(got.topD - want.topD)).toBeLessThan(1);
  expect(Math.abs(got.bulge - want.bulge)).toBeLessThan(1);
  expect(got.ribs).toBe(0);
  await expect(meshStep(new Blob(["not a step file"]))).rejects.toThrow();
});

const perf: ShadeParams = { height: 180, bottomD: 150, topD: 110, bulge: 15, ribs: 24, ribDepth: 3, twist: 45, style: 0, wall: 1.6, pattern: 1, cols: 24, rows: 8, holeBottom: 0.55, holeTop: 0.55, stagger: 1, band: 10 };
test.each([1, 2, 3, 4].flatMap((pattern) => [0, 1].map((stagger) => ({ pattern, stagger }))))("perforated shade pattern $pattern stagger $stagger is closed", ({ pattern, stagger }) => {
  const m = shadeMesh({ ...perf, pattern, stagger });
  expect(watertight(m.triangles, m.vertices)).toBe(true);
  expect(meshVolume(m.vertices, m.triangles)).toBeGreaterThan(0);
});

test("round holes in a smooth cylinder remove their exact area × wall (within 3 %)", () => {
  const cyl = { ...perf, bottomD: 100, topD: 100, bulge: 0, ribs: 0, ribDepth: 0, twist: 0, wall: 2, cols: 12, rows: 4, stagger: 0, band: 10, height: 120 };
  const solid = shadeMesh({ ...cyl, pattern: 0, style: 1 });
  const holed = shadeMesh(cyl);
  // tile: (π·100/12 ≈ 26.2 mm) × (100/4 = 25 mm); round hole Ø = 0.55 × 25 mm; through a 2 mm wall
  const removed = meshVolume(solid.vertices, solid.triangles) - meshVolume(holed.vertices, holed.triangles);
  const expected = 12 * 4 * Math.PI * ((0.55 * 25) / 2) ** 2 * 2;
  expect(removed / expected).toBeGreaterThan(0.97);
  expect(removed / expected).toBeLessThan(1.03);
});

test("hole size gradient lies between its end sizes; bands too tall fail readably", () => {
  const v = (a: number, b: number) => { const m = shadeMesh({ ...perf, holeBottom: a, holeTop: b }); return meshVolume(m.vertices, m.triangles); };
  const g = v(0.3, 0.8);
  expect(g).toBeLessThan(v(0.3, 0.3));
  expect(g).toBeGreaterThan(v(0.8, 0.8));
  expect(() => shadeMesh({ ...perf, band: 90 })).toThrow(/at least/);
});

const table = () => lampTypes.find((x) => x.id === "table-lamp")!;
test("formed base: textured shell mesh + exact mount insert that slips into it", async () => {
  const t = table(), p = { ...defaults(t), baseStyle: 1, baseRibs: 30, baseRibDepth: 2, baseWave: 1, baseBulge: 20, baseBulgeShape: 1, baseFootH: 6, baseFootD: 150 };
  const parts = buildLamp(t.id, p, defaultCtx());
  expect(parts.map((x) => x.name)).toEqual(["insert", "spider"]);
  for (const x of parts) expect(watertight(x.triangles, x.vertices)).toBe(true);
  const [shell] = exportMeshParts(t.id, p, defaultCtx());
  expect(shell.name).toBe("base");
  expect(watertight(shell.triangles, shell.vertices)).toBe(true);
  // plug radius = shell inner top radius − clearance: smooth base top Ø 80, wall 2.4 → 37.6 − 0.2
  const smooth = { ...defaults(t), baseStyle: 1 };
  const [ins] = buildLamp(t.id, smooth, defaultCtx());
  const plugR = Math.max(...Array.from({ length: ins.vertices.length / 3 }, (_, i) => (ins.vertices[3 * i + 2] < 11 ? Math.hypot(ins.vertices[3 * i], ins.vertices[3 * i + 1]) : 0)));
  expect(plugR).toBeCloseTo(40 - 2.4 - 0.2, 1);
}, 60_000);

test("tripod base: hub with angled sockets and printed legs whose tops sit in the sockets", () => {
  const t = table(), p = { ...defaults(t), baseStyle: 2 };
  const parts = buildLamp(t.id, p, defaultCtx());
  expect(parts.map((x) => x.name)).toEqual(["hub", "spider", "leg-1", "leg-2", "leg-3"]);
  for (const x of parts) expect(watertight(x.triangles, x.vertices)).toBe(true);
  const dowels = buildLamp(t.id, { ...p, legKind: 1, legs: 4 }, defaultCtx());
  expect(dowels.map((x) => x.name)).toEqual(["hub", "spider"]);
  expect(t.warn!({ ...p, legKind: 1 }, defaultCtx()).some((w) => /Cut 3 dowels/.test(w))).toBe(true);
}, 60_000);

test("bulb check warns when the shade hugs the bulb or the open end is too small", () => {
  const t = table();
  expect(t.warn!(defaults(t), defaultCtx())).toEqual([]);
  expect(t.warn!({ ...defaults(t), shadeEndD: 70, shadeOpenD: 50, bulge: 0 }, defaultCtx()).length).toBe(2);
});

test("sunk holder: insert becomes a cup and the spider drops by the recess", () => {
  const t = table(), p = { ...defaults(t), baseStyle: 1, baseTopD: 70, baseRecess: 30 };
  const [ins, sp] = buildLamp(t.id, p, defaultCtx());
  expect(watertight(ins.triangles, ins.vertices)).toBe(true);
  expect(ins.bbox[1][2] - ins.bbox[0][2]).toBeCloseTo(30 + 5, 1);
  const [, sp0] = buildLamp(t.id, { ...p, baseRecess: 0 }, defaultCtx());
  expect(sp0.pose!.at![2] - sp.pose!.at![2]).toBeCloseTo(30);
  expect(() => buildLamp(t.id, { ...p, baseTopD: 50 }, defaultCtx())).toThrow(/at least/);
}, 60_000);
