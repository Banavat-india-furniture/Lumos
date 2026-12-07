import { beforeAll, expect, test } from "vitest";
import opencascade from "replicad-opencascadejs";
import { importSTEP, measureVolume, setOC } from "replicad";
import { unzipSync, strFromU8 } from "fflate";
import { buildLamp } from "./build";
import { lampTypes } from "../lamps";
import { defaults, type LampType, type Params } from "../lamps/types";
import { to3MF } from "../export/threemf";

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

for (const t of lampTypes)
  test.each(variants(t))(`${t.id} builds valid parts %#`, async (params) => {
    const parts = buildLamp(t.id, params);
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

test("test cylinder STEP has exact dimensions", async () => {
  const [p] = buildLamp("test-cylinder", { diameter: 100, height: 150, wall: 2, floor: 3, hole: 10 });
  const r = 50, ri = 48, rh = 5;
  const expected = Math.PI * (r * r * 150 - ri * ri * 147 - rh * rh * 3);
  expect(measureVolume((await importSTEP(p.step)) as never)).toBeCloseTo(expected, 0);
  expect(p.bbox).toEqual([[-50, -50, 0], [50, 50, 150]].map((v) => v.map((n) => expect.closeTo(n, 3))));
});
