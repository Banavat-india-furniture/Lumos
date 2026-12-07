import { lampById } from "../lamps";
import type { Params, Part } from "../lamps/types";
import type { FitCtx } from "../hardware/library";

export const MESH = { tolerance: 0.05, angularTolerance: 0.2 }; // export quality
const PREVIEW = { tolerance: 0.1, angularTolerance: 0.3 }; // viewport: ~2× faster to mesh, visually identical

export type PreviewPart = { name: string; vertices: number[]; triangles: number[]; normals: number[]; bbox: [number[], number[]] };
export type ExportPart = { name: string; step: Blob; stl: Blob; vertices: number[]; triangles: number[] };
export type BuiltPart = PreviewPart & ExportPart;

export const buildShapes = (typeId: string, params: Params, ctx: FitCtx): Part[] => lampById(typeId).build(params, ctx);

export const preview = (parts: Part[]): PreviewPart[] =>
  parts.map(({ name, shape }) => {
    const m = shape.mesh(PREVIEW);
    return { name, vertices: m.vertices, triangles: m.triangles, normals: m.normals, bbox: shape.boundingBox.bounds as [number[], number[]] };
  });

// Export files are made only on demand: STEP/STL are too slow to redo on every slider tick.
export const exportFiles = (parts: Part[]): ExportPart[] =>
  parts.map(({ name, shape }) => {
    const m = shape.mesh(MESH);
    return { name, step: shape.blobSTEP(), stl: shape.blobSTL({ ...MESH, binary: true }), vertices: m.vertices, triangles: m.triangles };
  });

// Everything at once (tests). Needs setOC() done first.
export function buildLamp(typeId: string, params: Params, ctx: FitCtx): BuiltPart[] {
  const parts = buildShapes(typeId, params, ctx);
  const ex = exportFiles(parts);
  return preview(parts).map((p, i) => ({ ...p, ...ex[i] }));
}
