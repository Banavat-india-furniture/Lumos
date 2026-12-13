import { beforeAll, expect, test } from "vitest";
import opencascade from "replicad-opencascadejs";
import { importSTEP, measureVolume, setOC } from "replicad";
import { unzipSync, strFromU8 } from "fflate";
import { buildLamp, exportMeshParts } from "./build";
import { shadeMesh, shadePieces, shadeRadius, type ShadeParams } from "../shapes/shade";
import { clampHoleR, shadeOf } from "../lamps/common";
import { toSTL } from "../export/stl";
import { lampTypes } from "../lamps";
import { defaults, type LampType, type Params } from "../lamps/types";
import { to3MF } from "../export/threemf";
import { MIN_OVERHANG_AREA, overhangs } from "./printability";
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

test("shade STEP (exact loft) matches the volume inside the shade's outer form within 1%", async () => {
  const p = defaults(lampTypes.find((t) => t.id === "table-lamp")!);
  const [ex] = exportMeshParts("table-lamp", p, defaultCtx());
  const R = shadeRadius(shadeOf(p)), n = 720, dz = 0.25;
  let v = 0;
  for (let z = dz / 2; z < p.shadeH; z += dz) for (let i = 0; i < n; i++) v += (R((2 * Math.PI * i) / n, z) ** 2 / 2) * ((2 * Math.PI) / n) * dz;
  expect(ex.name).toBe("shade");
  expect((await vol(ex.step)) / v).toBeCloseTo(1, 2);
}, 60_000);

test("too-deep ribs give a readable error", () => {
  expect(() => shadeMesh({ ...shade, bottomD: 60, topD: 60, bulge: -25, ribDepth: 10 })).toThrow(/too deep/);
});

test("joint sleeve: outer = bore − (hole comp / 2 + 0.1), exact volume, on a printable cone shelf", async () => {
  const { sleeve, SLOPE } = await import("../shapes/joint");
  const ctx = defaultCtx(), ro = 13 - (0.2 / 2 + 0.1), ri = ro - 1.6, rw = 13.5;
  const shelf = 2 * Math.PI * ((ri + 2 * rw) / 3) * (0.5 * (rw - ri) * ((rw - ri) / SLOPE)); // Pappus: triangle ring under the sleeve
  expect(measureVolume(sleeve(13, 0, ctx))).toBeCloseTo(Math.PI * (ro * ro - ri * ri) * 12 + shelf, 1);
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
  expect(parts.map((x) => x.name)).toEqual(["insert"]);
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
  expect(parts.map((x) => x.name)).toEqual(["hub", "leg-1", "leg-2", "leg-3"]);
  for (const x of parts) expect(watertight(x.triangles, x.vertices)).toBe(true);
  const dowels = buildLamp(t.id, { ...p, legKind: 1, legs: 4 }, defaultCtx());
  expect(dowels.map((x) => x.name)).toEqual(["hub"]);
  expect(t.warn!({ ...p, legKind: 1 }, defaultCtx()).some((w) => /Cut 3 dowels/.test(w))).toBe(true);
}, 60_000);

test("bulb check warns when the shade hugs the bulb or the open end is too small", () => {
  const t = table();
  expect(t.warn!(defaults(t), defaultCtx())).toEqual([]);
  expect(t.warn!({ ...defaults(t), shadeEndD: 70, shadeOpenD: 50, bulge: 0 }, defaultCtx()).length).toBe(2);
});

test("sunk holder: insert becomes a cup and the shade drops by the recess", () => {
  const t = table(), p = { ...defaults(t), baseStyle: 1, baseTopD: 70, baseRecess: 30 };
  const [ins] = buildLamp(t.id, p, defaultCtx());
  expect(watertight(ins.triangles, ins.vertices)).toBe(true);
  expect(ins.bbox[1][2] - ins.bbox[0][2]).toBeCloseTo(30 + 5, 1);
  const z = (q: Params) => t.meshParts!(q, defaultCtx()).find((m) => m.name === "shade")!.pose!.at![2];
  expect(z({ ...p, baseRecess: 0 }) - z(p)).toBeCloseTo(30);
  expect(() => buildLamp(t.id, { ...p, baseTopD: 50 }, defaultCtx())).toThrow(/at least/);
}, 60_000);

test.each([
  ["round", {}],
  ["ribbed, twisted", { ribs: 30, ribDepth: 4, twist: 90, wave: 1 }],
  ["hexagon", { sides: 6 }],
  ["perforated", { pattern: 2, cols: 18, rows: 10, band: 8, style: 1 }],
] as [string, Partial<ShadeParams>][])("tall %s shade splits into closed sections no taller than the printer, with closed couplers", (_n, over) => {
  const p = { ...shade, ...over, height: 900 };
  const pieces = shadePieces(p, { t: 1.6, holeR: 25 }, 250);
  const secs = pieces.filter((q) => q.name.startsWith("shade")), cps = pieces.filter((q) => q.name.startsWith("coupler"));
  expect(secs.length).toBeGreaterThanOrEqual(4);
  expect(cps.length).toBe(secs.length - 1);
  for (const q of pieces) {
    expect(watertight(q.mesh.triangles, q.mesh.vertices), q.name).toBe(true);
    expect(meshVolume(q.mesh.vertices, q.mesh.triangles), q.name).toBeGreaterThan(0);
    const zs = q.mesh.vertices.filter((_, i) => i % 3 === 2);
    expect(Math.min(...zs), q.name).toBeCloseTo(0, 3);
    expect(Math.max(...zs), q.name).toBeLessThanOrEqual(250.001);
  }
  // sections stack back to the full height
  const last = secs[secs.length - 1], lz = last.mesh.vertices.filter((_, i) => i % 3 === 2);
  expect(last.z0 + Math.max(...lz)).toBeCloseTo(900, 3);
});

test("a short shade stays one part, and its floor has the hole it was asked for", () => {
  const [only, ...rest] = shadePieces(shade, { t: 2, holeR: 21 });
  expect(only.name).toBe("shade");
  expect(rest).toEqual([]);
  const v = only.mesh.vertices;
  let rmin = Infinity;
  for (let i = 0; i < v.length; i += 3) if (v[i + 2] <= 2.001) rmin = Math.min(rmin, Math.hypot(v[i], v[i + 1]));
  expect(rmin).toBeCloseTo(21, 3);
});

const shaded = ["table-lamp", "floor-lamp", "hanging-lamp", "wall-sconce"];
test.each(shaded.flatMap((id) => ["E27", "GU10"].flatMap((h) => [0, 1, 2, 3].map((mount) => ({ id, h, mount })))))(
  "$id, $h, mount $mount builds: one connector part, closed shade with a floor hole",
  ({ id, h, mount }) => {
    const t = lampTypes.find((x) => x.id === id)!;
    const holder = HOLDERS.find((x) => x.id === h)!;
    const ctx: FitCtx = { ...defaultCtx(), holder, mount: holder.mounts[0] };
    const p = { ...defaults(t), shadeMount: mount, shadeArms: 5, ...(h === "GU10" ? { shadeEndD: 200 } : {}) };
    const names = buildLamp(id, p, ctx).map((q) => q.name);
    const want = [null, null, "ring", "cup"][mount];
    for (const n of ["spider", "ring", "cup"]) expect(names.includes(n), n).toBe(n === want);
    expect(Object.keys(t.size!(p, ctx)).filter((n) => ["spider", "ring", "cup"].includes(n))).toEqual(want ? [want] : []);
    const sh = t.meshParts!(p, ctx).find((m) => m.name === "shade")!;
    expect(watertight(sh.mesh.triangles, sh.mesh.vertices)).toBe(true);
    if (mount === 0) { // spider printed with the shade: its hub hole is the holder's clamp hole, on the bed layer
      const v = sh.mesh.vertices;
      let rmin = Infinity, zmax = 0;
      for (let i = 0; i < v.length; i += 3) { const r = Math.hypot(v[i], v[i + 1]); if (r < rmin) { rmin = r; zmax = v[i + 2]; } }
      expect(rmin).toBeCloseTo(clampHoleR(ctx), 3);
      expect(zmax).toBeLessThanOrEqual(4);
    }
    if (mount === 1) {
      const v = sh.mesh.vertices;
      let rmin = Infinity;
      for (let i = 0; i < v.length; i += 3) if (v[i + 2] < 0.01) rmin = Math.min(rmin, Math.hypot(v[i], v[i + 1]));
      expect(rmin).toBeCloseTo(clampHoleR(ctx), 3);
    }
  },
  60_000,
);

test.each(lampTypes.filter((t) => t.assembly).map((t) => t.id))("%s: holder seat, axis and wire are finite", (id) => {
  const t = lampTypes.find((x) => x.id === id)!;
  for (const p of variants(t)) {
    const a = t.assembly!(p, defaultCtx())!;
    for (const v of [a.seat, a.dir, ...a.wire]) expect(v.every(Number.isFinite), JSON.stringify(v)).toBe(true);
    expect(Math.hypot(...a.dir)).toBeCloseTo(1, 6);
  }
});

test("pendant preview keeps the canopy right above the holder, whatever the cable drop", () => {
  const t = lampTypes.find((x) => x.id === "hanging-lamp")!;
  const ctx = defaultCtx(), p: Params = { ...defaults(t), drop: 2000 };
  const top = buildLamp("hanging-lamp", p, ctx).find((q) => q.name === "canopy")!.pose!.at![2];
  const holderTop = t.assembly!(p, ctx)!.seat[2];
  expect(top - p.canopyH - holderTop).toBeGreaterThan(0); // canopy rim (flipped, rim lowest) clears the holder
  expect(top - p.canopyH - holderTop).toBeLessThanOrEqual(40);
});

// Every lamp prints without support: defaults on every holder and mount, and the main style variants.
const styles: Record<string, Params[]> = {
  "table-lamp": [{ baseStyle: 1 }, { baseStyle: 1, baseTopD: 70, baseRecess: 30 }, { baseStyle: 2 }, { baseStyle: 2, legKind: 1 }, { shadeMount: 1 }, { shadeMount: 2 }, { shadeMount: 3 }],
  "wall-light": [{ coverStyle: 1 }, { outdoor: 1 }],
  "hanging-lamp": [{ shadeMount: 2 }, { shadeMount: 3 }],
};
test.each(lampTypes.filter((t) => t.id !== "designer").map((t) => t.id))("%s prints without support", (id) => {
  const t = lampTypes.find((x) => x.id === id)!;
  const runs = [
    ...HOLDERS.flatMap((h) => h.mounts.map((mount) => ({ ctx: { ...defaultCtx(), holder: h, mount } as FitCtx, v: (h.id === "GU10" ? { shadeEndD: 200 } : {}) as Params }))),
    ...(styles[id] ?? []).map((v) => ({ ctx: defaultCtx(), v })),
  ];
  for (const { ctx, v } of runs) {
    const p = { ...defaults(t), ...v };
    const parts = [...buildLamp(id, p, ctx), ...(t.meshParts?.(p, ctx) ?? []).map((m) => ({ name: m.name, vertices: m.mesh.vertices, triangles: m.mesh.triangles }))];
    for (const q of parts) expect(overhangs(q.vertices, q.triangles).area, `${q.name} ${ctx.holder.id} ${ctx.mount} ${JSON.stringify(v)}`).toBeLessThan(MIN_OVERHANG_AREA);
  }
}, 300_000);
