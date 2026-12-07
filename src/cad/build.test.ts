import { beforeAll, expect, test } from "vitest";
import opencascade from "replicad-opencascadejs";
import { importSTEP, measureVolume, setOC } from "replicad";
import { unzipSync, strFromU8 } from "fflate";
import { buildLamp } from "./build";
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
    const parts = buildLamp(t.id, params, ctx);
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
