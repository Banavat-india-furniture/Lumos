import { makeBaseBox, makeCylinder, makeSphere, type Shape3D } from "replicad";
import { applyFit, fit } from "../hardware/features";
import type { FitCtx } from "../hardware/library";
import type { Part } from "../lamps/types";
import { revolveRZ } from "../shapes/solids";

export type Kind = "cylinder" | "box" | "sphere" | "holder";
/** One modelling step. All sizes in mm, angles in degrees. x/y/z = centre of the feature's bottom face. */
export type Feature = { id: number; kind: Kind; op: "add" | "cut"; part: string; v: Record<string, number> };
export type Design = Feature[];

type Field = [key: string, label: string, min: number];
export const SIZE_FIELDS: Record<Kind, Field[]> = {
  cylinder: [["d", "Bottom Ø", 0.1], ["d2", "Top Ø (0 = point)", 0], ["h", "Height", 0.1], ["wall", "Wall (0 = solid)", 0]],
  box: [["w", "Width (X)", 0.1], ["l", "Depth (Y)", 0.1], ["h", "Height", 0.1], ["wall", "Wall (0 = solid)", 0]],
  sphere: [["d", "Diameter", 0.1]],
  holder: [["t", "Plate thickness", 1]],
};
export const PLACE_FIELDS: Field[] = [
  ["x", "X", -1e4], ["y", "Y", -1e4], ["z", "Z", -1e4],
  ["rx", "Tilt X°", -360], ["ry", "Tilt Y°", -360], ["rz", "Turn Z°", -360],
  ["n", "Copies around Z", 1],
];

const place = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, n: 1 };
/** Toolbar presets: the user's "cylinder, square, disc…" all map onto the four kinds. */
export const PRESETS: { label: string; kind: Kind; v: Record<string, number> }[] = [
  { label: "Cylinder", kind: "cylinder", v: { d: 60, d2: 60, h: 60, wall: 0 } },
  { label: "Disc", kind: "cylinder", v: { d: 100, d2: 100, h: 4, wall: 0 } },
  { label: "Tube", kind: "cylinder", v: { d: 60, d2: 60, h: 100, wall: 2 } },
  { label: "Cone", kind: "cylinder", v: { d: 80, d2: 0, h: 80, wall: 0 } },
  { label: "Square", kind: "box", v: { w: 60, l: 60, h: 60, wall: 0 } },
  { label: "Sphere", kind: "sphere", v: { d: 60 } },
  { label: "Holder mount", kind: "holder", v: { t: 4 } },
];
export const kindLabel = (f: Feature) => (f.kind === "holder" ? "Holder mount" : f.kind === "box" ? "Square" : f.kind === "sphere" ? "Sphere" : f.v.wall > 0 ? "Tube" : f.v.d2 === 0 ? "Cone" : f.v.h <= 10 ? "Disc" : "Cylinder");

let seq = 0;
export const newFeature = (preset: (typeof PRESETS)[number], part: string, z = 0): Feature => ({
  id: Date.now() + seq++, kind: preset.kind, op: "add", part, v: { ...place, ...preset.v, z },
});

/** Starter design: a table-lamp base with a hollow stem, cable channel and the chosen holder on top. */
export const DEFAULT_DESIGN: Design = [
  { id: 1, kind: "cylinder", op: "add", part: "base", v: { ...place, d: 160, d2: 160, h: 8, wall: 0 } },
  { id: 2, kind: "cylinder", op: "add", part: "base", v: { ...place, z: 8, d: 80, d2: 80, h: 120, wall: 3 } },
  { id: 3, kind: "cylinder", op: "add", part: "base", v: { ...place, z: 128, d: 80, d2: 80, h: 5, wall: 0 } },
  { id: 4, kind: "holder", op: "add", part: "base", v: { ...place, z: 128, t: 5 } },
  { id: 5, kind: "cylinder", op: "cut", part: "base", v: { ...place, z: -1, d: 12, d2: 12, h: 10, wall: 0 } },
  { id: 6, kind: "box", op: "cut", part: "base", v: { ...place, x: 40, z: -1, w: 80, l: 8, h: 5, wall: 0 } },
];

const fail = (i: number, f: Feature, msg: string): never => { throw new Error(`Step ${i + 1} (${kindLabel(f)}): ${msg}`); };

function primitive(f: Feature, i: number): Shape3D {
  const v = f.v;
  for (const [k, label, min] of SIZE_FIELDS[f.kind]) if (!(v[k] >= min)) fail(i, f, `${label} must be at least ${min} mm`);
  if (f.kind === "sphere") return makeSphere(v.d / 2).translate([0, 0, v.d / 2]);
  if (f.kind === "box") {
    if (v.wall && 2 * v.wall >= Math.min(v.w, v.l)) fail(i, f, "wall is too thick for its width");
    const b = makeBaseBox(v.w, v.l, v.h);
    return v.wall ? b.cut(makeBaseBox(v.w - 2 * v.wall, v.l - 2 * v.wall, v.h + 2).translate([0, 0, -1])) : b;
  }
  const [r1, r2, h, w] = [v.d / 2, v.d2 / 2, v.h, v.wall];
  if (w) {
    if (w >= Math.min(r1, r2)) fail(i, f, "wall must be less than half the smaller Ø");
    return revolveRZ([[r1 - w, 0], [r1, 0], [r2, h], [r2 - w, h]]); // open both ends: wall measured across
  }
  if (r1 === r2) return makeCylinder(r1, h);
  return revolveRZ(r2 > 0 ? [[0, 0], [r1, 0], [r2, h], [0, h]] : [[0, 0], [r1, 0], [0, h]]);
}

function placed(s: Shape3D, v: Record<string, number>): Shape3D {
  s = s.rotate(v.rx || 0, [0, 0, 0], [1, 0, 0]).rotate(v.ry || 0, [0, 0, 0], [0, 1, 0]).rotate(v.rz || 0, [0, 0, 0], [0, 0, 1]).translate([v.x || 0, v.y || 0, v.z || 0]);
  const n = Math.max(1, Math.round(v.n || 1));
  let all = s;
  for (let k = 1; k < n; k++) all = all.fuse(s.clone().rotate((360 * k) / n, [0, 0, 0], [0, 0, 1]));
  return all;
}

/** Apply the steps in order, per part: add fuses, cut removes, a holder mount adds/cuts its fit into what is there. */
export function buildDesign(design: Design, ctx: FitCtx): Part[] {
  const bodies = new Map<string, Shape3D | undefined>();
  design.forEach((f, i) => {
    const part = f.part.trim() || "part";
    let body = bodies.get(part);
    if (f.kind === "holder") {
      if (!body) fail(i, f, `add a solid to "${part}" first, the mount is cut into it`);
      if (!(f.v.t >= 1)) fail(i, f, "Plate thickness must be at least 1 mm");
      const m = fit(ctx, f.v.t);
      body = applyFit(body!, { add: m.add && placed(m.add, f.v), cut: m.cut && placed(m.cut, f.v), radius: m.radius });
    } else {
      const s = placed(primitive(f, i), f.v);
      if (f.op === "add") body = body ? body.fuse(s) : s;
      else if (body) body = body.cut(s);
      else fail(i, f, `nothing in "${part}" to cut yet`);
    }
    bodies.set(part, body);
  });
  if (!bodies.size) throw new Error("Add a shape to start");
  return [...bodies].map(([name, shape]) => ({ name, shape: shape! }));
}
