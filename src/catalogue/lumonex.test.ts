import { beforeAll, expect, test } from "vitest";
import opencascade from "replicad-opencascadejs";
import { setOC } from "replicad";
import { DESIGNS, SIZES, designParams } from "./lumonex";
import { lampById } from "../lamps";
import { buildLamp } from "../cad/build";
import { defaultCtx } from "../hardware/library";

beforeAll(async () => setOC((await opencascade()) as never), 60_000);

function closed(tri: number[], v: number[]) {
  const key = (i: number) => `${v[3 * i].toFixed(4)},${v[3 * i + 1].toFixed(4)},${v[3 * i + 2].toFixed(4)}`;
  const edges = new Map<string, number>();
  for (let i = 0; i < tri.length; i += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const [x, y] = [key(tri[i + a]), key(tri[i + b])], k = x < y ? `${x}|${y}` : `${y}|${x}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  return [...edges.values()].every((n) => n === 2);
}

test("the catalogue has all 72 designs, codes LX-01 … LX-72", () => {
  expect(DESIGNS.map((d) => d.code)).toEqual(Array.from({ length: 72 }, (_, i) => `LX-${String(i + 1).padStart(2, "0")}`));
});

test.each(DESIGNS.map((d) => ({ name: `${d.code} ${d.name}`, d })))("$name: in range, builds, closed, right height", ({ d }) => {
  const { typeId, params } = designParams(d, "M");
  const t = lampById(typeId);
  for (const [k, v] of Object.entries(d.params)) {
    const q = t.params.find((x) => x.key === k);
    expect(q, `${k} is a ${typeId} param`).toBeDefined();
    expect(v, k).toBeGreaterThanOrEqual(q!.min);
    expect(v, k).toBeLessThanOrEqual(q!.max);
  }
  const ctx = defaultCtx();
  const meshes = t.meshParts!(params, ctx);
  for (const m of meshes) expect(closed(m.mesh.triangles, m.mesh.vertices), m.name).toBe(true);
  const parts = buildLamp(typeId, params, ctx);
  for (const p of parts) expect(closed(p.triangles, p.vertices), p.name).toBe(true);
  if (d.kind === "Table") {
    const shade = meshes.find((m) => m.name === "shade")!;
    const top = shade.pose!.at![2] + params.shadeH;
    expect(Math.abs(top / d.heights.M! - 1)).toBeLessThan(0.03);
  }
  for (const s of SIZES) if (d.heights[s] && s !== "M") { const q = designParams(d, s).params; t.meshParts!(q, ctx); buildLamp(typeId, q, ctx); } // every catalogue size builds
}, 120_000);
