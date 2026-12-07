import type { Shape3D } from "replicad";
import type { FitCtx } from "../hardware/library";

export type Param = { key: string; label: string; min: number; max: number; step: number; default: number; unit?: string };
export type Params = Record<string, number>;
export type Part = { name: string; shape: Shape3D };
export type LampType = { id: string; label: string; params: Param[]; build: (p: Params, ctx: FitCtx) => Part[] };

export const defaults = (t: LampType): Params => Object.fromEntries(t.params.map((p) => [p.key, p.default]));
