import { lampById } from "../lamps";
import type { Params } from "../lamps/types";
import type { FitCtx } from "../hardware/library";

export const MESH = { tolerance: 0.05, angularTolerance: 0.2 };

export type BuiltPart = {
  name: string;
  vertices: number[];
  triangles: number[];
  normals: number[];
  bbox: [number[], number[]];
  step: Blob;
  stl: Blob;
};

// Runs a lamp type and turns each part into preview mesh + export files. Needs setOC() done first.
export function buildLamp(typeId: string, params: Params, ctx: FitCtx): BuiltPart[] {
  return lampById(typeId).build(params, ctx).map(({ name, shape }) => {
    const m = shape.mesh(MESH);
    const b = shape.boundingBox.bounds as [number[], number[]];
    return {
      name,
      vertices: m.vertices,
      triangles: m.triangles,
      normals: m.normals,
      bbox: b,
      step: shape.blobSTEP(),
      stl: shape.blobSTL({ ...MESH, binary: true }),
    };
  });
}
