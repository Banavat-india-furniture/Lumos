import { strFromU8, unzipSync } from "fflate";
import type { Mesh } from "../shapes/shade";

export const MAX_BYTES = 200 * 1024 * 1024;

/** Binary or ASCII STL → indexed mesh (vertices not merged; the analysis does not need it). */
export function parseSTL(buf: Uint8Array): Mesh {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = buf.byteLength >= 84 ? dv.getUint32(80, true) : -1;
  const vertices: number[] = [];
  if (n >= 0 && buf.byteLength === 84 + 50 * n) {
    for (let f = 0; f < n; f++) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) vertices.push(dv.getFloat32(84 + 50 * f + 12 + 12 * j + 4 * i, true));
  } else {
    const text = new TextDecoder().decode(buf);
    for (const m of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) vertices.push(+m[1], +m[2], +m[3]);
    if (vertices.some((v) => !Number.isFinite(v))) throw new Error("STL file has unreadable numbers");
  }
  if (!vertices.length) throw new Error("No triangles found in the STL file");
  return { vertices, triangles: Array.from({ length: vertices.length / 3 }, (_, i) => i) };
}

const attr = (tag: string, name: string) => +(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? NaN);

/** 3MF → one mesh with every object's triangles. shortcut: ignores component/build transforms; fine for single-object shade files. */
export function parse3MF(buf: Uint8Array): Mesh {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(buf);
  } catch {
    throw new Error("3MF file is not a valid zip archive");
  }
  const key = Object.keys(files).find((k) => /^3D\/.*\.model$/i.test(k));
  if (!key) throw new Error("3MF file has no 3D model inside");
  const xml = strFromU8(files[key]);
  const vertices: number[] = [], triangles: number[] = [];
  for (const mesh of xml.matchAll(/<(?:\w+:)?mesh[\s>][\s\S]*?<\/(?:\w+:)?mesh>/g)) {
    const base = vertices.length / 3;
    for (const v of mesh[0].matchAll(/<(?:\w+:)?vertex\s[^>]*>/g)) vertices.push(attr(v[0], "x"), attr(v[0], "y"), attr(v[0], "z"));
    for (const t of mesh[0].matchAll(/<(?:\w+:)?triangle\s[^>]*>/g)) triangles.push(base + attr(t[0], "v1"), base + attr(t[0], "v2"), base + attr(t[0], "v3"));
  }
  if (!triangles.length || [...vertices, ...triangles].some((v) => !Number.isFinite(v))) throw new Error("No readable triangles found in the 3MF file");
  return { vertices, triangles };
}

export const isStep = (name: string) => /\.(step|stp)$/i.test(name);

/** STL / 3MF by extension. STEP needs the CAD kernel and goes through the worker. */
export function parseMeshFile(name: string, buf: Uint8Array): Mesh {
  if (!buf.byteLength) throw new Error("The file is empty");
  if (buf.byteLength > MAX_BYTES) throw new Error("File is too large (over 200 MB)");
  if (/\.stl$/i.test(name)) return parseSTL(buf);
  if (/\.3mf$/i.test(name)) return parse3MF(buf);
  throw new Error("Use an STL, 3MF or STEP file");
}
