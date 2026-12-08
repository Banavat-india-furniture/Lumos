import { beforeAll, expect, test } from "vitest";
import opencascade from "replicad-opencascadejs";
import { measureVolume, setOC } from "replicad";
import { buildDesign, DEFAULT_DESIGN, type Feature } from "./design";
import { defaultCtx } from "../hardware/library";

beforeAll(async () => setOC((await opencascade()) as never), 60_000);

const at = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, n: 1 };
const f = (id: number, kind: Feature["kind"], op: Feature["op"], v: Record<string, number>, part = "p"): Feature => ({ id, kind, op, part, v: { ...at, ...v } });
const vol = (d: Feature[]) => measureVolume(buildDesign(d, defaultCtx())[0].shape);

test("box minus through-cylinder has the exact volume", () => {
  const v = vol([f(1, "box", "add", { w: 50, l: 40, h: 10, wall: 0 }), f(2, "cylinder", "cut", { d: 10, d2: 10, h: 20, wall: 0, z: -5 })]);
  expect(v).toBeCloseTo(50 * 40 * 10 - Math.PI * 25 * 10, 0);
});

test("copies around Z cut n holes", () => {
  const base = f(1, "cylinder", "add", { d: 100, d2: 100, h: 5, wall: 0 });
  const v = vol([base, f(2, "cylinder", "cut", { d: 8, d2: 8, h: 7, wall: 0, x: 35, z: -1, n: 12 })]);
  expect(v).toBeCloseTo(Math.PI * 2500 * 5 - 12 * Math.PI * 16 * 5, 0);
});

test("tube, cone, rotated box and sphere volumes", () => {
  expect(vol([f(1, "cylinder", "add", { d: 40, d2: 40, h: 30, wall: 2 })])).toBeCloseTo(Math.PI * (400 - 324) * 30, 0);
  expect(vol([f(1, "cylinder", "add", { d: 60, d2: 0, h: 30, wall: 0 })])).toBeCloseTo((Math.PI * 900 * 30) / 3, 0);
  expect(vol([f(1, "box", "add", { w: 20, l: 30, h: 40, wall: 0, rx: 90, ry: 30 })])).toBeCloseTo(24000, 0);
  expect(vol([f(1, "sphere", "add", { d: 30 })])).toBeCloseTo((4 / 3) * Math.PI * 15 ** 3, 0);
});

test("parts split into separate solids", () => {
  const parts = buildDesign([f(1, "box", "add", { w: 10, l: 10, h: 10, wall: 0 }, "a"), f(2, "sphere", "add", { d: 10 }, "b")], defaultCtx());
  expect(parts.map((p) => p.name)).toEqual(["a", "b"]);
});

test("holder mount cuts the shade-ring hole into its plate", () => {
  const ctx = defaultCtx();
  const disc = f(1, "cylinder", "add", { d: 80, d2: 80, h: 4, wall: 0 });
  const v = measureVolume(buildDesign([disc, f(2, "holder", "add", { t: 4 })], ctx)[0].shape);
  const r = (ctx.holder.dims.skirt + ctx.printer.holeComp) / 2;
  expect(v).toBeCloseTo(Math.PI * (1600 - r * r) * 4, 0);
});

test("starter design builds", () => {
  expect(buildDesign(DEFAULT_DESIGN, defaultCtx())[0].name).toBe("base");
});

test("bad steps fail with a message naming the step", () => {
  expect(() => vol([f(1, "holder", "add", { t: 4 })])).toThrow(/Step 1 .*first/);
  expect(() => vol([f(1, "cylinder", "add", { d: 20, d2: 20, h: 10, wall: 10 })])).toThrow(/Step 1 .*wall/);
  expect(() => vol([f(1, "box", "add", { w: 0, l: 10, h: 10, wall: 0 })])).toThrow(/at least/);
  expect(() => vol([f(1, "box", "cut", { w: 5, l: 10, h: 10, wall: 0 })])).toThrow(/nothing/);
});
