import type { Shape3D } from "replicad";
import type { FitCtx } from "../hardware/library";
import type { Mesh } from "../shapes/shade";
import type { Design } from "../designer/design";

/** `max` is the slider's end; lengths (unit mm) may be typed up to MAX_MM, the geometry checks say what doesn't fit. */
export type Param = { key: string; label: string; min: number; max: number; step: number; default: number; unit?: string; options?: string[]; group?: string; /** Hide the control when it does nothing for the current values. */ show?: (p: Params) => boolean };
export const MAX_MM = 10000;
export const maxOf = (q: Param) => (q.unit === "mm" ? Math.max(q.max, MAX_MM) : q.max);
export type Params = Record<string, number>;
export type Vec3 = [number, number, number];
/** Where a part sits in the assembled preview. Exports always use the part's own print orientation. */
export type Pose = { at?: Vec3; flip?: boolean; rot?: Vec3 /* degrees, overrides flip */ };
export type Part = { name: string; shape: Shape3D; pose?: Pose };
export type MeshPart = { name: string; mesh: Mesh; pose?: Pose };
/**
 * Bought hardware in the assembled lamp (lamp frame): holder cable end `seat`, axis `dir` towards the bulb, cable path `wire`,
 * and `lead`: cable beyond the drawn path (plug cord, ceiling or wall slack), for the parts list.
 */
export type Assembly = { seat: Vec3; dir: Vec3; wire: Vec3[]; lead?: number };

export type LampType = {
  id: string;
  label: string;
  params: Param[];
  /** Exact CAD parts (runs in the worker). */
  build: (p: Params, ctx: FitCtx, design?: Design) => Part[];
  /** Decorative parts as plain meshes: pure JS, computed on every slider tick for instant preview. */
  meshParts?: (p: Params, ctx: FitCtx) => MeshPart[];
  /** STEP solid for a mesh part, made only on export (worker). */
  stepFor?: (name: string, p: Params, ctx: FitCtx) => Shape3D;
  /** Approximate size of each exact part, so the preview can stretch the old mesh instantly while the exact one builds. */
  size?: (p: Params, ctx: FitCtx) => Record<string, Vec3>;
  /** Fit problems that don't stop the build (shown under the view). */
  warn?: (p: Params, ctx: FitCtx) => string[];
  /** Where the holder and cable go (preview only, never exported). */
  assembly?: (p: Params, ctx: FitCtx, design?: Design) => Assembly | undefined;
};

export const defaults = (t: LampType): Params => Object.fromEntries(t.params.map((p) => [p.key, p.default]));
