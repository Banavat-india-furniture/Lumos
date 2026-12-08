import { lampById } from "../lamps";
import { importSTEP, type Shape3D } from "replicad";
import type { Params, Part, Pose } from "../lamps/types";
import type { FitCtx } from "../hardware/library";
import { toSTL } from "../export/stl";
import type { Design } from "../designer/design";

export const MESH = { tolerance: 0.05, angularTolerance: 0.2 }; // export quality
const PREVIEW = { tolerance: 0.1, angularTolerance: 0.3 }; // viewport: ~2× faster to mesh, visually identical

export type PreviewPart = { name: string; vertices: number[]; triangles: number[]; normals?: number[]; bbox: [number[], number[]]; pose?: Pose };
export type ExportPart = { name: string; step: Blob; stl: Blob; vertices: number[]; triangles: number[] };
export type BuiltPart = PreviewPart & ExportPart;

export const buildShapes = (typeId: string, params: Params, ctx: FitCtx, design?: Design): Part[] => lampById(typeId).build(params, ctx, design);

export const preview = (parts: Part[]): PreviewPart[] =>
  parts.map(({ name, shape, pose }) => {
    const m = shape.mesh(PREVIEW);
    return { name, pose, vertices: m.vertices, triangles: m.triangles, normals: m.normals, bbox: shape.boundingBox.bounds as [number[], number[]] };
  });

// Export files are made only on demand: STEP/STL are too slow to redo on every slider tick.
export const exportFiles = (parts: Part[]): ExportPart[] =>
  parts.map(({ name, shape }) => {
    const m = shape.mesh(MESH);
    return { name, step: shape.blobSTEP(), stl: shape.blobSTL({ ...MESH, binary: true }), vertices: m.vertices, triangles: m.triangles };
  });

/** Decorative (mesh) parts: STL/3MF straight from the mesh, STEP from the type's exact loft. */
export function exportMeshParts(typeId: string, params: Params, ctx: FitCtx): ExportPart[] {
  const t = lampById(typeId);
  return (t.meshParts?.(params, ctx) ?? []).map(({ name, mesh }) => ({
    name,
    step: t.stepFor!(name, params, ctx).blobSTEP(),
    stl: new Blob([toSTL(mesh) as BlobPart]),
    vertices: mesh.vertices,
    triangles: mesh.triangles,
  }));
}

// Exact parts, everything at once (tests). Needs setOC() done first.
export function buildLamp(typeId: string, params: Params, ctx: FitCtx, design?: Design): BuiltPart[] {
  const parts = buildShapes(typeId, params, ctx, design);
  const ex = exportFiles(parts);
  return preview(parts).map((p, i) => ({ ...p, ...ex[i] }));
}

/** Sample import: STEP → triangle mesh (export quality). */
export async function meshStep(file: Blob) {
  const m = ((await importSTEP(file)) as Shape3D).mesh(PREVIEW); // measuring needs ~0.1 mm, and finer meshing of curved lofts takes minutes
  if (!m.triangles.length) throw new Error("No solid found in the STEP file");
  return { vertices: m.vertices, triangles: m.triangles };
}
